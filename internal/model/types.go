package model

import (
	"sync"
	"time"
)

// Connection represents a saved MySQL database configuration (configured per-database)
type Connection struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Host          string     `json:"host"`
	Port          int        `json:"port"`
	User          string     `json:"user"`
	Password      string     `json:"password"`
	Database      string     `json:"database"` // Specific database name (connection per-db)
	DataDir       string     `json:"data_dir"` // Path to MySQL datadir (auto-detected if empty)
	UseSSH        bool       `json:"use_ssh"`
	SSHHost       string     `json:"ssh_host,omitempty"`
	SSHPort       int        `json:"ssh_port,omitempty"`
	SSHUser       string     `json:"ssh_user,omitempty"`
	SSHPassword   string     `json:"ssh_password,omitempty"`
	SSHPrivateKey string     `json:"ssh_key,omitempty"`
	CronEnabled   bool       `json:"cron_enabled"`
	CronSchedule  string     `json:"cron_schedule,omitempty"` // e.g. "0 */6 * * *" or "0 2 * * *"
	RetentionDays int        `json:"retention_days,omitempty"` // Retention in days (e.g. 3)
	UploadS3           bool       `json:"upload_s3"`                // Automatically upload to S3 upon backup
	DeleteLocalAfterS3 bool       `json:"delete_local_after_s3"`    // Delete local archive if S3 upload succeeds
	LastBackupAt  *time.Time `json:"last_backup_at,omitempty"`
	NextBackupAt  *time.Time `json:"next_backup_at,omitempty"`
	LastStatus    string     `json:"last_status,omitempty"` // "idle", "running", "completed", "failed"
	CreatedAt     time.Time  `json:"created_at"`
}

// S3Config holds S3 / Object Storage connection settings
type S3Config struct {
	Enabled   bool   `json:"enabled"`
	Endpoint  string `json:"endpoint"`   // e.g. s3.ap-southeast-1.amazonaws.com or custom/minio
	Region    string `json:"region"`     // e.g. ap-southeast-1 or us-east-1
	Bucket    string `json:"bucket"`     // Bucket name
	AccessKey string `json:"access_key"` // S3 Access Key ID
	SecretKey string `json:"secret_key"` // S3 Secret Access Key
	Prefix    string `json:"prefix"`     // e.g. "mysql-backups/"
	UseSSL    bool   `json:"use_ssl"`    // Use HTTPS
	PathStyle bool   `json:"path_style"` // Force path style (for MinIO / local S3)
}

// BackupMetadata is saved inside the .tar.gz bundle as metadata.json
type BackupMetadata struct {
	Version       string    `json:"version"`
	SourceDB      string    `json:"source_db"`
	Timestamp     time.Time `json:"timestamp"`
	DurationSec   float64   `json:"duration_sec"`
	DurationHuman string    `json:"duration_human"`
	Tables        []string  `json:"tables"`
	TotalTables   int       `json:"total_tables"`
	Engine        string    `json:"engine"`
	ArchiveName   string    `json:"archive_name"`
	SizeBytes     int64     `json:"size_bytes"`
	S3Uploaded    bool      `json:"s3_uploaded,omitempty"`
	S3URL         string    `json:"s3_url,omitempty"`
}

// BackupItem represents an existing backup file on disk
type BackupItem struct {
	FileName   string          `json:"file_name"`
	FilePath   string          `json:"file_path"`
	SizeBytes  int64           `json:"size_bytes"`
	SizeHuman  string          `json:"size_human"`
	ModTime    time.Time       `json:"mod_time"`
	Metadata   *BackupMetadata `json:"metadata,omitempty"`
	S3Uploaded bool            `json:"s3_uploaded"`
	S3URL      string          `json:"s3_url,omitempty"`
}

// BackupRequest payload from UI
type BackupRequest struct {
	ConnectionID string `json:"connection_id"`
	Database     string `json:"database"`
	Compress     bool   `json:"compress"`
	Notes        string `json:"notes"`
}

// RestoreRequest payload from UI
type RestoreRequest struct {
	BackupFileName     string `json:"backup_file_name"`
	TargetConnectionID string `json:"target_connection_id"`
	TargetDatabase     string `json:"target_database"`
}

// Job represents a running or finished background operation
type Job struct {
	ID            string     `json:"id"`
	Type          JobType    `json:"type"`
	Title         string     `json:"title"`
	Status        JobStatus  `json:"status"`
	Progress      int        `json:"progress"` // 0 - 100
	Error         string     `json:"error,omitempty"`
	DurationSec   float64    `json:"duration_sec"`
	DurationHuman string     `json:"duration_human"`
	CreatedAt     time.Time  `json:"created_at"`
	FinishedAt    *time.Time `json:"finished_at,omitempty"`
	Logs          []string   `json:"logs"`

	mu          sync.RWMutex
	logChan     chan string
	subscribers []chan string
}
