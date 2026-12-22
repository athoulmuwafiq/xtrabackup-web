package s3storage

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"xtrabackup-web/internal/model"
)

// S3ObjectSummary represents a backup archive stored in S3.
type S3ObjectSummary struct {
	FileName  string
	SizeBytes int64
	ModTime   time.Time
	S3URL     string
	Metadata  *model.BackupMetadata
}

// ListObjects lists .tar.gz backup archives in the configured S3 bucket/prefix.
func (m *S3Manager) ListObjects(ctx context.Context) ([]S3ObjectSummary, error) {
	cfg := m.GetConfig()
	if !cfg.Enabled {
		return nil, fmt.Errorf("S3 storage is not enabled")
	}

	client, err := BuildClient(cfg)
	if err != nil {
		return nil, err
	}

	prefix := strings.Trim(cfg.Prefix, "/")
	if prefix != "" {
		prefix += "/"
	}

	var results []S3ObjectSummary
	metaKeys := make(map[string]bool)
	var rawObjs []minio.ObjectInfo

	for obj := range client.ListObjects(ctx, cfg.Bucket, minio.ListObjectsOptions{
		Prefix:    prefix,
		Recursive: true,
	}) {
		if obj.Err != nil {
			return nil, obj.Err
		}
		if strings.HasSuffix(obj.Key, ".tar.gz.meta.json") {
			metaKeys[obj.Key] = true
			continue
		}
		if strings.HasSuffix(obj.Key, ".tar.gz") {
			rawObjs = append(rawObjs, obj)
		}
	}

	for _, obj := range rawObjs {
		var meta *model.BackupMetadata
		metaKey := obj.Key + ".meta.json"
		if metaKeys[metaKey] {
			meta = fetchMetadata(ctx, client, cfg.Bucket, metaKey)
		}
		results = append(results, S3ObjectSummary{
			FileName:  filepath.Base(obj.Key),
			SizeBytes: obj.Size,
			ModTime:   obj.LastModified,
			S3URL:     fmt.Sprintf("s3://%s/%s", cfg.Bucket, obj.Key),
			Metadata:  meta,
		})
	}
	return results, nil
}

func fetchMetadata(ctx context.Context, client *minio.Client, bucket, key string) *model.BackupMetadata {
	obj, err := client.GetObject(ctx, bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil
	}
	defer obj.Close()
	var meta model.BackupMetadata
	if err := json.NewDecoder(obj).Decode(&meta); err != nil {
		return nil
	}
	return &meta
}

// UploadBytes uploads raw bytes (such as metadata JSON) to S3.
func (m *S3Manager) UploadBytes(ctx context.Context, objectName string, data []byte, contentType string) error {
	cfg := m.GetConfig()
	if !cfg.Enabled {
		return fmt.Errorf("S3 storage is not enabled in settings")
	}

	client, err := BuildClient(cfg)
	if err != nil {
		return err
	}

	prefix := strings.Trim(cfg.Prefix, "/")
	fullObjectName := objectName
	if prefix != "" {
		fullObjectName = prefix + "/" + objectName
	}

	_, err = client.PutObject(ctx, cfg.Bucket, fullObjectName, bytes.NewReader(data), int64(len(data)), minio.PutObjectOptions{
		ContentType: contentType,
	})
	return err
}

// DeleteFile deletes an archive and its optional .meta.json sidecar from S3.
func (m *S3Manager) DeleteFile(ctx context.Context, objectName string) error {
	cfg := m.GetConfig()
	if !cfg.Enabled {
		return nil
	}

	client, err := BuildClient(cfg)
	if err != nil {
		return err
	}

	prefix := strings.Trim(cfg.Prefix, "/")
	fullObjectName := objectName
	if prefix != "" {
		fullObjectName = prefix + "/" + objectName
	}

	if err := client.RemoveObject(ctx, cfg.Bucket, fullObjectName, minio.RemoveObjectOptions{}); err != nil {
		return fmt.Errorf("S3 delete failed: %w", err)
	}
	_ = client.RemoveObject(ctx, cfg.Bucket, fullObjectName+".meta.json", minio.RemoveObjectOptions{})
	return nil
}

// DownloadFile downloads an object from S3 to a local destination path.
func (m *S3Manager) DownloadFile(ctx context.Context, objectName, destPath string) error {
	cfg := m.GetConfig()
	if !cfg.Enabled {
		return fmt.Errorf("S3 storage is not enabled in settings")
	}

	client, err := BuildClient(cfg)
	if err != nil {
		return err
	}

	prefix := strings.Trim(cfg.Prefix, "/")
	fullObjectName := objectName
	if prefix != "" {
		fullObjectName = prefix + "/" + objectName
	}

	if err := client.FGetObject(ctx, cfg.Bucket, fullObjectName, destPath, minio.GetObjectOptions{}); err != nil {
		return fmt.Errorf("S3 download failed: %w", err)
	}
	return nil
}
