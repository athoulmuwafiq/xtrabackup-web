package server

import (
	"encoding/json"
	"fmt"
	"net/http"

	"xtrabackup-web/internal/model"
)

// HandleS3Get returns current S3 configuration with secret masked
func (s *Server) HandleS3Get(w http.ResponseWriter, r *http.Request) {
	s.jsonResponse(w, http.StatusOK, maskS3Config(s.s3.GetConfig()))
}

// HandleS3Save updates S3 configuration
func (s *Server) HandleS3Save(w http.ResponseWriter, r *http.Request) {
	var cfg model.S3Config
	if err := json.NewDecoder(r.Body).Decode(&cfg); err != nil {
		s.errorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	if cfg.SecretKey == "" || cfg.SecretKey == secretMask {
		cfg.SecretKey = s.s3.GetConfig().SecretKey
	}
	if err := s.s3.SaveConfig(cfg); err != nil {
		s.errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}
	s.jsonResponse(w, http.StatusOK, map[string]string{"status": "saved"})
}

// HandleS3Test validates S3 connectivity
func (s *Server) HandleS3Test(w http.ResponseWriter, r *http.Request) {
	var cfg model.S3Config
	if err := json.NewDecoder(r.Body).Decode(&cfg); err != nil {
		s.errorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	if cfg.SecretKey == "" || cfg.SecretKey == secretMask {
		cfg.SecretKey = s.s3.GetConfig().SecretKey
	}
	if err := s.s3.TestConnection(cfg); err != nil {
		s.errorResponse(w, http.StatusBadRequest, fmt.Sprintf("S3 connection test failed: %v", err))
		return
	}
	s.jsonResponse(w, http.StatusOK, map[string]string{"status": "ok", "message": "S3 connection successful!"})
}
