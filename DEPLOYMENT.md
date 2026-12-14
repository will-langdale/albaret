# Deployment and release requirements

## 1. Infrastructure boundary

The application will be deployed onto self-hosted infrastructure at wpfl.dev.

That infrastructure is managed through a separate GitHub repository.

The application repository is responsible for:

- Application source code.
- Automated testing.
- Production container packaging.
- Publishing container images.
- Documenting the deployment contract.

The infrastructure repository is responsible for:

- Container deployment.
- HTTPS.
- Reverse proxying.
- Authentication.
- Production secrets.
- Persistent volume management.
- Backups.
- Monitoring.
- Rollbacks.

Keep the application portable and infrastructure-independent.

Do not embed assumptions about specific production hosts, SSH credentials or private infrastructure configuration.

The application repository must not require access to the production server.

## 2. Containerisation

Create a production-ready Dockerfile compatible with Docker and Podman.

Use a multi-stage build.

Suggested stages:

1. Bun-based frontend build.
2. Go-based executable compilation.
3. Minimal production runtime.

Compile the frontend using Bun and Vite.

Embed the compiled frontend assets into the Go executable.

The production container must not require:

- Bun.
- Node.js.
- npm.
- The Go compiler.
- Vite's development server.
- A separate frontend web server.

Requirements:

- Run as a non-root user.
- Use reproducible, appropriately pinned base images.
- Keep the runtime image reasonably small.
- Include trusted CA certificates for outbound HTTPS requests.
- Expose a documented application port.
- Support graceful shutdown.
- Support persistent volume mounts.
- Avoid unnecessary writable runtime directories.
- Never include secrets in image layers.

Provide an appropriate `.dockerignore`.

The application should support a read-only root filesystem where practical, with application data stored in explicitly writable mounted directories.

Document the runtime user and filesystem permissions required for mounted storage.

## 3. Deployment defaults

Use the following initial deployment contract:

| Property | Default |
|---|---|
| Application port | 8080 |
| Health endpoint | `/healthz` |
| Persistent application data | `/data` |
| Configuration | Environment variables |
| External database | None |
| TLS termination | Upstream reverse proxy |
| Authentication | Upstream Vouch Proxy |
| Image registry | ghcr.io |
| Supported architectures | Linux AMD64 and ARM64 |

The port and persistent data location should be configurable.

The health endpoint must not reveal manuscript content, credentials or other sensitive information.

Health checks must not require paid AI requests or successful connectivity to external AI providers.

The application should remain operational as a conventional editor if the AI provider is unavailable.

## 4. Configuration and secrets

Support configuration through environment variables.

Provide an `.env.example` documenting required and optional variables.

Suggested configuration:

| Variable | Purpose |
|---|---|
| `APP_PORT` | HTTP listening port |
| `APP_BIND_ADDR` | HTTP listening address |
| `APP_DATA_DIR` | Persistent storage directory |
| `APP_EVENT_CAPTURE` | Set to `1` to save private editor and voice activity for 14 days. Defaults to off. |
| `APP_AUTH_MODE` | Authentication configuration |
| `APP_TRUSTED_PROXIES` | Trusted proxy addresses or networks |
| `APP_AUTH_HEADER` | Trusted authenticated identity header |
| `APP_ALLOWED_IDENTITY` | Permitted single-user identity |
| `OPENAI_API_KEY` | Server-side OpenAI credential |
| `OPENAI_TRANSCRIPTION_MODEL` | Optional transcription model configuration |
| `OPENAI_COMMAND_MODEL` | Optional command model configuration |

The exact variable names may be adjusted if there is a compelling implementation reason. Document the final configuration accurately.

Never embed API keys, credentials or secrets in:

- Container images.
- Source code.
- Git history.
- Frontend assets.
- Operational logs.
- Error responses.

The OpenAI credential is supplied at runtime by the infrastructure.

User-managed API key storage is outside the scope of the MVP.

Do not introduce a secrets database or encryption subsystem for functionality that is not required.

## 5. Persistent storage

Store persistent application data beneath a configurable mountable directory.

Use `/data` by default in the production container.

Suggested structure:

    /data/
        manuscript.md
        history.jsonl
        events.sqlite  # Optional activity database with SQLite companion files

The implementation may adjust this structure as necessary.

Document all persistent files and their purposes.

Application updates and container replacement must not destroy manuscript content or editing history.

Support crash-safe writes and graceful shutdown.

Avoid requiring a separate database service.

Persistent data and transaction logs must be treated as confidential. The activity database and both history downloads may include manuscript text and recognized speech. The history endpoints use the application auth boundary and return `Cache-Control: no-store`. Include the SQLite database and any companion files in stopped-volume backups.

Document the directories that need to be backed up.

Do not implement infrastructure-level backup scheduling inside the application.

## 6. Authentication and reverse proxying

Production infrastructure uses Nginx and Vouch Proxy for HTTPS and GitHub-based authentication.

The application must support running behind this infrastructure.

Do not require the application to manage TLS certificates.

Support two explicit authentication modes.

### Development mode

Allow unauthenticated access for local development and private Codex Cloud previews.

Prefer loopback binding for ordinary local development.

Any unauthenticated non-loopback binding must require explicit development configuration and must not become the production default.

Document the security limitations of development mode.

### Trusted reverse-proxy mode

Require authenticated requests to originate through the configured trusted reverse-proxy boundary.

Support a configurable authenticated identity header.

Validate that the request comes from a trusted proxy before accepting authentication headers.

Require the configured identity to be present and authorised.

For the MVP, support a single explicitly permitted user identity.

Reject missing, invalid or unauthorised identities.

Production authentication must fail closed if required configuration is absent.

Do not trust arbitrary client-supplied identity headers.

The upstream reverse proxy must remove or overwrite incoming authentication headers before forwarding requests.

Document that the production container must not be directly reachable from untrusted networks.

The exact trusted identity header and network configuration will be supplied by the infrastructure repository.

Protect state-changing endpoints against cross-origin request abuse.

Do not introduce permissive CORS configuration.

Support ordinary reverse-proxied HTTPS browser access, including any connections required for voice functionality.

## 7. Network requirements

The application should require only:

- Inbound HTTP traffic from its configured reverse proxy.
- Outbound HTTPS access to the configured AI provider where AI functionality is enabled.

Browser-based direct speech streaming may additionally require the AI provider's documented network endpoints.

Document relevant browser and server network requirements.

The application must not require:

- SSH access.
- Production infrastructure credentials.
- Access to the infrastructure repository.
- Privileged container execution.
- Docker socket access.
- Host networking.
- Publicly exposed administration ports.

## 8. GitHub Actions

Create GitHub Actions workflows that provide independent testing and production image validation.

### Pull requests

On pull requests:

- Install dependencies reproducibly.
- Build the frontend.
- Run frontend tests where applicable.
- Run Go tests.
- Run Playwright integration tests.
- Build the production container image.
- Perform a basic container startup and health-check smoke test where supported.

Do not publish release images from untrusted pull requests.

Do not expose production secrets to pull-request workflows.

### Main branch

On successful changes merged into `main`:

- Run the required test suite.
- Build the production container.
- Publish the image to GitHub Container Registry.
- Tag the image using the source commit identifier.
- Make the immutable image digest available in the workflow output.

A moving main-branch tag may additionally be provided for convenience.

Immutable digests remain the preferred deployment reference.

### Releases

On versioned GitHub releases or appropriately configured version tags:

- Run the required tests.
- Build and publish the production container.
- Publish the release version tag.
- Publish the source commit tag.
- Expose the resulting image digest.

Support Linux AMD64 and ARM64 images where reasonably practical using standard multi-platform container build tooling.

Do not claim architecture support that has not been successfully built.

Use standard GitHub Actions authentication and the repository's `GITHUB_TOKEN` for GHCR publication where supported.

Grant only the workflow permissions necessary for its operation.

Publishing permissions should be limited to the appropriate trusted workflows or jobs.

Pin GitHub Actions dependencies to appropriate immutable references where practical.

Do not require SSH access or infrastructure credentials.

Do not automatically deploy images to wpfl.dev.

## 9. Container registry

Publish application images under a documented address of the form:

    ghcr.io/<github-owner>/<repository>

Determine the actual owner and repository name from the repository configuration.

Do not hardcode an invented image address.

Document:

- Image naming.
- Version tags.
- Commit tags.
- Immutable digest references.
- Supported architectures.
- Registry access requirements.

Support deployment and rollback by immutable image digest.

If GHCR permissions or repository settings prevent publication, document the exact problem and required configuration rather than bypassing security controls.

## 10. Deployment documentation

Provide everything required by the separate infrastructure repository.

Document:

- Container image address.
- Supported architectures.
- Application port.
- Health-check endpoint.
- Required environment variables.
- Optional environment variables.
- Authentication configuration.
- Trusted proxy requirements.
- Persistent volume requirements.
- Runtime user and filesystem permissions.
- External network requirements.
- Database dependencies.
- Resource requirements.
- Startup behaviour.
- Graceful shutdown.
- Backup requirements.
- Upgrade behaviour.
- Rollback considerations.

Provide a minimal example of running the container using Docker or Podman.

Clearly label any example configuration that disables authentication as development-only.

Provide initial resource recommendations based on the actual application where possible.

Distinguish measured requirements from estimates.

## 11. Deployment acceptance criteria

The completed application must be capable of:

1. Passing its automated tests.
2. Building into an OCI-compatible production container.
3. Starting as a non-root user.
4. Responding successfully to its health endpoint.
5. Serving the embedded frontend.
6. Persisting manuscript content to a mounted volume.
7. Preserving that content across container replacement.
8. Running behind an HTTPS reverse proxy.
9. Enforcing its configured production authentication boundary.
10. Receiving AI credentials at runtime.
11. Publishing versioned and commit-tagged images through GitHub Actions.
12. Supporting deployment and rollback through immutable image references.

Implement these requirements rather than merely documenting a proposed deployment architecture.
