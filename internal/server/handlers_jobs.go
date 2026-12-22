package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"xtrabackup-web/internal/backup"
	"xtrabackup-web/internal/database"
	"xtrabackup-web/internal/model"
	"xtrabackup-web/internal/restore"
)

// HandleStartBackup initiates a background backup job
func (s *Server) HandleStartBackup(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.errorResponse(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req model.BackupRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		s.errorResponse(w, http.StatusBadRequest, "Invalid request payload")
		return
	}

	conn, ok := s.store.Get(req.ConnectionID)
	if !ok {
		s.errorResponse(w, http.StatusBadRequest, "Connection not found")
		return
	}

	if req.Database == "" {
		req.Database = conn.Database
	}

	job := s.jobs.CreateJob(model.JobTypeBackup, fmt.Sprintf("Backup DB '%s' on %s", req.Database, conn.Name))

	go func() {
		backup.RunBackup(job, s.cfg, conn, req, s.s3)
		now := time.Now()
		conn.LastBackupAt = &now
		if job.GetStatus() == model.JobStatusCompleted {
			conn.LastStatus = "completed"
		} else {
			conn.LastStatus = "failed"
		}
		s.store.Save(conn)
	}()

	s.jsonResponse(w, http.StatusAccepted, job)
}

// HandleRestorePreflight inspects the target database before starting a restore job.
func (s *Server) HandleRestorePreflight(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.errorResponse(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req struct {
		TargetConnectionID string `json:"target_connection_id"`
		TargetDatabase     string `json:"target_database"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		s.errorResponse(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	if req.TargetConnectionID == "" || req.TargetDatabase == "" {
		s.errorResponse(w, http.StatusBadRequest, "Target connection and database are required")
		return
	}
	conn, ok := s.store.Get(req.TargetConnectionID)
	if !ok {
		s.errorResponse(w, http.StatusBadRequest, "Target connection not found")
		return
	}

	status, err := database.InspectTargetDatabase(conn, req.TargetDatabase)
	if err != nil {
		s.errorResponse(w, http.StatusBadRequest, fmt.Sprintf("Preflight check failed: %v", err))
		return
	}
	s.jsonResponse(w, http.StatusOK, status)
}

// HandleStartRestore initiates a background restore job
func (s *Server) HandleStartRestore(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.errorResponse(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var req model.RestoreRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		s.errorResponse(w, http.StatusBadRequest, "Invalid request payload")
		return
	}

	conn, ok := s.store.Get(req.TargetConnectionID)
	if !ok {
		s.errorResponse(w, http.StatusBadRequest, "Target connection not found")
		return
	}

	job := s.jobs.CreateJob(model.JobTypeRestore, fmt.Sprintf("Restore '%s' to DB '%s'", req.BackupFileName, req.TargetDatabase))

	go restore.RunRestore(job, s.cfg, conn, req, s.s3)

	s.jsonResponse(w, http.StatusAccepted, job)
}

// HandleJobs lists all jobs
func (s *Server) HandleJobs(w http.ResponseWriter, r *http.Request) {
	s.jsonResponse(w, http.StatusOK, s.jobs.ListJobs())
}

// HandleJobGet returns a single job's status and logs
func (s *Server) HandleJobGet(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	job, ok := s.jobs.GetJob(id)
	if !ok {
		s.errorResponse(w, http.StatusNotFound, "Job not found")
		return
	}
	s.jsonResponse(w, http.StatusOK, job)
}

// HandleJobStream streams logs in real-time via Server-Sent Events (SSE)
func (s *Server) HandleJobStream(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	job, ok := s.jobs.GetJob(id)
	if !ok {
		http.Error(w, "Job not found", http.StatusNotFound)
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "Streaming unsupported", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("Access-Control-Allow-Origin", "*")

	writeSSE := func(text string) {
		lines := strings.Split(text, "\n")
		for _, line := range lines {
			fmt.Fprintf(w, "data: %s\n", line)
		}
		fmt.Fprintf(w, "\n")
	}

	for _, log := range job.GetLogs() {
		writeSSE(log)
	}
	flusher.Flush()

	status := job.GetStatus()
	if status == model.JobStatusCompleted || status == model.JobStatusFailed {
		return
	}

	logChan := job.SubscribeLogs()
	defer job.UnsubscribeLogs(logChan)

	ctx := r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case msg, ok := <-logChan:
			if !ok {
				return
			}
			writeSSE(msg)
			flusher.Flush()
		}
	}
}
