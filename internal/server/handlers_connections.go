package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"xtrabackup-web/internal/database"
	"xtrabackup-web/internal/model"
)

// HandleConnections lists or creates connections (per-database)
func (s *Server) HandleConnections(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		list := s.store.List()
		masked := make([]model.Connection, len(list))
		for i, c := range list {
			masked[i] = maskConnection(c)
		}
		s.jsonResponse(w, http.StatusOK, masked)
	case http.MethodPost:
		var c model.Connection
		if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
			s.errorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
			return
		}
		if c.Port == 0 {
			c.Port = 3306
		}
		if strings.TrimSpace(c.Database) == "" {
			s.errorResponse(w, http.StatusBadRequest, "Database name is required (connection is configured per-database)")
			return
		}
		if c.RetentionDays <= 0 {
			c.RetentionDays = 3 // default 3 days retention
		}
		// Preserve existing secrets when updating an existing connection
		if c.ID != "" {
			if existing, exists := s.store.Get(c.ID); exists {
				if c.Password == "" || c.Password == secretMask {
					c.Password = existing.Password
				}
				if c.SSHPassword == "" || c.SSHPassword == secretMask {
					c.SSHPassword = existing.SSHPassword
				}
				if c.SSHPrivateKey == "" || c.SSHPrivateKey == secretMask {
					c.SSHPrivateKey = existing.SSHPrivateKey
				}
			}
		}
		// Auto-detect datadir from MySQL if not specified
		if c.DataDir == "" {
			if detected, err := database.GetDataDir(c); err == nil && detected != "" {
				c.DataDir = detected
			}
		}
		saved := s.store.Save(c)
		s.scheduler.Reload()
		s.jsonResponse(w, http.StatusOK, maskConnection(saved))
	default:
		s.errorResponse(w, http.StatusMethodNotAllowed, "Method not allowed")
	}
}

// HandleConnectionDelete removes a connection
func (s *Server) HandleConnectionDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete {
		s.errorResponse(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	id := r.PathValue("id")
	s.store.Delete(id)
	s.scheduler.Reload()
	s.jsonResponse(w, http.StatusOK, map[string]string{"status": "deleted"})
}

// HandleConnectionTest tests connectivity
func (s *Server) HandleConnectionTest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		s.errorResponse(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	var c model.Connection
	if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
		s.errorResponse(w, http.StatusBadRequest, "Invalid JSON payload")
		return
	}
	if c.Port == 0 {
		c.Port = 3306
	}
	if c.ID != "" {
		if existing, exists := s.store.Get(c.ID); exists {
			if c.Password == "" || c.Password == secretMask {
				c.Password = existing.Password
			}
			if c.SSHPassword == "" || c.SSHPassword == secretMask {
				c.SSHPassword = existing.SSHPassword
			}
			if c.SSHPrivateKey == "" || c.SSHPrivateKey == secretMask {
				c.SSHPrivateKey = existing.SSHPrivateKey
			}
		}
	}

	if err := database.TestConnection(c); err != nil {
		s.errorResponse(w, http.StatusBadRequest, fmt.Sprintf("Connection failed: %v", err))
		return
	}

	detectedDir, _ := database.GetDataDir(c)
	dbs, _ := database.ListDatabases(c)
	if dbs == nil {
		dbs = []string{}
	}
	s.jsonResponse(w, http.StatusOK, map[string]any{
		"status":           "ok",
		"message":          "Connection successful!",
		"detected_datadir": detectedDir,
		"databases":        dbs,
	})
}

// HandleConnectionDatabases lists databases for a connection
func (s *Server) HandleConnectionDatabases(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	conn, ok := s.store.Get(id)
	if !ok {
		s.errorResponse(w, http.StatusNotFound, "Connection not found")
		return
	}

	dbs, err := database.ListDatabases(conn)
	if err != nil {
		s.errorResponse(w, http.StatusInternalServerError, fmt.Sprintf("Failed to list databases: %v", err))
		return
	}
	s.jsonResponse(w, http.StatusOK, dbs)
}
