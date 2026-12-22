package model

import (
	"encoding/json"
	"fmt"
	"sync"
	"testing"
)

func TestJobConcurrency(t *testing.T) {
	job := NewJob("test-1", JobTypeBackup, "Test Job")

	var wg sync.WaitGroup
	// 5 concurrent log writers
	for i := 0; i < 5; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			for j := 0; j < 50; j++ {
				job.AddLog(fmt.Sprintf("Worker %d line %d", workerID, j))
			}
		}(i)
	}

	// 5 concurrent JSON readers
	for i := 0; i < 5; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 50; j++ {
				_, err := json.Marshal(job)
				if err != nil {
					t.Errorf("Marshal error: %v", err)
				}
				_ = job.GetLogs()
				_ = job.GetStatus()
			}
		}()
	}

	wg.Wait()
}
