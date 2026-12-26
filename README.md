# Albaret

A single-manuscript Markdown editor. The Go server embeds the Vite bundle. CodeMirror 6 owns the working text, selection and undo history. No separate database service or production JavaScript runtime is required.

## Try it

Use a recent Chrome or Chromium browser on localhost or HTTPS. Click **Untitled** to add a Markdown heading, or start typing directly. Use Ctrl/Cmd+F for search, replacement and regular expressions. The download button exports the current Markdown, including unsaved edits.

On a phone or tablet, tap **Dictate** or **Command** to start and tap the same button again to stop. With a mouse or keyboard, use the hold and release steps below.

1. Hold **Dictate** or F8. Allow microphone access when prompted. If focus changes during the permission prompt, hold again. Say “A brown bear crossed the river” and release.
2. Hold **Command** or F9 and say “Change the bear into a wolf.” Release. One undo reverses the entire edit.
3. For repeated passages, select the exact target first. Use Preferences to change shortcuts or appearance. Dedicated function keys are safest. The OS may intercept keys and modifier bindings may briefly start capture before a shortcut cancels them.

## Develop

Tested with Go 1.27.5, Bun 1.4.5, Git 2.56.1, Node 24.22.3 for Playwright, Chromium 156, Vite 8.4.2 and Playwright 1.66.0. Use an existing system Chromium at /usr/bin/chromium or install the pinned browser with `bun x playwright install --with-deps chromium`.

```sh
bun install --frozen-lockfile
bun run build
go test -race ./...
bun test src
bun run test:e2e
go build -o albaret .
./albaret
```

Build the frontend before any Go build, test or `go run .`. Rebuild and restart after source changes. The server defaults to 127.0.0.1:8080. Playwright starts its own mock server on 18189 with temporary storage. Use `APP_MOCK=1 ./albaret` to simulate the bear and wolf example without audio, credentials or charges. For an owner-only Cloud preview, explicitly set APP_AUTH_MODE=development and APP_BIND_ADDR=0.0.0.0 and configure an HTTP preview on port 8080. This disables application authentication and is unsafe on an untrusted network.

## Voice and privacy

The owner selected OpenRouter in place of direct OpenAI access. Set OPENROUTER_API_KEY in the server environment. Without it manual editing works and voice is off. See .env.example for overrides. The app does not read .env files. Keep keys out of Git and browser code.

The browser captures mono 16 kHz WAV using AudioWorklet. OpenRouter's [speech endpoint](https://openrouter.ai/docs/guides/overview/multimodal/stt) takes files. Audio is sent through Go in segments at pauses after two seconds, after about 16 seconds of continuous speech, and on release. Each hold ends after two minutes. Responses form a provisional caption in segment order. A single transaction commits the final result. This is segmented transcription, not token streaming. Short speech appears after release. Mid-word splits, recognition errors and provider latency are possible. Failed audio cannot be replayed. The app does not store raw audio. Check OpenRouter and routed provider policies before sending sensitive material.

The default speech model is Whisper Large V3 Turbo. Ordinary dictation goes straight into the editor without a second model pass. Only spoken commands invoke Mistral Nemo for editing or explicit prose refinement. To compare Microsoft MAI, set OPENROUTER_TRANSCRIPTION_MODEL=microsoft/mai-transcribe-2.5 and restart. There is no automatic fallback to a more expensive model.

Commands use structured chat completions with the entire manuscript (up to 64,000 UTF-8 bytes), UTF-16 selection, recent action summaries, revision and spoken instruction. Longer manuscripts retain typing and dictation. Commands target literal passages, with Markdown formatting expressed as replacement. Only bounded, validated operations run. Stale, overlapping and ambiguous changes are rejected. Model interpretation can still be wrong. Check edits and undo as necessary.

## Storage and recovery

Run **one process per data directory**. The document limit is 1 MiB. CodeMirror normalises line breaks to LF. Manual edits coalesce over a 400 ms pause. Pending transactions are kept in browser local storage until acknowledged. Do not clear site data with unsaved work. Offline changes retry while the page stays open. On conflict, choose **Review copies**, download both versions, discard the conflicting local copy and reload the server version. Reconcile manually. Private browsing or a full storage quota can limit local recovery.

The server syncs history.jsonl before atomically replacing manuscript.md. Journal splices use UTF-8 byte offsets. Startup replays complete records and discards a torn suffix. An existing Markdown file seeds an empty journal. Once history exists, external edits to the snapshot are overwritten on startup. Undo history lives in the current editor session. The journal retains deleted content and final speech for manuscript edits. Treat the whole directory, browser profile and backups as confidential. History grows with use and replay cost grows with it.

## Export history

In **Preferences → History**, download **Activity history** or the **Raw manuscript journal**. Both go through the same authentication as the manuscript. Use the signed-in app on the deployment host, or make authenticated requests through its reverse proxy.

| Endpoint | Contents |
| --- | --- |
| `GET /api/history/raw` | A consistent, byte-for-byte download of `history.jsonl`, including revisions created before activity capture was added. |
| `GET /api/history/events` | Newline-delimited JSON from the activity database, ordered by `seq`. |
| `GET /api/history/events?attempt=…` | The events for one voice attempt. |
| `GET /api/history/events?after=123&limit=500` | Read up to 500 events with `seq` greater than 123. Save the last received `seq` and use it as the next `after` value. Filters can be combined. |

Set `APP_EVENT_CAPTURE=1` on the server to opt in. The activity database is `events.sqlite` inside `APP_DATA_DIR`, with SQLite companion files on the same volume. Activity older than 14 days is excluded from export and pruned at startup and hourly. Turning capture off stops new activity collection. Earlier events remain exportable until they age out. Raw journal export is available in either mode, and journal retention follows the manuscript's existing recovery rules.

Activity captures caret and selection changes, final voice transcripts, model decisions and editor outcomes, including failed commands and commands that only move the caret. Join `editor.applied` and `document.saved` using `data.transaction`. That value matches `ID` in the raw journal. Browser positions and changed spans use UTF-16 offsets at the recorded editor revisions. The raw journal uses UTF-8 byte offsets at its persisted revisions. The export's `seq` orders arrival at the server. Use a browser session's `order` for the original order of its events. Browser delivery is batched and best effort during outages or tab close.

Both downloads can contain private writing and transcripts. Store them and the data volume as confidential material. Activity capture does not write raw audio or full model request bodies.

## AI-led exploratory testing and product discovery

Ask the agent to explore a change in Albaret with you. The agent owns setup, scenario design, log review and issue filing.

1. Build the revision under test and start it with a fresh `APP_DATA_DIR` and `APP_EVENT_CAPTURE=1`. Use `APP_MOCK=1` to check deterministic workflows. Use live voice with configured credentials when exploring microphone capture, transcription or model behavior. Share the owner-only HTTP preview for real-device exercises.
2. Invent fresh scenarios around the current changes. Vary the manuscript, selection, device or sequence of actions beyond what the regression tests already cover. Run what you can in the browser. For real-device behavior, give the tester short actions and expected outcomes, then leave room for open-ended writing. Ask what they were trying to do when they hesitate, repeat work or use a workaround.
3. Read the Cloud logs directly. Follow an attempt ID from transcription through the model proposal, editor action and save. Use the transaction ID to match the applied change to the raw journal. Pair the trace with what the tester observed and wanted to accomplish. Record any gaps in the evidence.
4. Search existing issues before filing. For a bug, give a minimal synthetic reproduction and the expected and observed behavior. For a feature opportunity, explain the user's goal, the friction or missing capability and a small experiment that would show whether the idea helps. File logging gaps when missing evidence blocks diagnosis. Keep private manuscript text, transcripts and credentials out of issue reports.

## Package and deploy

```sh
docker build -t albaret:test .
scripts/smoke.sh
# Development only, unauthenticated
docker run --rm --read-only -p 127.0.0.1:8080:8080 -v albaret-dev:/data -e APP_AUTH_MODE=development albaret:test
```

The workflow tests pull requests and smoke-tests a Linux AMD64 image across container replacement. Main pushes and v-prefixed version tags publish Linux AMD64 and ARM64 targets via Buildx after both jobs pass. Confirm the manifest before deploying either architecture. Allow Actions to write packages via GITHUB_TOKEN. For a private package, grant the deployment host GHCR read access. Tags are ghcr.io/will-langdale/albaret:sha-<full-commit>, :main and :vX.Y.Z. Pin the digest from the job summary, e.g. `ghcr.io/will-langdale/albaret@sha256:<digest>`.

For wpfl.dev, configure the following in the separate infrastructure repository.

- Route HTTPS through Nginx and Vouch. Preserve Host, Origin and Fetch Metadata. Strip incoming identity headers and set one verified APP_AUTH_HEADER (default X-Vouch-User). Forward requests only after authentication. Permit request bodies up to 14 MiB and a 60-second upstream response timeout.
- Keep port APP_PORT (8080) private. The container binds APP_BIND_ADDR=0.0.0.0 with APP_AUTH_MODE=proxy. Set APP_TRUSTED_PROXIES to comma-separated proxy IPs or narrow CIDRs and APP_ALLOWED_IDENTITY to one exact identity. Checks use the immediate peer, ignoring forwarded IPs. Missing configuration prevents startup. GET /healthz is public and checks HTTP liveness independently of AI.
- Mount writable APP_DATA_DIR=/data owned by UID:GID 10001:10001 on a filesystem supporting sync and atomic rename. A read-only root works. Back up the entire volume together while stopped. Allow 15 seconds for graceful SIGTERM shutdown. Upgrade by replacing the stopped container with the new digest on the same volume. Roll back with the prior digest and restore a compatible backup if the storage format changes.
- Inject OPENROUTER_API_KEY at runtime for voice. Optionally override OPENROUTER_TRANSCRIPTION_MODEL (openai/whisper-large-v3-turbo) and OPENROUTER_COMMAND_MODEL (mistralai/mistral-nemo). Allow outbound HTTPS to openrouter.ai and DNS. Browsers need only the application origin. Leave APP_MOCK unset.
- Initial estimate for a short manuscript is 0.5 CPU and 256 MiB RAM. Monitor memory during replay and disk use over time. No infrastructure changes or deployment run in this repository.

See SPEC.md, AGENTS.md and DEPLOYMENT.md for the original contracts.
