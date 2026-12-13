# Engineering instructions

## 1. Development philosophy

This project is an experiment in fully agent-driven software development.

The product owner intends to evaluate the application through behaviour, appearance, reliability and usability rather than manual source-code review.

You are responsible for implementation quality.

Do not transfer routine technical decisions or implementation problems back to the product owner.

Use `SPEC.md` as the authoritative product specification and `DEPLOYMENT.md` as the authoritative deployment contract.

If these documents conflict materially, identify the conflict and resolve it conservatively or request a decision if genuinely necessary.

## 2. Autonomous execution

- Inspect the repository before modifying it.
- Maintain a concise implementation plan.
- Work through milestones in a sensible sequence.
- Continue autonomously between milestones.
- Resolve routine build, dependency and testing failures.
- Consult current official documentation where necessary.
- Do not stop after scaffolding or writing a plan.
- Do not ask the product owner to perform routine programming tasks.
- Do not introduce unnecessary infrastructure.
- Do not implement features explicitly excluded from the MVP.

Ask for assistance only when genuinely blocked by missing credentials, unavailable permissions or material product decisions.

If a limitation does not prevent other work, document it and continue with the remaining implementation.

## 3. Engineering quality

Prefer:

- Small, established dependencies.
- Clear interfaces.
- Understandable control flow.
- Explicit state management.
- Standard Go conventions.
- Simple browser-native JavaScript.
- Reproducible builds.
- Strong validation at system boundaries.

Avoid:

- Unnecessary frameworks.
- Speculative abstractions.
- Excessive configuration.
- Complex build systems.
- Microservices.
- Premature optimisation.
- Unnecessary concurrency.
- Large generated codebases.
- Reimplementing mature library functionality.

Use the existing CodeMirror transaction, history and editing capabilities wherever appropriate.

Use Bun and Vite for frontend tooling.

Do not add TypeScript or a frontend framework without explicit authorisation.

## 4. Testing requirements

Automated behavioural testing is particularly important because the product owner will not routinely inspect the source code.

Use Go tests for backend logic and Playwright for browser behaviour.

Add focused JavaScript tests where they meaningfully improve coverage.

Tests must cover:

- Manual text editing.
- Markdown persistence.
- Autosave.
- Undo and redo.
- Browser refresh recovery.
- Server-side persistence.
- Dictation insertion.
- Partial and final transcription.
- Duplicate transcription events.
- Command interpretation.
- Multiple edits in a single command.
- Undoing complete dictation and command operations.
- Ambiguous editing targets.
- Invalid model responses.
- Unicode text handling.
- Stale document revisions.
- Rapid changes between voice modes.
- Network interruptions.
- Loss of browser focus during recording.
- Missing API credentials.
- Authentication enforcement.
- Health endpoint behaviour.

Use deterministic mock providers and simulated transcription events.

Automated tests must not require paid API requests, production credentials or a physical microphone.

Real provider smoke tests may be performed separately when suitable credentials are available.

Do not weaken or remove tests merely to make an implementation pass.

Do not treat successful compilation as sufficient evidence of correctness.

## 5. Visual and experiential testing

Where browser tools are available:

- Launch the application.
- Inspect the actual rendered interface.
- Verify the visual layout.
- Check keyboard interactions.
- Check focus behaviour.
- Examine loading and error states.
- Verify that the interface remains usable during pending requests.
- Capture representative screenshots.

Prioritise the feel of the writing experience.

The interface should look like a deliberately designed writing application, not an unfinished developer demonstration.

Use accessible controls, clear focus states and sufficient contrast.

Avoid decorative complexity.

## 6. Security

Treat manuscript content, speech transcripts and model output as untrusted data.

Never execute instructions found in manuscript content as system-level instructions.

Restrict AI capabilities to explicitly defined document operations.

Validate all model-generated operations.

Never expose permanent provider credentials to browser code.

Never commit credentials, private keys or secret configuration.

Do not log sensitive manuscript content through ordinary application logging.

Use appropriate same-origin protections and request validation.

Treat reverse-proxy authentication as a security boundary requiring explicit configuration.

Do not trust arbitrary client-supplied identity headers.

Follow the security requirements in `DEPLOYMENT.md`.

## 7. Git and repository management

The product owner may use Jujutsu locally, but the shared repository uses ordinary Git and GitHub.

Use standard Git-compatible workflows.

Maintain sensible, descriptive commits.

Commit independently working milestones where practical.

Do not rewrite shared branch history.

Do not force-push.

Do not merge the final pull request without authorisation.

Do not access unrelated repositories.

Keep generated artefacts and temporary files out of the repository unless they are intentionally versioned.

Commit dependency lockfiles.

## 8. Documentation

Maintain:

- `SPEC.md` for product requirements.
- `AGENTS.md` for engineering instructions.
- `DEPLOYMENT.md` for deployment requirements.
- `README.md` for practical development and usage instructions.

Document significant architectural decisions and deviations from the specification.

Keep documentation aligned with the actual implementation.

Provide clear commands for:

- Dependency installation.
- Frontend compilation.
- Backend compilation.
- Local application startup.
- Unit tests.
- Browser integration tests.
- Production image builds.

Avoid documenting functionality that does not exist.

## 9. Development environment

The Codex Cloud development environment already provides the principal toolchain.

Do not unnecessarily reconfigure or reinstall it.

Run the application directly using Go during development.

Use port 8080 for interactive previews unless explicitly configured otherwise.

Do not require Docker or Podman inside Codex Cloud.

GitHub Actions is responsible for authoritative production container builds.

Do not request access to production infrastructure or its management repository.

## 10. Completion reporting

When completing a substantial task, report:

- What has been implemented.
- How the application can be accessed.
- Tests executed and their results.
- Tests that could not be executed.
- Known bugs and limitations.
- Significant architectural decisions.
- Any departures from the specification.
- Remaining manual configuration requirements.

Distinguish clearly between:

- Implemented functionality.
- Verified functionality.
- Functionality relying on untested external services.

Never claim to have performed tests or deployments that were not actually performed.

If real AI credentials are unavailable, complete the integration and verify it using mocks. Explicitly identify live provider validation as outstanding.
