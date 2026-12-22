package server

import (
	"net/http"

	"xtrabackup-web/internal/web"
)

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()

	// API routes: Connections (Configured per-database)
	mux.HandleFunc("GET /api/connections", s.HandleConnections)
	mux.HandleFunc("POST /api/connections", s.HandleConnections)
	mux.HandleFunc("DELETE /api/connections/{id}", s.HandleConnectionDelete)
	mux.HandleFunc("POST /api/connections/test", s.HandleConnectionTest)
	mux.HandleFunc("GET /api/connections/{id}/databases", s.HandleConnectionDatabases)

	// API routes: Backups
	mux.HandleFunc("GET /api/backups", s.HandleBackups)
	mux.HandleFunc("DELETE /api/backups/{name}", s.HandleBackupDelete)
	mux.HandleFunc("GET /api/backups/{name}/download", s.HandleBackupDownload)
	mux.HandleFunc("POST /api/backups/{name}/upload-s3", s.HandleBackupUploadS3)

	// API routes: S3 Settings
	mux.HandleFunc("GET /api/s3", s.HandleS3Get)
	mux.HandleFunc("POST /api/s3", s.HandleS3Save)
	mux.HandleFunc("POST /api/s3/test", s.HandleS3Test)

	// API routes: Backup & Restore Execution
	mux.HandleFunc("POST /api/backup", s.HandleStartBackup)
	mux.HandleFunc("POST /api/restore/preflight", s.HandleRestorePreflight)
	mux.HandleFunc("POST /api/restore", s.HandleStartRestore)

	// API routes: Jobs & SSE
	mux.HandleFunc("GET /api/jobs", s.HandleJobs)
	mux.HandleFunc("GET /api/jobs/{id}", s.HandleJobGet)
	mux.HandleFunc("GET /api/jobs/{id}/stream", s.HandleJobStream)

	// API routes: Runtime Info
	mux.HandleFunc("GET /api/info", s.HandleInfo)

	// Embedded Static UI files
	mux.Handle("/", web.AssetHandler())

	return s.authMiddleware(mux)
}
