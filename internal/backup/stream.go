package backup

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
	"xtrabackup-web/internal/remotessh"
)

func streamSSHBackup(conn model.Connection, database string, xbFile *os.File, job *model.Job) error {
	job.AddLog(fmt.Sprintf("    Connecting via SSH to %s@%s:%d...", conn.SSHUser, conn.SSHHost, conn.SSHPort))
	remoteCmd := fmt.Sprintf("xtrabackup --backup --host=%s --port=%d --user=%s --password=%s --databases=%s --stream=xbstream",
		shellQuote(conn.Host), conn.Port, shellQuote(conn.User), shellQuote(conn.Password), shellQuote(database))

	res, err := remotessh.StartRemoteStream(conn, remoteCmd)
	if err != nil {
		return fmt.Errorf("failed to start remote xtrabackup via SSH: %w", err)
	}
	defer res.Close()

	// Stream remote stderr to logs in goroutine
	errCh := make(chan error, 1)
	go func() {
		buf := make([]byte, 1024)
		var acc string
		for {
			n, rErr := res.Stderr.Read(buf)
			if n > 0 {
				acc += string(buf[:n])
				lines := strings.Split(acc, "\n")
				for i := 0; i < len(lines)-1; i++ {
					line := strings.TrimSpace(lines[i])
					if line != "" {
						job.AddLog("[remote-xtrabackup] " + line)
					}
				}
				acc = lines[len(lines)-1]
			}
			if rErr != nil {
				break
			}
		}
		if strings.TrimSpace(acc) != "" {
			job.AddLog("[remote-xtrabackup] " + strings.TrimSpace(acc))
		}
		errCh <- nil
	}()

	if _, err := io.Copy(xbFile, res.Stdout); err != nil {
		return fmt.Errorf("failed during SSH data streaming: %w", err)
	}
	<-errCh

	if err := res.Session.Wait(); err != nil {
		return fmt.Errorf("remote xtrabackup exited with error: %w", err)
	}
	return nil
}

func streamLocalBackup(cfg *config.AppConfig, conn model.Connection, database string, xbFile *os.File, job *model.Job) error {
	var cmd *exec.Cmd
	if cfg.DockerRunner {
		args := []string{
			"run", "--rm", "--user", "root", "--network", "host",
		}
		if conn.DataDir != "" {
			args = append(args, "-v", fmt.Sprintf("%s:/var/lib/mysql:ro", conn.DataDir))
		}
		args = append(args,
			cfg.DockerImage,
			"xtrabackup", "--backup",
			fmt.Sprintf("--host=%s", conn.Host),
			fmt.Sprintf("--port=%d", conn.Port),
			fmt.Sprintf("--user=%s", conn.User),
			fmt.Sprintf("--password=%s", conn.Password),
			fmt.Sprintf("--databases=%s", database),
			"--stream=xbstream",
		)
		cmd = exec.Command("docker", args...)
	} else {
		cmd = exec.Command("xtrabackup",
			"--backup",
			fmt.Sprintf("--host=%s", conn.Host),
			fmt.Sprintf("--port=%d", conn.Port),
			fmt.Sprintf("--user=%s", conn.User),
			fmt.Sprintf("--password=%s", conn.Password),
			fmt.Sprintf("--databases=%s", database),
			"--stream=xbstream",
		)
	}

	cmd.Stdout = xbFile

	stderr, err := cmd.StderrPipe()
	if err != nil {
		return fmt.Errorf("failed to pipe stderr: %w", err)
	}

	if err := cmd.Start(); err != nil {
		return fmt.Errorf("failed to start xtrabackup command: %w", err)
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
					job.AddLog("[xtrabackup] " + line)
				}
			}
			logAccumulator = lines[len(lines)-1]
		}
		if rErr != nil {
			break
		}
	}
	if strings.TrimSpace(logAccumulator) != "" {
		job.AddLog("[xtrabackup] " + strings.TrimSpace(logAccumulator))
	}

	if err := cmd.Wait(); err != nil {
		return fmt.Errorf("xtrabackup failed: %w", err)
	}
	return nil
}

func createTarGz(tarGzPath string, files []string) error {
	outFile, err := os.Create(tarGzPath)
	if err != nil {
		return err
	}
	defer outFile.Close()

	gzWriter := gzip.NewWriter(outFile)
	defer gzWriter.Close()

	tarWriter := tar.NewWriter(gzWriter)
	defer tarWriter.Close()

	for _, file := range files {
		f, err := os.Open(file)
		if err != nil {
			return err
		}

		fi, err := f.Stat()
		if err != nil {
			_ = f.Close()
			return err
		}

		header, err := tar.FileInfoHeader(fi, fi.Name())
		if err != nil {
			_ = f.Close()
			return err
		}
		header.Name = filepath.Base(file)

		if err := tarWriter.WriteHeader(header); err != nil {
			_ = f.Close()
			return err
		}

		if _, err := io.Copy(tarWriter, f); err != nil {
			_ = f.Close()
			return err
		}
		_ = f.Close()
	}
	return nil
}

func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "'\\''") + "'"
}
