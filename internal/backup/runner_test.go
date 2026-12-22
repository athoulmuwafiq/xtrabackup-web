package backup

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"xtrabackup-web/internal/model"
)

type mockS3Uploader struct {
	failUpload bool
}

func (m *mockS3Uploader) UploadFile(ctx context.Context, localFilePath, objectName string) (string, error) {
	if m.failUpload {
		return "", errors.New("network timeout")
	}
	return "s3://test-bucket/" + objectName, nil
}

func (m *mockS3Uploader) UploadBytes(ctx context.Context, objectName string, data []byte, contentType string) error {
	return nil
}

func (m *mockS3Uploader) GetConfig() model.S3Config {
	return model.S3Config{Enabled: true, Bucket: "test-bucket"}
}

func TestUploadAndCleanup(t *testing.T) {
	tmpDir := t.TempDir()

	t.Run("Delete local archive when S3 upload succeeds", func(t *testing.T) {
		archivePath := filepath.Join(tmpDir, "db_del.tar.gz")
		if err := os.WriteFile(archivePath, []byte("data"), 0644); err != nil {
			t.Fatal(err)
		}
		job := &model.Job{ID: "j1"}
		meta := model.BackupMetadata{}
		conn := model.Connection{UploadS3: true, DeleteLocalAfterS3: true}

		uploadAndCleanup(job, conn, &mockS3Uploader{}, archivePath, "db_del.tar.gz", &meta)

		if !meta.S3Uploaded {
			t.Fatal("expected S3Uploaded=true")
		}
		if _, err := os.Stat(archivePath); !os.IsNotExist(err) {
			t.Fatal("expected local archive to be deleted")
		}
	})

	t.Run("Keep local archive when DeleteLocalAfterS3 is false", func(t *testing.T) {
		archivePath := filepath.Join(tmpDir, "db_keep.tar.gz")
		if err := os.WriteFile(archivePath, []byte("data"), 0644); err != nil {
			t.Fatal(err)
		}
		job := &model.Job{ID: "j2"}
		meta := model.BackupMetadata{}
		conn := model.Connection{UploadS3: true, DeleteLocalAfterS3: false}

		uploadAndCleanup(job, conn, &mockS3Uploader{}, archivePath, "db_keep.tar.gz", &meta)

		if _, err := os.Stat(archivePath); err != nil {
			t.Fatalf("expected local archive to remain, got err: %v", err)
		}
	})

	t.Run("Keep local archive when S3 upload fails", func(t *testing.T) {
		archivePath := filepath.Join(tmpDir, "db_fail.tar.gz")
		if err := os.WriteFile(archivePath, []byte("data"), 0644); err != nil {
			t.Fatal(err)
		}
		job := &model.Job{ID: "j3"}
		meta := model.BackupMetadata{}
		conn := model.Connection{UploadS3: true, DeleteLocalAfterS3: true}

		uploadAndCleanup(job, conn, &mockS3Uploader{failUpload: true}, archivePath, "db_fail.tar.gz", &meta)

		if meta.S3Uploaded {
			t.Fatal("expected S3Uploaded=false on upload failure")
		}
		if _, err := os.Stat(archivePath); err != nil {
			t.Fatalf("expected local archive to be preserved on S3 failure, got err: %v", err)
		}
	})
}
