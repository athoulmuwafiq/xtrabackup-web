package config

import (
	"os"
	"path/filepath"
)

// AppConfig holds the application configuration
type AppConfig struct {
	Port         string
	StorageDir   string
	BackupDir    string
	TempDir      string
	ConfigFile   string
	S3ConfigFile string
	AuthUser     string // Optional HTTP Basic Auth username (default: admin)
	AuthPass     string // Optional HTTP Basic Auth password (default: hardcoded)
	DockerRunner bool   // Whether xtrabackup commands should run via docker container or host binary
	DockerImage  string // e.g. percona/percona-xtrabackup:8.0
}

// LoadConfig initializes config from environment or defaults
func LoadConfig() *AppConfig {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	storageDir := os.Getenv("STORAGE_DIR")
	if storageDir == "" {
		storageDir = "./storage"
	}
	if abs, err := filepath.Abs(storageDir); err == nil {
		storageDir = abs
	}

	backupDir := filepath.Join(storageDir, "backups")
	tempDir := filepath.Join(storageDir, "temp")

	_ = os.MkdirAll(backupDir, 0755)
	_ = os.MkdirAll(tempDir, 0755)

	dockerRunner := os.Getenv("USE_DOCKER_RUNNER") == "true"
	dockerImage := os.Getenv("XTRABACKUP_DOCKER_IMAGE")
	if dockerImage == "" {
		dockerImage = "percona/percona-xtrabackup:8.0"
	}

	authUser := os.Getenv("AUTH_USER")
	authPass := os.Getenv("AUTH_PASS")

	return &AppConfig{
		Port:         port,
		StorageDir:   storageDir,
		BackupDir:    backupDir,
		TempDir:      tempDir,
		ConfigFile:   filepath.Join(storageDir, "connections.json"),
		S3ConfigFile: filepath.Join(storageDir, "s3_config.json"),
		AuthUser:     authUser,
		AuthPass:     authPass,
		DockerRunner: dockerRunner,
		DockerImage:  dockerImage,
	}
}
