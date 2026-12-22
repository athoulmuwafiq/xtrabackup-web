package server

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"os"
	"sync"
	"time"

	"xtrabackup-web/internal/model"
)

// ConnectionStore persists connections to a JSON file
type ConnectionStore struct {
	mu       sync.RWMutex
	filePath string
	conns    map[string]model.Connection
}

// NewConnectionStore loads or creates connections.json
func NewConnectionStore(filePath string) *ConnectionStore {
	store := &ConnectionStore{
		filePath: filePath,
		conns:    make(map[string]model.Connection),
	}
	store.load()
	return store
}

func (s *ConnectionStore) load() {
	s.mu.Lock()
	defer s.mu.Unlock()

	data, err := os.ReadFile(s.filePath)
	if err != nil {
		return
	}
	var list []model.Connection
	if err := json.Unmarshal(data, &list); err == nil {
		for _, c := range list {
			s.conns[c.ID] = c
		}
	}
}

func (s *ConnectionStore) save() {
	list := make([]model.Connection, 0, len(s.conns))
	for _, c := range s.conns {
		list = append(list, c)
	}
	data, _ := json.MarshalIndent(list, "", "  ")
	_ = os.WriteFile(s.filePath, data, 0600)
}

// List returns all saved connections
func (s *ConnectionStore) List() []model.Connection {
	s.mu.RLock()
	defer s.mu.RUnlock()

	list := make([]model.Connection, 0, len(s.conns))
	for _, c := range s.conns {
		list = append(list, c)
	}
	return list
}

// Get finds a connection by ID
func (s *ConnectionStore) Get(id string) (model.Connection, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	c, ok := s.conns[id]
	return c, ok
}

// Save inserts or updates a connection
func (s *ConnectionStore) Save(c model.Connection) model.Connection {
	s.mu.Lock()
	defer s.mu.Unlock()

	if c.ID == "" {
		b := make([]byte, 4)
		_, _ = rand.Read(b)
		c.ID = hex.EncodeToString(b)
		c.CreatedAt = time.Now()
	} else if existing, exists := s.conns[c.ID]; exists {
		if c.CreatedAt.IsZero() {
			c.CreatedAt = existing.CreatedAt
		}
		if c.LastBackupAt == nil {
			c.LastBackupAt = existing.LastBackupAt
		}
		if c.LastStatus == "" {
			c.LastStatus = existing.LastStatus
		}
		if c.NextBackupAt == nil {
			c.NextBackupAt = existing.NextBackupAt
		}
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
	s.conns[c.ID] = c
	s.save()
	return c
}

// Delete removes a connection
func (s *ConnectionStore) Delete(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.conns, id)
	s.save()
}
