.PHONY: build build-ui build-go test dev-ui dev-go clean

BINARY := bin/xtraweb

build: build-ui build-go

build-ui:
	cd web && npm ci && npm run typecheck && npm run build

build-go:
	CGO_ENABLED=0 go build -ldflags="-s -w" -o $(BINARY) cmd/server/main.go

test:
	cd web && npm run typecheck
	go test -v ./...

dev-ui:
	cd web && npm run dev

dev-go:
	go run cmd/server/main.go

clean:
	rm -rf bin/ internal/web/dist/
