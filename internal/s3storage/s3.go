package s3storage

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"xtrabackup-web/internal/model"
)

type S3Manager struct {
	mu         sync.RWMutex
	configFile string
	config     model.S3Config
}

func NewS3Manager(configFile string) *S3Manager {
	mgr := &S3Manager{configFile: configFile}
	mgr.load()
	return mgr
}

func (m *S3Manager) load() {
	m.mu.Lock()
	defer m.mu.Unlock()

	data, err := os.ReadFile(m.configFile)
	if err != nil {
		return
	}
	var cfg model.S3Config
	if err := json.Unmarshal(data, &cfg); err == nil {
		m.config = cfg
	}
}

func (m *S3Manager) save() error {
	data, err := json.MarshalIndent(m.config, "", "  ")
	if err != nil {
		return err
	}
	_ = os.MkdirAll(filepath.Dir(m.configFile), 0750)
	return os.WriteFile(m.configFile, data, 0600)
}

func (m *S3Manager) GetConfig() model.S3Config {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.config
}

func (m *S3Manager) SaveConfig(cfg model.S3Config) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.config = cfg
	return m.save()
}

// BuildClient creates a MinIO/S3 client from configuration
func BuildClient(cfg model.S3Config) (*minio.Client, error) {
	if cfg.Endpoint == "" {
		return nil, fmt.Errorf("S3 endpoint cannot be empty")
	}

	endpoint := cfg.Endpoint
	useSSL := cfg.UseSSL

	// Strip http:// or https:// if provided in endpoint string
	if strings.HasPrefix(endpoint, "http://") {
		endpoint = strings.TrimPrefix(endpoint, "http://")
		useSSL = false
	} else if strings.HasPrefix(endpoint, "https://") {
		endpoint = strings.TrimPrefix(endpoint, "https://")
		useSSL = true
	}

	// Remove trailing slashes or paths
	if u, err := url.Parse("http://" + endpoint); err == nil && u.Host != "" {
		endpoint = u.Host
	}

	region := cfg.Region
	if region == "" {
		region = "us-east-1"
	}

	opts := &minio.Options{
		Creds:  credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""),
		Secure: useSSL,
		Region: region,
	}
	if cfg.PathStyle {
		opts.BucketLookup = minio.BucketLookupPath
	}

	return minio.New(endpoint, opts)
}

// TestConnection tests whether credentials and bucket access are valid
func (m *S3Manager) TestConnection(cfg model.S3Config) error {
	client, err := BuildClient(cfg)
	if err != nil {
		return fmt.Errorf("failed to initialize S3 client: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if cfg.Bucket == "" {
		// Just verify listing buckets
		_, err := client.ListBuckets(ctx)
		if err != nil {
			return fmt.Errorf("failed to list buckets: %w", err)
		}
		return nil
	}

	exists, err := client.BucketExists(ctx, cfg.Bucket)
	if err != nil {
		return fmt.Errorf("failed checking bucket '%s': %w", cfg.Bucket, err)
	}
	if !exists {
		return fmt.Errorf("bucket '%s' does not exist or access is forbidden", cfg.Bucket)
	}

	return nil
}

// UploadFile uploads a file to S3 according to saved or provided config
func (m *S3Manager) UploadFile(ctx context.Context, localFilePath, objectName string) (string, error) {
	cfg := m.GetConfig()
	if !cfg.Enabled {
		return "", fmt.Errorf("S3 storage is not enabled in settings")
	}

	client, err := BuildClient(cfg)
	if err != nil {
		return "", err
	}

	prefix := strings.Trim(cfg.Prefix, "/")
	fullObjectName := objectName
	if prefix != "" {
		fullObjectName = prefix + "/" + objectName
	}

	info, err := client.FPutObject(ctx, cfg.Bucket, fullObjectName, localFilePath, minio.PutObjectOptions{
		ContentType: "application/gzip",
	})
	if err != nil {
		return "", fmt.Errorf("S3 upload failed: %w", err)
	}

	s3URL := fmt.Sprintf("s3://%s/%s", cfg.Bucket, info.Key)
	return s3URL, nil
}
