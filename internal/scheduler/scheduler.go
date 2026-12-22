package scheduler

import (
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/robfig/cron/v3"
	"xtrabackup-web/internal/model"
)

type ConnectionProvider interface {
	List() []model.Connection
	Get(id string) (model.Connection, bool)
	Save(c model.Connection) model.Connection
}

type TriggerFunc func(conn model.Connection)

type Scheduler struct {
	mu          sync.Mutex
	cron        *cron.Cron
	entries     map[string]cron.EntryID // connectionID -> EntryID
	store       ConnectionProvider
	trigger     TriggerFunc
	backupDir   string
}

func NewScheduler(store ConnectionProvider, backupDir string, trigger TriggerFunc) *Scheduler {
	s := &Scheduler{
		cron:      cron.New(cron.WithSeconds()), // support optional standard 5 or 6 field expressions
		entries:   make(map[string]cron.EntryID),
		store:     store,
		trigger:   trigger,
		backupDir: backupDir,
	}
	return s
}

// Start begins the cron scheduler and loads active jobs
func (s *Scheduler) Start() {
	s.cron.Start()
	s.Reload()
}

// Stop terminates the scheduler
func (s *Scheduler) Stop() {
	s.cron.Stop()
}

// Reload clears and re-registers all active schedules
func (s *Scheduler) Reload() {
	s.mu.Lock()
	defer s.mu.Unlock()

	// Clear existing entries
	for _, entryID := range s.entries {
		s.cron.Remove(entryID)
	}
	s.entries = make(map[string]cron.EntryID)

	conns := s.store.List()
	for _, c := range conns {
		if !c.CronEnabled || c.CronSchedule == "" || c.Database == "" {
			continue
		}

		connCopy := c
		expr := normalizeCronExpr(c.CronSchedule)

		entryID, err := s.cron.AddFunc(expr, func() {
			log.Printf("[Cron] Triggering scheduled backup for DB '%s' (Conn: %s)", connCopy.Database, connCopy.Name)
			s.trigger(connCopy)
			// Run retention cleanup
			if connCopy.RetentionDays > 0 {
				s.CleanOldBackups(connCopy.Database, connCopy.RetentionDays)
			}
		})

		if err != nil {
			log.Printf("[Cron] Error scheduling '%s' with expr '%s': %v", c.Name, expr, err)
			continue
		}

		s.entries[c.ID] = entryID

		// Update next backup time
		entry := s.cron.Entry(entryID)
		nextTime := entry.Next
		c.NextBackupAt = &nextTime
		s.store.Save(c)
	}
}

// CleanOldBackups deletes backups older than retentionDays for a given database
func (s *Scheduler) CleanOldBackups(database string, retentionDays int) {
	if retentionDays <= 0 || s.backupDir == "" {
		return
	}

	threshold := time.Now().AddDate(0, 0, -retentionDays)
	entries, err := os.ReadDir(s.backupDir)
	if err != nil {
		return
	}

	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".tar.gz") {
			continue
		}
		// Match prefix: <database>_
		prefix := database + "_"
		if strings.HasPrefix(e.Name(), prefix) {
			info, err := e.Info()
			if err == nil && info.ModTime().Before(threshold) {
				fullPath := filepath.Join(s.backupDir, e.Name())
				_ = os.Remove(fullPath)
				log.Printf("[Retention] Cleaned up old backup '%s' (older than %d days)", e.Name(), retentionDays)
			}
		}
	}
}

// normalizeCronExpr converts standard 5-part cron "0 2 * * *" into 6-part "0 0 2 * * *" with seconds if needed
func normalizeCronExpr(spec string) string {
	parts := strings.Fields(spec)
	if len(parts) == 5 {
		// Prepend 0 for seconds
		return "0 " + spec
	}
	return spec
}
