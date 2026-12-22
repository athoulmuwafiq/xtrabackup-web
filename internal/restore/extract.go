package restore

import (
	"archive/tar"
	"compress/gzip"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"xtrabackup-web/internal/config"
	"xtrabackup-web/internal/model"
)

func extractTarGz(tarGzPath, targetDir string) error {
	f, err := os.Open(tarGzPath)
	if err != nil {
		return err
	}
	defer f.Close()

	gzReader, err := gzip.NewReader(f)
	if err != nil {
		return err
	}
	defer gzReader.Close()

	tarReader := tar.NewReader(gzReader)
	for {
		header, err := tarReader.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}

		target := filepath.Join(targetDir, header.Name)
		switch header.Typeflag {
		case tar.TypeDir:
			_ = os.MkdirAll(target, 0755)
		case tar.TypeReg:
			outFile, err := os.OpenFile(target, os.O_CREATE|os.O_RDWR, os.FileMode(header.Mode))
			if err != nil {
				return err
			}
			if _, err := io.Copy(outFile, tarReader); err != nil {
				_ = outFile.Close()
				return err
			}
			_ = outFile.Close()
		}
	}
	return nil
}

func runXbstreamExtract(cfg *config.AppConfig, xbstreamFile, destDir string, job *model.Job) error {
	inFile, err := os.Open(xbstreamFile)
	if err != nil {
		return err
	}
	defer inFile.Close()

	var cmd *exec.Cmd
	if cfg.DockerRunner {
		cmd = exec.Command("docker", "run", "--rm", "-i", "--user", "root",
			"-v", fmt.Sprintf("%s:/work", destDir),
			cfg.DockerImage,
			"xbstream", "-x", "-C", "/work",
		)
	} else {
		cmd = exec.Command("xbstream", "-x", "-C", destDir)
	}

	cmd.Stdin = inFile
	var errBuf strings.Builder
	cmd.Stderr = &errBuf
	if err := cmd.Run(); err != nil {
		job.AddLog("[xbstream stderr] " + errBuf.String())
		return fmt.Errorf("%w: %s", err, errBuf.String())
	}
	return nil
}

func runXtraBackupPrepareExport(cfg *config.AppConfig, dataDir string, job *model.Job) error {
	var cmd *exec.Cmd
	if cfg.DockerRunner {
		cmd = exec.Command("docker", "run", "--rm", "--user", "root",
			"-v", fmt.Sprintf("%s:/data", dataDir),
			cfg.DockerImage,
			"xtrabackup", "--prepare", "--export", "--target-dir=/data",
		)
	} else {
		cmd = exec.Command("xtrabackup", "--prepare", "--export", fmt.Sprintf("--target-dir=%s", dataDir))
	}

	stderr, err := cmd.StderrPipe()
	if err != nil {
		return err
	}

	if err := cmd.Start(); err != nil {
		return err
	}

	buf := make([]byte, 1024)
	var logAccumulator string
	for {
		n, rErr := stderr.Read(buf)
		if n > 0 {
			text := string(buf[:n])
			logAccumulator += text
			lines := strings.Split(logAccumulator, "\n")
			for i := 0; i < len(lines)-1; i++ {
				line := strings.TrimSpace(lines[i])
				if line != "" {
					job.AddLog("[prepare] " + line)
				}
			}
			logAccumulator = lines[len(lines)-1]
		}
		if rErr != nil {
			break
		}
	}

	return cmd.Wait()
}
