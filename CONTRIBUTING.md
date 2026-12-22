# Contributing to XtraWeb

Thanks for taking the time to contribute!

## Development Setup

Prerequisites:
- Go (matching `go.mod`)
- Node.js 20+ and npm

1. Install frontend dependencies:
   ```bash
   cd web && npm install
   ```
2. Run the Go backend in one terminal:
   ```bash
   make dev-go
   ```
3. Run the Vite dev server (proxies `/api` to `:8080`) in another terminal:
   ```bash
   make dev-ui
   ```

## Building the Single Binary

```bash
make build
./bin/xtraweb
```

`vite build` compiles the React/Tailwind UI directly into `internal/web/dist/`, which Go embeds into the final binary using `//go:embed`.

## Checks Before Opening a Pull Request

```bash
make test
make build
```

## Guidelines

- Keep UI components clean, minimal, and free of external CDN dependencies.
- Keep all UI copy and documentation in English.
- Never commit secrets, real credentials, or backup archives.
