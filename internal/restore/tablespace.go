package restore

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"xtrabackup-web/internal/config"
)

func copyTableFiles(cfg *config.AppConfig, sourceTableDir, targetMySQLDBDir, tbl string) error {
	if cfg.DockerRunner {
		// Use lightweight alpine container to copy into docker volume with root and chown 999:999
		copyScript := `cp "/src/$1.ibd" "/target/" && (cp -f "/src/$1.cfg" "/target/" 2>/dev/null || true) && chown 999:999 "/target/$1.ibd" "/target/$1.cfg" 2>/dev/null || true`
		cmd := exec.Command("docker", "run", "--rm",
			"-v", fmt.Sprintf("%s:/src:ro", sourceTableDir),
			"-v", fmt.Sprintf("%s:/target", targetMySQLDBDir),
			"alpine", "sh", "-c", copyScript, "sh", tbl,
		)
		var errBuf strings.Builder
		cmd.Stderr = &errBuf
		if err := cmd.Run(); err != nil {
			return fmt.Errorf("%w: %s", err, errBuf.String())
		}
		return nil
	}

	srcIBD := filepath.Join(sourceTableDir, tbl+".ibd")
	srcCFG := filepath.Join(sourceTableDir, tbl+".cfg")
	dstIBD := filepath.Join(targetMySQLDBDir, tbl+".ibd")
	dstCFG := filepath.Join(targetMySQLDBDir, tbl+".cfg")

	if err := copyFile(srcIBD, dstIBD); err != nil {
		return err
	}
	if _, err := os.Stat(srcCFG); err == nil {
		_ = copyFile(srcCFG, dstCFG)
	}
	_ = os.Chmod(dstIBD, 0666)
	_ = os.Chmod(dstCFG, 0666)
	return nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	_, err = io.Copy(out, in)
	return err
}
