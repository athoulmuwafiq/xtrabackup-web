package restore

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"xtrabackup-web/internal/config"
	"xtrabackup-web/internal/database"
	"xtrabackup-web/internal/model"
)

// S3Downloader defines S3 download capability for restore.
type S3Downloader interface {
	DownloadFile(ctx context.Context, objectName, destPath string) error
	GetConfig() model.S3Config
}

// RunRestore executes the automated restore workflow
func RunRestore(job *model.Job, cfg *config.AppConfig, conn model.Connection, req model.RestoreRequest, s3Downloader S3Downloader) {
	startTime := time.Now()
	job.SetStatus(model.JobStatusRunning, 5, "")
	job.AddLog(fmt.Sprintf("==> [START] Restore initiated for archive: '%s' to database '%s' on %s:%d",
		req.BackupFileName, req.TargetDatabase, conn.Host, conn.Port))

	if conn.DataDir == "" {
		if detected, err := database.GetDataDir(conn); err == nil && detected != "" {
			conn.DataDir = detected
			job.AddLog(fmt.Sprintf("    Auto-detected MySQL datadir: %s", conn.DataDir))
		}
	}

	workDir := filepath.Join(cfg.TempDir, fmt.Sprintf("restore_%s", job.ID))
	if err := os.MkdirAll(workDir, 0755); err != nil {
		fail(job, fmt.Sprintf("Failed to create restore workspace: %v", err))
		return
	}
	defer func() {
		if cfg.DockerRunner {
			_ = exec.Command("docker", "run", "--rm", "-v", fmt.Sprintf("%s:/work", workDir),
				"alpine", "sh", "-c", "rm -rf /work/* /work/.* 2>/dev/null || true").Run()
		}
		_ = os.RemoveAll(workDir)
	}()

	archivePath := filepath.Join(cfg.BackupDir, req.BackupFileName)
	if _, err := os.Stat(archivePath); err != nil {
		if s3Downloader != nil && s3Downloader.GetConfig().Enabled {
			archivePath = filepath.Join(workDir, filepath.Base(req.BackupFileName))
			job.AddLog(fmt.Sprintf("==> [S3] Downloading '%s' from S3 bucket '%s'...", req.BackupFileName, s3Downloader.GetConfig().Bucket))
			dlCtx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
			dlErr := s3Downloader.DownloadFile(dlCtx, req.BackupFileName, archivePath)
			cancel()
			if dlErr != nil {
				fail(job, fmt.Sprintf("Failed to download archive from S3: %v", dlErr))
				return
			}
			job.AddLog("    S3 download complete (temporary file will be deleted after restore).")
		} else {
			fail(job, fmt.Sprintf("Backup archive not found: %v", err))
			return
		}
	}

	// 1. Extract tar.gz bundle
	job.SetStatus(model.JobStatusRunning, 15, "")
	job.AddLog("==> [STEP 1/5] Extracting archive bundle...")

	if err := extractTarGz(archivePath, workDir); err != nil {
		fail(job, fmt.Sprintf("Failed to extract bundle: %v", err))
		return
	}

	// Read metadata.json
	metaPath := filepath.Join(workDir, "metadata.json")
	metaBytes, err := os.ReadFile(metaPath)
	if err != nil {
		fail(job, fmt.Sprintf("Failed to read metadata.json: %v", err))
		return
	}
	var meta model.BackupMetadata
	if err := json.Unmarshal(metaBytes, &meta); err != nil {
		fail(job, fmt.Sprintf("Failed to parse metadata.json: %v", err))
		return
	}
	job.AddLog(fmt.Sprintf("    Source Database was: '%s', Total Tables: %d", meta.SourceDB, len(meta.Tables)))

	// 2. Extract xbstream
	job.SetStatus(model.JobStatusRunning, 30, "")
	job.AddLog("==> [STEP 2/5] Extracting Percona xbstream payload...")

	dataDir := filepath.Join(workDir, "data")
	_ = os.MkdirAll(dataDir, 0755)

	xbstreamPath := filepath.Join(workDir, "data.xbstream")
	if err := runXbstreamExtract(cfg, xbstreamPath, dataDir, job); err != nil {
		fail(job, fmt.Sprintf("Failed to extract xbstream: %v", err))
		return
	}

	// 3. Prepare with --export
	job.SetStatus(model.JobStatusRunning, 50, "")
	job.AddLog("==> [STEP 3/5] Preparing tablespaces with --export...")

	if err := runXtraBackupPrepareExport(cfg, dataDir, job); err != nil {
		fail(job, fmt.Sprintf("Failed to prepare export: %v", err))
		return
	}

	// 4. Create target database and execute schema DDL
	job.SetStatus(model.JobStatusRunning, 65, "")
	job.AddLog(fmt.Sprintf("==> [STEP 4/5] Creating database '%s' and applying table schemas...", req.TargetDatabase))

	if err := database.EnsureDatabase(conn, req.TargetDatabase); err != nil {
		fail(job, fmt.Sprintf("Failed to ensure target database exists: %v", err))
		return
	}

	schemaPath := filepath.Join(workDir, "schema.sql")
	schemaBytes, err := os.ReadFile(schemaPath)
	if err != nil {
		fail(job, fmt.Sprintf("Failed to read schema.sql: %v", err))
		return
	}

	if err := database.ExecuteScript(conn, req.TargetDatabase, string(schemaBytes)); err != nil {
		fail(job, fmt.Sprintf("Failed to execute schema DDL on target database: %v", err))
		return
	}
	job.AddLog("    Tables created successfully in target database.")

	// 5. Tablespace Import per table
	job.SetStatus(model.JobStatusRunning, 80, "")
	job.AddLog("==> [STEP 5/5] Importing physical tablespaces (Transportable Tablespaces)...")

	sourceTableDir := filepath.Join(dataDir, meta.SourceDB)
	targetMySQLDBDir := filepath.Join(conn.DataDir, req.TargetDatabase)

	targetDB, err := database.OpenDB(conn, req.TargetDatabase)
	if err != nil {
		fail(job, fmt.Sprintf("Failed to connect to target database: %v", err))
		return
	}
	defer targetDB.Close()

	ctx := context.Background()
	dbConn, err := targetDB.Conn(ctx)
	if err != nil {
		fail(job, fmt.Sprintf("Failed to allocate connection from pool: %v", err))
		return
	}
	defer dbConn.Close()

	if _, err := dbConn.ExecContext(ctx, "SET FOREIGN_KEY_CHECKS = 0;"); err != nil {
		fail(job, fmt.Sprintf("Failed to disable foreign key checks: %v", err))
		return
	}

	successCount := 0
	for idx, tbl := range meta.Tables {
		job.AddLog(fmt.Sprintf("    [%d/%d] Processing table '%s'...", idx+1, len(meta.Tables), tbl))

		discardSQL := fmt.Sprintf("ALTER TABLE `%s` DISCARD TABLESPACE;", database.EscapeIdentifier(tbl))
		if _, err := dbConn.ExecContext(ctx, discardSQL); err != nil {
			fail(job, fmt.Sprintf("Failed to DISCARD TABLESPACE for %s: %v", tbl, err))
			return
		}

		if err := copyTableFiles(cfg, sourceTableDir, targetMySQLDBDir, tbl); err != nil {
			fail(job, fmt.Sprintf("Failed to copy table files for %s: %v", tbl, err))
			return
		}

		importSQL := fmt.Sprintf("ALTER TABLE `%s` IMPORT TABLESPACE;", database.EscapeIdentifier(tbl))
		if _, err := dbConn.ExecContext(ctx, importSQL); err != nil {
			fail(job, fmt.Sprintf("Failed to IMPORT TABLESPACE for %s: %v", tbl, err))
			return
		}

		successCount++
		job.AddLog(fmt.Sprintf("    ✓ Table '%s' imported successfully.", tbl))
	}

	_, _ = dbConn.ExecContext(ctx, "SET FOREIGN_KEY_CHECKS = 1;")

	duration := time.Since(startTime)
	job.AddLog(fmt.Sprintf("==> [SUCCESS] Restore complete in %s! All %d tables restored into '%s'.",
		duration.Round(time.Millisecond), successCount, req.TargetDatabase))
	job.SetStatus(model.JobStatusCompleted, 100, "")
}

func fail(job *model.Job, errMsg string) {
	job.AddLog("==> [ERROR] " + errMsg)
	job.SetStatus(model.JobStatusFailed, 100, errMsg)
}
