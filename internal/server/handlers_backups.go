package server

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"xtrabackup-web/internal/model"
)

// HandleBackups lists all backup archive files
func (s *Server) HandleBackups(w http.ResponseWriter, r *http.Request) {
	entries, err := os.ReadDir(s.cfg.BackupDir)
	if err != nil {
		s.errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}

	items := make([]model.BackupItem, 0)
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".tar.gz") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}

		fullPath := filepath.Join(s.cfg.BackupDir, e.Name())
		meta := readMetadataFromTarGz(fullPath)

		s3Uploaded := false
		s3URL := ""
		if meta != nil && meta.S3Uploaded {
			s3Uploaded = true
			s3URL = meta.S3URL
		}

		items = append(items, model.BackupItem{
			FileName:   e.Name(),
			FilePath:   fullPath,
			SizeBytes:  info.Size(),
			SizeHuman:  formatBytes(info.Size()),
			ModTime:    info.ModTime(),
			Metadata:   meta,
			S3Uploaded: s3Uploaded,
			S3URL:      s3URL,
		})
	}

	seen := make(map[string]int, len(items))
	for i, it := range items {
		seen[it.FileName] = i
	}
	if s.s3 != nil && s.s3.GetConfig().Enabled {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		s3Objs, s3Err := s.s3.ListObjects(ctx)
		cancel()
		if s3Err == nil {
			for _, obj := range s3Objs {
				if idx, ok := seen[obj.FileName]; ok {
					items[idx].S3Uploaded = true
					items[idx].S3URL = obj.S3URL
				} else {
					items = append(items, model.BackupItem{
						FileName:   obj.FileName,
						SizeBytes:  obj.SizeBytes,
						SizeHuman:  formatBytes(obj.SizeBytes),
						ModTime:    obj.ModTime,
						Metadata:   obj.Metadata,
						S3Uploaded: true,
						S3URL:      obj.S3URL,
					})
				}
			}
		}
	}

	sort.Slice(items, func(i, j int) bool {
		return items[i].ModTime.After(items[j].ModTime)
	})

	s.jsonResponse(w, http.StatusOK, items)
}

// HandleBackupDelete removes a backup archive
func (s *Server) HandleBackupDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete {
		s.errorResponse(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}
	fileName := filepath.Base(r.PathValue("name"))
	if !isValidBackupFileName(fileName) {
		s.errorResponse(w, http.StatusBadRequest, "Invalid backup filename")
		return
	}
	fullPath := filepath.Join(s.cfg.BackupDir, fileName)
	if err := os.Remove(fullPath); err != nil && !os.IsNotExist(err) {
		s.errorResponse(w, http.StatusInternalServerError, err.Error())
		return
	}
	if s.s3 != nil && s.s3.GetConfig().Enabled {
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		s3Err := s.s3.DeleteFile(ctx, fileName)
		cancel()
		if s3Err != nil {
			s.errorResponse(w, http.StatusInternalServerError, s3Err.Error())
			return
		}
	}
	s.jsonResponse(w, http.StatusOK, map[string]string{"status": "deleted"})
}

// HandleBackupDownload streams the file for download
func (s *Server) HandleBackupDownload(w http.ResponseWriter, r *http.Request) {
	fileName := filepath.Base(r.PathValue("name"))
	if !isValidBackupFileName(fileName) {
		s.errorResponse(w, http.StatusBadRequest, "Invalid backup filename")
		return
	}
	fullPath := filepath.Join(s.cfg.BackupDir, fileName)
	if _, err := os.Stat(fullPath); os.IsNotExist(err) {
		s.errorResponse(w, http.StatusNotFound, "Backup file not found")
		return
	}

	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=\"%s\"", fileName))
	w.Header().Set("Content-Type", "application/gzip")
	http.ServeFile(w, r, fullPath)
}

// HandleBackupUploadS3 manually uploads a single backup archive to S3
func (s *Server) HandleBackupUploadS3(w http.ResponseWriter, r *http.Request) {
	fileName := filepath.Base(r.PathValue("name"))
	if !isValidBackupFileName(fileName) {
		s.errorResponse(w, http.StatusBadRequest, "Invalid backup filename")
		return
	}
	fullPath := filepath.Join(s.cfg.BackupDir, fileName)

	if _, err := os.Stat(fullPath); os.IsNotExist(err) {
		s.errorResponse(w, http.StatusNotFound, "Backup file not found")
		return
	}

	job := s.jobs.CreateJob(model.JobTypeS3Upload, fmt.Sprintf("Upload '%s' to S3", fileName))
	go func() {
		job.SetStatus(model.JobStatusRunning, 10, "")
		job.AddLog(fmt.Sprintf("==> [START] Uploading %s to S3...", fileName))
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
		defer cancel()

		s3URL, err := s.s3.UploadFile(ctx, fullPath, fileName)
		if err != nil {
			job.AddLog("==> [ERROR] " + err.Error())
			job.SetStatus(model.JobStatusFailed, 100, err.Error())
		} else {
			job.AddLog(fmt.Sprintf("==> [SUCCESS] Uploaded to: %s", s3URL))
			job.SetStatus(model.JobStatusCompleted, 100, "")
		}
	}()

	s.jsonResponse(w, http.StatusAccepted, job)
}

func readMetadataFromTarGz(tarGzPath string) *model.BackupMetadata {
	f, err := os.Open(tarGzPath)
	if err != nil { return nil }
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil { return nil }
	defer gz.Close()

	tr := tar.NewReader(gz)
	for {
		h, err := tr.Next()
		if err != nil { return nil }
		if h.Name == "metadata.json" {
			var meta model.BackupMetadata
			if data, err := io.ReadAll(tr); err == nil && json.Unmarshal(data, &meta) == nil {
				return &meta
			}
			return nil
		}
	}
}

func isValidBackupFileName(name string) bool {
	return name != "" && name != "." && name != ".." && strings.HasSuffix(name, ".tar.gz")
}
