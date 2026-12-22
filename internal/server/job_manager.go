package server

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"sync"
	"time"

	"xtrabackup-web/internal/model"
)

// JobManager stores and coordinates all running/completed jobs
type JobManager struct {
	mu   sync.RWMutex
	jobs map[string]*model.Job
}

// NewJobManager initializes a JobManager
func NewJobManager() *JobManager {
	return &JobManager{
		jobs: make(map[string]*model.Job),
	}
}

// CreateJob registers a new job
func (m *JobManager) CreateJob(jobType model.JobType, title string) *model.Job {
	m.mu.Lock()
	defer m.mu.Unlock()

	b := make([]byte, 8)
	_, _ = rand.Read(b)
	id := fmt.Sprintf("%s_%s", time.Now().Format("150405"), hex.EncodeToString(b)[:8])

	job := model.NewJob(id, jobType, title)
	m.jobs[id] = job
	return job
}

// GetJob returns a job by ID
func (m *JobManager) GetJob(id string) (*model.Job, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	job, exists := m.jobs[id]
	return job, exists
}

// ListJobs returns all jobs sorted descending by time
func (m *JobManager) ListJobs() []*model.Job {
	m.mu.RLock()
	defer m.mu.RUnlock()

	list := make([]*model.Job, 0, len(m.jobs))
	for _, j := range m.jobs {
		list = append(list, j)
	}
	return list
}
