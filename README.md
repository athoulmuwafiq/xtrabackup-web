# xtrabackup-web

Lightweight, open-source web UI for **Percona XtraBackup** — shipped as **one single Go binary** with an embedded React UI (zero CDN).

- Back up MySQL databases into portable `.tar.gz` bundles (`schema.sql` + `data.xbstream` + `metadata.json`)
- Guided 3-step database setup with automatic MySQL database & Docker datadir discovery
- Cron schedules, retention cleanup, and S3-compatible sync (AWS S3, Cloudflare R2, MinIO, Wasabi)
- Safe restore with target database preflight check, confirmation dialog, and restore history
- Real-time job logs via SSE

![xtrabackup-web Overview](docs/preview-overview.png)

---

## Preview

| Guided 3-step Database Setup | Physical Restore & History |
| :---: | :---: |
| ![Add Database Target](docs/preview-add-database.png) | ![Restore Page](docs/preview-restore.png) |

---

## Quickstart

### 1. Docker (Recommended)

```bash
docker run -d \
  --name xtrabackup-web \
  -p 8080:8080 \
  -e AUTH_USER=admin \
  -e AUTH_PASS=change-this-password \
  -e USE_DOCKER_RUNNER=true \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /var/lib/docker/volumes:/var/lib/docker/volumes:ro \
  -v $(pwd)/storage:/app/storage \
  athoulmuwafiq/xtrabackup-web:latest
```

Or with Docker Compose:

```bash
git clone https://github.com/athoulmuwafiq/xtrabackup-web.git
cd xtrabackup-web
docker compose up -d
```

Open [http://localhost:8080](http://localhost:8080).

### 2. Single Binary (From Source)

```bash
make build
AUTH_USER=admin AUTH_PASS=change-this-password ./bin/xtraweb
```

---

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | HTTP listen port |
| `STORAGE_DIR` | `./storage` | Local directory for backups and config (`0600`) |
| `AUTH_USER` | `admin` | HTTP Basic Auth username |
| `AUTH_PASS` | `xtraweb123` | HTTP Basic Auth password (**change in production**) |
| `USE_DOCKER_RUNNER` | `false` | Set `true` to run `xtrabackup` via Docker |
| `XTRABACKUP_DOCKER_IMAGE` | `percona/percona-xtrabackup:8.0` | XtraBackup image when `USE_DOCKER_RUNNER=true` |

---

## Author & License

Created by **Jennara** ([@athoulmuwafiq](https://github.com/athoulmuwafiq)).  
Licensed under the [MIT License](LICENSE).
