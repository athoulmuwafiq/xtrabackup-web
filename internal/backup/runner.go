package backup

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"xtrabackup-web/internal/config"
	"xtrabackup-web/internal/database"
	"xtrabackup-web/internal/model"
)

type S3Uploader interface {
	UploadFile(ctx context.Context, localFilePath, objectName string) (string, error)
	UploadBytes(ctx context.Context, objectName string, data []byte, contentType string) error
	GetConfig() model.S3Config
}

// RunBackup executes the full backup workflow
func RunBackup(job *model.Job, cfg *config.AppConfig, conn model.Connection, req model.BackupRequest, s3Uploader S3Uploader) {
	startTime := time.Now()
	job.SetStatus(model.JobStatusRunning, 5, "")
	job.AddLog(fmt.Sprintf("==> [START] Backup initiated for database: '%s' on %s:%d", req.Database, conn.Host, conn.Port))

	if conn.DataDir == "" {
		if detected, err := database.GetDataDir(conn); err == nil && detected != "" {
			conn.DataDir = detected
			job.AddLog(fmt.Sprintf("    Auto-detected MySQL datadir: %s", conn.DataDir))
		}
	}

	workDir := filepath.Join(cfg.TempDir, fmt.Sprintf("work_%s", job.ID))
	if err := os.MkdirAll(workDir, 0755); err != nil {
		fail(job, fmt.Sprintf("Failed to create work directory: %v", err))
		return
	}
	defer os.RemoveAll(workDir)

	// Step 1: Dump Schema DDL
	job.SetStatus(model.JobStatusRunning, 15, "")
	job.AddLog(fmt.Sprintf("==> [STEP 1/4] Extracting table schemas for database: '%s'", req.Database))
	schemaSQL, tables, err := database.DumpSchema(conn, req.Database)
	if err != nil {
		fail(job, fmt.Sprintf("Failed to extract schema DDL: %v", err))
		return
	}
	job.AddLog(fmt.Sprintf("    Found %d tables: %s", len(tables), strings.Join(tables, ", ")))

	schemaPath := filepath.Join(workDir, "schema.sql")
	if err := os.WriteFile(schemaPath, []byte(schemaSQL), 0644); err != nil {
		fail(job, fmt.Sprintf("Failed to write schema.sql: %v", err))
		return
	}

	// Step 2: Run XtraBackup to stream data.xbstream
	job.SetStatus(model.JobStatusRunning, 35, "")
	job.AddLog("==> [STEP 2/4] Executing Percona XtraBackup (streaming xbstream)...")

	xbstreamPath := filepath.Join(workDir, "data.xbstream")
	xbFile, err := os.Create(xbstreamPath)
	if err != nil {
		fail(job, fmt.Sprintf("Failed to create xbstream output file: %v", err))
		return
	}

	var streamErr error
	if conn.UseSSH {
		streamErr = streamSSHBackup(conn, req.Database, xbFile, job)
	} else {
		streamErr = streamLocalBackup(cfg, conn, req.Database, xbFile, job)
	}
	_ = xbFile.Close()

	if streamErr != nil {
		fail(job, streamErr.Error())
		return
	}

	// Step 3: Create metadata.json
	job.SetStatus(model.JobStatusRunning, 75, "")
	job.AddLog("==> [STEP 3/4] Generating bundle metadata...")

	timestamp := time.Now().UTC()
	archiveName := fmt.Sprintf("%s_%s.tar.gz", req.Database, timestamp.Format("20060102_150405"))
	destArchivePath := filepath.Join(cfg.BackupDir, archiveName)

	duration := time.Since(startTime)
	durationHuman := duration.Round(time.Millisecond).String()

	meta := model.BackupMetadata{
		Version:       "1.0",
		SourceDB:      req.Database,
		Timestamp:     timestamp,
		DurationSec:   duration.Seconds(),
		DurationHuman: durationHuman,
		Tables:        tables,
		TotalTables:   len(tables),
		Engine:        "InnoDB",
		ArchiveName:   archiveName,
	}

	metaJSON, _ := json.MarshalIndent(meta, "", "  ")
	metaPath := filepath.Join(workDir, "metadata.json")
	_ = os.WriteFile(metaPath, metaJSON, 0644)

	// Step 4: Pack into .tar.gz bundle
	job.SetStatus(model.JobStatusRunning, 85, "")
	job.AddLog(fmt.Sprintf("==> [STEP 4/4] Packing into single archive: %s", archiveName))

	if err := createTarGz(destArchivePath, []string{metaPath, schemaPath, xbstreamPath}); err != nil {
		fail(job, fmt.Sprintf("Failed to create final archive bundle: %v", err))
		return
	}

	fi, err := os.Stat(destArchivePath)
	if err == nil {
		meta.SizeBytes = fi.Size()
		job.AddLog(fmt.Sprintf("==> [SUCCESS] Local archive created! Duration: %s, Size: %.2f MB",
			durationHuman, float64(fi.Size())/(1024*1024)))
	}

	// Step 5: Optional S3 Upload
	if s3Uploader != nil && conn.UploadS3 && s3Uploader.GetConfig().Enabled {
		uploadAndCleanup(job, conn, s3Uploader, destArchivePath, archiveName, &meta)
	}

	job.SetStatus(model.JobStatusCompleted, 100, "")
}

func uploadAndCleanup(job *model.Job, conn model.Connection, s3Uploader S3Uploader, destArchivePath, archiveName string, meta *model.BackupMetadata) {
	job.SetStatus(model.JobStatusRunning, 92, "")
	job.AddLog(fmt.Sprintf("==> [S3] Uploading %s to S3 bucket '%s'...", archiveName, s3Uploader.GetConfig().Bucket))
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	s3URL, err := s3Uploader.UploadFile(ctx, destArchivePath, archiveName)
	cancel()
	if err != nil {
		job.AddLog(fmt.Sprintf("==> [WARNING] S3 upload failed: %v", err))
		return
	}
	meta.S3Uploaded = true
	meta.S3URL = s3URL
	job.AddLog(fmt.Sprintf("==> [S3] Successfully uploaded to: %s", s3URL))
	if updatedMeta, mErr := json.MarshalIndent(meta, "", "  "); mErr == nil {
		mCtx, mCancel := context.WithTimeout(context.Background(), 30*time.Second)
		_ = s3Uploader.UploadBytes(mCtx, archiveName+".meta.json", updatedMeta, "application/json")
		mCancel()
	}
	if conn.DeleteLocalAfterS3 {
		if rmErr := os.Remove(destArchivePath); rmErr != nil {
			job.AddLog(fmt.Sprintf("==> [WARNING] Failed to delete local archive: %v", rmErr))
		} else {
			job.AddLog(fmt.Sprintf("==> [CLEANUP] Deleted local archive '%s' after successful S3 upload.", archiveName))
		}
	}
}

func fail(job *model.Job, errMsg string) {
	job.AddLog("==> [ERROR] " + errMsg)
	job.SetStatus(model.JobStatusFailed, 100, errMsg)
}
