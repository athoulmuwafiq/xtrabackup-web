package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"xtrabackup-web/internal/backup"
	"xtrabackup-web/internal/config"
	"xtrabackup-web/internal/model"
	"xtrabackup-web/internal/s3storage"
	"xtrabackup-web/internal/scheduler"
)

type Server struct {
	cfg       *config.AppConfig
	store     *ConnectionStore
	jobs      *JobManager
	s3        *s3storage.S3Manager
	scheduler *scheduler.Scheduler
}

func NewServer(cfg *config.AppConfig) *Server {
	store := NewConnectionStore(cfg.ConfigFile)
	s3Mgr := s3storage.NewS3Manager(cfg.S3ConfigFile)
	jobs := NewJobManager()

	s := &Server{
		cfg:   cfg,
		store: store,
		jobs:  jobs,
		s3:    s3Mgr,
	}

	// Initialize background cron scheduler
	s.scheduler = scheduler.NewScheduler(store, cfg.BackupDir, func(conn model.Connection) {
		job := s.jobs.CreateJob(model.JobTypeScheduledBackup, fmt.Sprintf("Scheduled Backup: '%s' on %s", conn.Database, conn.Name))
		req := model.BackupRequest{
			ConnectionID: conn.ID,
			Database:     conn.Database,
		}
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
	})
	s.scheduler.Start()

	return s
}

func (s *Server) jsonResponse(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func (s *Server) errorResponse(w http.ResponseWriter, status int, message string) {
	s.jsonResponse(w, status, map[string]string{"error": message})
}

const secretMask = "••••••••"

func maskConnection(c model.Connection) model.Connection {
	if c.Password != "" {
		c.Password = secretMask
	}
	if c.SSHPassword != "" {
		c.SSHPassword = secretMask
	}
	if c.SSHPrivateKey != "" {
		c.SSHPrivateKey = secretMask
	}
	return c
}

func maskS3Config(cfg model.S3Config) model.S3Config {
	if cfg.SecretKey != "" {
		cfg.SecretKey = secretMask
	}
	return cfg
}

// HandleInfo returns non-secret runtime information for the UI settings page.
func (s *Server) HandleInfo(w http.ResponseWriter, r *http.Request) {
	s.jsonResponse(w, http.StatusOK, map[string]any{
		"version":              "2.0.0",
		"port":                 s.cfg.Port,
		"storage_dir":          s.cfg.StorageDir,
		"docker_runner":        s.cfg.DockerRunner,
		"docker_image":         s.cfg.DockerImage,
		"default_auth_warning": s.UsingDefaultAuth(),
	})
}

func formatBytes(b int64) string {
	const unit = 1024
	if b < unit {
		return fmt.Sprintf("%d B", b)
	}
	div, exp := int64(unit), 0
	for n := b / unit; n >= unit; n /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %cB", float64(b)/float64(div), "KMGTPE"[exp])
}
