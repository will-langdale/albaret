# Voice-first Markdown editor

## 1. Product vision

Build a lightweight, responsive Markdown editor that allows an author to compose, revise and navigate a document primarily through natural speech.

The central hypothesis is that writing could become more enjoyable and creatively productive if the author could continuously alternate between speaking prose and issuing natural-language editing instructions.

This is not primarily an AI writing application.

The author supplies the creative content. Artificial intelligence acts as an interface to the editor, interpreting instructions and assisting with explicitly requested changes.

The MVP exists to test whether this interaction model is compelling.

## 2. Long-term vision

The application may eventually support:

- Novel-length manuscripts.
- Rearrangeable chapters and scenes.
- Granular version control.
- Comments and tracked changes.
- Alternative manuscript branches.
- Research agents.
- Automatically maintained story knowledge bases.
- Open and portable project formats.
- Native desktop applications.
- Automatic recognition of dictation and command intent.

These are future possibilities, not MVP requirements.

Do not implement speculative infrastructure for these features.

Make reasonable architectural choices that avoid unnecessarily preventing their future development.

## 3. Design principles

- The manuscript is the primary interface.
- Voice interaction should feel immediate and natural.
- The author retains creative control.
- Every content-changing operation must be reversible.
- Markdown is the canonical document format.
- The editor must remain responsive during AI operations.
- Prefer existing, mature components over custom implementations.
- Avoid unnecessary abstraction and infrastructure.
- Preserve the user's work under all reasonably foreseeable failure conditions.
- Prioritise the quality of the writing experience over feature count.

## 4. Technology stack

| Component | Technology |
|---|---|
| Backend | Go |
| HTTP server | Go standard library |
| Frontend | Vanilla JavaScript |
| Text editing engine | CodeMirror 6 |
| Package management | Bun |
| Frontend build | Vite |
| Styling | Plain CSS |
| Speech capture | Native browser APIs |
| Speech recognition | OpenAI streaming transcription |
| Command interpretation | OpenAI text model with structured outputs |
| Document storage | Plain Markdown |
| Revision history | Append-only transaction log |
| Backend testing | Go testing tools |
| Browser testing | Playwright with Chromium |
| Production packaging | OCI-compatible container |
| CI and releases | GitHub Actions |
| Container registry | GitHub Container Registry |

Use current, supported versions of dependencies and commit dependency lockfiles.

Use Bun as the primary JavaScript package manager and script runner. Node.js may be used where tooling compatibility genuinely requires it.

Do not introduce React, Vue, Svelte, TypeScript or another frontend framework.

Do not introduce a database for the MVP.

Do not introduce WebAssembly.

The production application should consist of a compiled Go executable with embedded frontend assets.

The frontend must remain independent of desktop-specific APIs so that it can eventually be reused in a native webview application, potentially using Wails.

## 5. User interface

The application should feel like a carefully designed writing instrument rather than a software development tool or chatbot.

Visual qualities:

- Minimal.
- Calm.
- Fast.
- Typographically refined.
- Distraction-free.
- Suitable for extended writing sessions.

Use a comfortable reading width, generous line spacing and a high-quality serif writing font with suitable fallbacks.

Provide light and dark appearances, respecting the operating system preference.

Avoid excessive borders, toolbars, panels, buttons and decorative elements.

The primary interface should consist of:

- A document title.
- A central writing surface.
- Dictation and command controls.
- Microphone and processing status.
- Word count.
- Saving status.
- Undo and redo controls.

The manuscript should occupy the overwhelming majority of the available space.

There should be no chatbot panel.

The application should display clear, unobtrusive feedback for:

- Active dictation.
- Active command recording.
- Transcription in progress.
- Command processing.
- Successful editing operations.
- Errors.
- Unsaved work.

The application should be usable on a typical desktop browser without requiring an unusually large display.

Mobile-specific optimisation is not required.

## 6. Markdown editing

Use CodeMirror 6 as the editing engine.

Support:

- Conventional typing and editing.
- Text selection.
- Clipboard operations.
- Undo and redo.
- Markdown syntax highlighting.
- Line wrapping.
- Search and replace, including regular expressions.
- Programmatic text manipulation.
- Keyboard navigation.
- Automatic saving.

Markdown must remain the underlying document representation.

Do not transform the manuscript into HTML or a proprietary rich-text document format for storage.

Initially use core CodeMirror functionality and carefully designed typography.

If straightforward, introduce lightweight CodeMirror decorations for common Markdown elements such as headings, bold text and italics.

Do not depend on small or poorly maintained third-party live-rendering extensions.

A complete Typora-style rendering system is not required for the MVP. Do not allow rendering work to delay voice functionality.

Provide a raw Markdown editing experience that preserves the exact underlying source.

## 7. Voice interaction model

The application has two explicitly activated voice modes.

### Dictation mode

The author speaks words intended for the manuscript.

The speech recognition system converts the speech into text and inserts it into the document.

### Command mode

The author speaks an instruction intended for the editor.

The application interprets the instruction and executes the corresponding document operation.

The instruction itself must not appear in the manuscript.

### Activation

Use two distinct, configurable push-to-talk keyboard shortcuts.

Suggested initial bindings:

- F8: dictation.
- F9: command.

Also provide on-screen controls. With touch, tap a voice button to start recording and tap the same button to stop. With a mouse, press and hold the button.

Allow alternative bindings, including left and right modifier keys where browser behaviour permits them.

Preserve ordinary keyboard shortcuts and avoid accidental recording during conventional editing.

The application should support the following sequence:

1. Hold the dictation key.
2. Speak prose.
3. Release the dictation key.
4. Hold the command key.
5. Speak an editing instruction.
6. Release the command key.
7. Resume dictation.

Minimise the delay between these actions.

The application should not require wake words or prescribed command phrases.

### Recording states

Maintain explicit states for:

- Idle.
- Dictating.
- Recording command.
- Finalising transcription.
- Processing command.
- Error.

The recording modes must be mutually exclusive.

Handle rapid transitions safely, including switching from dictation to commands while transcription is finalising.

Do not lose or reorder spoken actions.

Recording must stop safely when:

- The activation key is released.
- The browser loses focus.
- The page becomes hidden.
- Microphone access is revoked.
- The application encounters a relevant connection error.

Do not transmit captured microphone audio while idle.

Microphone activity must always be visibly indicated.

## 8. Speech recognition

Use OpenAI's currently supported low-latency streaming transcription API.

Consult current official API documentation before implementation rather than relying on potentially outdated model names or request formats.

Prefer direct browser-to-provider streaming using WebRTC and temporary credentials issued securely by the Go backend, where supported and appropriate.

A server-mediated streaming connection is an acceptable alternative if it provides a simpler, more reliable implementation.

Do not expose permanent API credentials to the browser.

The speech recognition integration should be replaceable without requiring substantial changes to the editor.

### Streaming behaviour

During dictation:

- Display provisional transcription as the author speaks.
- Visually distinguish provisional text from committed text.
- Update provisional text when the recogniser revises its output.
- Commit finalised text when the utterance completes.
- Preserve the correct insertion location.

Avoid duplicating words when partial and final transcription results overlap.

Provisional text must not corrupt the canonical manuscript, persistent history or undo stack.

Each completed dictation must constitute one undoable editing operation.

If a streaming integration proves genuinely infeasible, implement recording and transcription on release as a temporary fallback. Clearly document the limitation.

Streaming remains the preferred MVP behaviour.

## 9. Dictation fidelity

The default dictation experience should be clean literary transcription.

The system may:

- Correct obvious transcription errors.
- Add punctuation and capitalisation.
- Remove obvious accidental verbal repetitions.
- Handle common paragraph and dialogue formatting instructions.

The system must not:

- Embellish the author's prose.
- Introduce new creative details.
- Automatically improve literary style.
- Summarise the author's words.
- Change the intended meaning.
- Rewrite passages without instruction.

Use the speech recognition model's capabilities directly where sufficient.

Only introduce a separate LLM formatting pass if it provides a meaningful improvement without unacceptable latency or loss of authorial fidelity.

If a separate formatting model is used, its instructions must make clear that it is a transcription processor, not a co-author.

Preserve enough information in the transaction history to recover the final recognised speech if additional formatting changes it.

## 10. Natural-language commands

The command interface is the most important experimental feature.

The author should be able to issue instructions such as:

- Change the bear into a wolf.
- Replace brown with polar in the previous sentence.
- Start a new paragraph.
- Move the second paragraph to the beginning.
- Delete the last sentence.
- Rewrite that passage in the first person.
- Make the dialogue more threatening.
- Find where I described the village.
- Select the previous paragraph.
- Make that italic.
- Return to the end of the document.
- Undo that.
- Redo that.

Commands must not require a predefined grammar.

The LLM should receive sufficient context to interpret instructions, including:

- Current document content.
- Cursor position.
- Selected text.
- Recent editing operations.
- Current document revision.
- The transcribed command.

For short documents, provide the entire manuscript.

Use an explicitly documented context limit and handle larger documents gracefully. Do not silently truncate relevant content and pretend the model has received the complete manuscript.

## 11. Structured editing operations

The command model must return structured editing operations.

It must not simply return an entire rewritten manuscript for every command.

Support operations equivalent to:

- Insert text.
- Replace text.
- Delete text.
- Move text.
- Select text.
- Navigate to a location.
- Apply Markdown formatting.
- Undo.
- Redo.

The model may generate new prose when the author explicitly requests rewriting or creative assistance.

The editor remains responsible for the authoritative active document state.

The model proposes operations. The application validates and executes them.

Validate:

- Operation type.
- Target passage.
- Document revision.
- Selection boundaries.
- Replacement content.
- Ambiguous text matches.
- Overlapping edits.
- Invalid or malformed model output.

Do not execute arbitrary code returned by a model.

Do not give the editing model shell access, filesystem access or general-purpose execution capabilities.

Use deterministic editor operations for actions such as undo and redo where possible.

Handle text positions consistently between Go and JavaScript, including Unicode characters and CodeMirror's indexing conventions.

### Applying commands

Apply valid, unambiguous commands immediately.

Do not introduce confirmation dialogues for routine manuscript changes.

Briefly highlight modified passages so the author can understand what happened.

Each successful content-changing command must be one undoable transaction, even if it modifies several passages.

Preserve the author's cursor position unless the command requires it to move.

If a command is ambiguous, unsafe to apply to the current revision or impossible to interpret, leave the manuscript unchanged and display a concise explanation.

Never guess which passage to destroy or replace when several targets are equally plausible.

## 12. Editor architecture

CodeMirror owns the active document state.

Manual editing, dictation and AI-generated operations must use the same underlying transaction mechanism.

Encapsulate editor interaction behind a small interface equivalent to:

- `getMarkdown`
- `getSelection`
- `getCursor`
- `getRevision`
- `insertText`
- `replaceRange`
- `applyEdits`
- `undo`
- `redo`
- `subscribeToChanges`

The exact implementation and naming are flexible.

The voice subsystem should not depend directly on unnecessary CodeMirror internals.

Avoid premature generalisation. The interface should exist to keep editor integration understandable and testable.

## 13. Persistence

The MVP supports a single persistent document.

The canonical manuscript must be stored as an ordinary UTF-8 Markdown file.

Provide automatic saving without requiring explicit save actions.

Provide an unobtrusive indication of whether the document is saved.

The application must protect manuscript content against:

- Browser refresh.
- Browser closure.
- Server restart.
- Temporary network failure.
- Failed API requests.
- Interrupted editing operations.
- Conflicting document revisions.

Maintain a browser-local recovery copy where appropriate.

Use atomic or otherwise crash-safe file-writing techniques on the server.

Do not allow stale browser sessions to silently overwrite more recent manuscript revisions.

If simultaneous editing from multiple tabs creates a conflict, preserve the competing versions and provide a clear recovery path.

Collaborative editing and real-time multi-user synchronisation are outside the scope of the MVP.

Provide a straightforward way to download the manuscript as a Markdown file.

## 14. Transaction history

Maintain a persistent, append-only editing transaction log.

Record enough information to reconstruct document revisions from an initial state and subsequent committed changes.

Record:

- Transaction identifier.
- Timestamp.
- Base document revision.
- Resulting document revision.
- Source of the action.
- Inserted and removed text.
- Relevant document positions.
- Final recognised voice instruction, where applicable.

Distinguish between:

- Manual editing.
- Dictation.
- Voice commands.
- Undo.
- Redo.

Do not record every intermediate transcription update as a permanent manuscript revision.

Coalesce appropriate manual editing operations where sensible.

The persistence design must account for interrupted writes and duplicate requests.

Maintain a consistent relationship between the canonical Markdown file and the transaction log.

A sophisticated graphical history browser is not required.

Git integration, Jujutsu integration and branching are deliberately deferred.

Use Git for the application source code, not as the MVP's manuscript editing engine.

### History export

Provide authenticated downloads for the raw manuscript journal and for diagnostic editor activity. The raw journal export includes all available manuscript revisions.

Activity capture is optional and disabled by default. When enabled, correlate final recognized speech, proposed commands, editor results, caret and selection changes, and saved manuscript transactions. Keep activity in private application storage with a 14-day retention window. Expose newline-delimited JSON with an incremental cursor and a voice-attempt filter. Exports use the application's existing authentication.

## 15. Performance

The application should prioritise perceived responsiveness.

Initial experiential targets:

| Interaction | Target |
|---|---|
| First provisional transcription | Within 500 ms |
| Dictation finalisation after release | Within 1 second |
| Simple editing command after release | Within 2 seconds |
| Manual editing | No perceptible delay |
| Undo and redo | Effectively instantaneous |

These are development targets, not guaranteed external service performance.

Measure real latency where credentials and services are available.

Do not fabricate performance measurements.

The author must remain able to type, select and navigate while external AI operations are pending.

Pending AI operations must not overwrite incompatible subsequent manual changes.

Reuse network connections where appropriate.

Avoid unnecessary sequential API calls.

## 16. Configuration and privacy

Use a server-side OpenAI API key supplied through environment configuration.

Do not implement user-managed API key storage for the MVP.

Do not retain raw audio by default.

Do not place manuscript content, voice transcripts, API keys or sensitive model request bodies in ordinary operational logs.

Voice transcripts intentionally retained as part of the document transaction history are private application data.

Clearly indicate when external AI services are being used.

The application should function as a conventional Markdown editor without an AI API key.

If credentials are missing, disable live voice functionality gracefully and explain the required configuration.

Provide deterministic mock transcription and command providers for development and automated testing.

Mock providers must be clearly distinguished from real AI functionality.

## 17. Out of scope

Do not implement:

- Multiple documents.
- Chapter or scene trees.
- Knowledge graphs.
- Story bibles.
- Background research agents.
- Comments.
- Tracked changes.
- Git-based manuscript history.
- Manuscript branching.
- Collaborative editing.
- Automatic switching between dictation and command modes.
- User registration.
- Account management.
- Multi-tenancy.
- Billing or subscriptions.
- Mobile-specific interfaces.
- Native desktop packaging.
- Local model inference.
- User-managed AI provider credentials.

## 18. Implementation milestones

### Milestone 1: Editor foundation

Implement:

- Go HTTP server.
- Vite frontend.
- CodeMirror editor.
- Refined visual design.
- Conventional editing.
- Undo and redo.
- Word count.
- Basic Markdown support.
- Automatic saving.
- Markdown download.
- Initial automated testing infrastructure.

### Milestone 2: Persistence and deployment foundation

Implement:

- Crash-safe Markdown persistence.
- Document revision management.
- Transaction logging.
- Browser recovery.
- Health endpoint.
- Configuration handling.
- Production Dockerfile.
- GitHub Actions workflows.
- Deployment documentation.

### Milestone 3: Voice dictation

Implement:

- Microphone capture.
- Configurable push-to-talk controls.
- Streaming transcription.
- Provisional text.
- Finalised manuscript insertion.
- Reliable dictation undo.
- Mock transcription provider.
- Voice-specific behavioural tests.

### Milestone 4: Natural-language editing

Implement:

- Command recording.
- Command interpretation.
- Structured editing operations.
- Document context handling.
- Operation validation.
- Atomic editor transactions.
- Change highlighting.
- Stale revision protection.
- Mock command provider.
- Command-specific behavioural tests.

### Milestone 5: Refinement and validation

Complete:

- End-to-end integration.
- Error handling.
- Recovery testing.
- Performance investigation.
- Accessibility checks.
- Visual refinement.
- Documentation.
- Production build validation through CI.
- Interactive preview where supported.

Continue between milestones autonomously.

## 19. Acceptance criteria

The MVP must allow an author to perform the following workflow:

1. Open the application in a browser.
2. Hold the dictation key and dictate a paragraph.
3. See the words appear as they speak.
4. Release the key to finalise the paragraph.
5. Hold the command key.
6. Ask the application to replace or revise part of the paragraph.
7. Release the key.
8. See the requested change applied.
9. Undo the complete operation.
10. Continue dictating.
11. Refresh the browser without losing the manuscript.
12. Download the manuscript as a standard Markdown file.

The application must also remain a usable conventional editor when external AI services are unavailable.

The ultimate product success criterion is whether the author can compose and substantially revise a short story using voice as their primary means of interacting with the editor.

The author should be able to remain immersed in the writing rather than continually managing the software.
