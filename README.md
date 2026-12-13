# Albaret

Development tooling only. The editor, Go server and project tests have yet to be written.

## Tested cloud toolchain

- Go 1.27.5 and Git 2.56.1
- Bun 1.4.5 for package installation, scripts and Vite 8.4.2
- Vanilla JavaScript modules with CodeMirror 6.0.2 and Markdown language support 6.5.3
- Playwright Test 1.66.0 using Node.js 24.22.3 for its CLI and workers, with system Chromium 156.0.8078.79

Run `bun install --frozen-lockfile` from the checkout root. Commit changes to
`bun.lock` with dependency updates. Go currently uses only the standard library.
Commit `go.sum` when external modules generate it. Playwright uses
`/usr/bin/chromium` when available. Elsewhere run `bunx playwright install chromium`.

## Workflow once source files exist

Run from the repository root. The planned Vite entry is `index.html` and the
Go main package belongs at the root.

1. Run `bun run build` to compile the frontend into `dist/`.
2. Run `go test ./...` and `go build -o albaret .`.
3. Run `./albaret`. The server should listen on all interfaces on port 8080
   and serve the compiled assets. Production needs only the Go binary and
   those assets, which may also be embedded in the binary.
4. In another shell, check `curl -fsS http://127.0.0.1:8080/` and run
   `bun run test:e2e` for JavaScript specs in `e2e/` against that server.

Rebuild after source changes. Restart the binary after recompiling Go.
