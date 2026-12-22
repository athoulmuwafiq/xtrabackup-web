package model

import (
	"encoding/json"
	"time"
)

// JobType distinguishes jobs
type JobType string

const (
	JobTypeBackup          JobType = "backup"
	JobTypeScheduledBackup JobType = "scheduled_backup"
	JobTypeRestore         JobType = "restore"
	JobTypeS3Upload        JobType = "s3_upload"
)

// JobStatus represents state of a job
type JobStatus string

const (
	JobStatusPending   JobStatus = "pending"
	JobStatusRunning   JobStatus = "running"
	JobStatusCompleted JobStatus = "completed"
	JobStatusFailed    JobStatus = "failed"
)

func NewJob(id string, jType JobType, title string) *Job {
	return &Job{
		ID:        id,
		Type:      jType,
		Title:     title,
		Status:    JobStatusPending,
		Progress:  0,
		CreatedAt: time.Now(),
		Logs:      make([]string, 0),
		logChan:   make(chan string, 100),
	}
}

func (j *Job) AddLog(msg string) {
	j.mu.Lock()
	defer j.mu.Unlock()

	timestamp := time.Now().Format("15:04:05")
	formatted := "[" + timestamp + "] " + msg
	j.Logs = append(j.Logs, formatted)

	for _, ch := range j.subscribers {
		select {
		case ch <- formatted:
		default:
		}
	}
}

func (j *Job) GetLogs() []string {
	j.mu.RLock()
	defer j.mu.RUnlock()
	logsCopy := make([]string, len(j.Logs))
	copy(logsCopy, j.Logs)
	return logsCopy
}

func (j *Job) GetStatus() JobStatus {
	j.mu.RLock()
	defer j.mu.RUnlock()
	return j.Status
}

func (j *Job) SubscribeLogs() chan string {
	j.mu.Lock()
	defer j.mu.Unlock()

	ch := make(chan string, 100)
	j.subscribers = append(j.subscribers, ch)
	return ch
}

func (j *Job) UnsubscribeLogs(ch chan string) {
	j.mu.Lock()
	defer j.mu.Unlock()

	for i, sub := range j.subscribers {
		if sub == ch {
			j.subscribers = append(j.subscribers[:i], j.subscribers[i+1:]...)
			close(ch)
			break
		}
	}
}

func (j *Job) SetStatus(status JobStatus, progress int, errMsg string) {
	j.mu.Lock()
	defer j.mu.Unlock()

	j.Status = status
	j.Progress = progress
	j.Error = errMsg

	if status == JobStatusCompleted || status == JobStatusFailed {
		now := time.Now()
		j.FinishedAt = &now
		dur := now.Sub(j.CreatedAt)
		j.DurationSec = dur.Seconds()
		j.DurationHuman = dur.Round(time.Millisecond).String()
	}
}

// MarshalJSON safely serializes Job under read lock to prevent concurrent modification data races
func (j *Job) MarshalJSON() ([]byte, error) {
	j.mu.RLock()
	defer j.mu.RUnlock()

	type Alias Job
	return json.Marshal(&struct {
		*Alias
	}{
		Alias: (*Alias)(j),
	})
}
