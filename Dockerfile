# Stage 1: Build embedded React/Tailwind/shadcn UI
FROM node:22-alpine AS ui-builder

WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
RUN npm run build

# Stage 2: Build static Go single binary
FROM golang:alpine AS go-builder

WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download

COPY . .
COPY --from=ui-builder /app/internal/web/dist ./internal/web/dist
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o xtraweb cmd/server/main.go

# Stage 3: Minimal runtime image
FROM alpine:3.20

RUN apk add --no-cache ca-certificates tzdata docker-cli bash

WORKDIR /app
COPY --from=go-builder /app/xtraweb /app/xtraweb

RUN mkdir -p /app/storage/backups /app/storage/temp

ENV PORT=8080
ENV STORAGE_DIR=/app/storage
ENV USE_DOCKER_RUNNER=true
ENV XTRABACKUP_DOCKER_IMAGE=percona/percona-xtrabackup:8.0

EXPOSE 8080

ENTRYPOINT ["/app/xtraweb"]
