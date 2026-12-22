package database

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
	"xtrabackup-web/internal/model"
	"xtrabackup-web/internal/remotessh"
)

// DSN formats a connection string for Go's database/sql driver
func DSN(conn model.Connection, dbName string) string {
	netProto := "tcp"
	addr := fmt.Sprintf("%s:%d", conn.Host, conn.Port)

	if conn.UseSSH {
		protoName := fmt.Sprintf("ssh_%s", conn.ID)
		if conn.ID == "" {
			protoName = fmt.Sprintf("ssh_temp_%d", time.Now().UnixNano())
		}
		mysql.RegisterDialContext(protoName, func(ctx context.Context, remoteAddr string) (net.Conn, error) {
			return remotessh.DialContext(ctx, conn, remoteAddr)
		})
		netProto = protoName
	}

	if dbName != "" {
		return fmt.Sprintf("%s:%s@%s(%s)/%s?timeout=10s&multiStatements=true",
			conn.User, conn.Password, netProto, addr, dbName)
	}
	return fmt.Sprintf("%s:%s@%s(%s)/?timeout=10s&multiStatements=true",
		conn.User, conn.Password, netProto, addr)
}

// OpenDB opens a connection to MySQL
func OpenDB(conn model.Connection, dbName string) (*sql.DB, error) {
	db, err := sql.Open("mysql", DSN(conn, dbName))
	if err != nil {
		return nil, err
	}
	db.SetConnMaxLifetime(time.Minute * 3)
	db.SetMaxOpenConns(5)
	db.SetMaxIdleConns(2)
	return db, nil
}

// TestConnection verifies that credentials and network are working
func TestConnection(conn model.Connection) error {
	if conn.UseSSH {
		if err := remotessh.TestSSH(conn); err != nil {
			return fmt.Errorf("SSH connection failed: %w", err)
		}
	}
	db, err := OpenDB(conn, "")
	if err != nil {
		return err
	}
	defer db.Close()
	return db.Ping()
}

// GetDataDir queries MySQL for its configured data directory path.
// For local Dockerized MySQL instances where the container path is not present
// on the host, it resolves the mounted host volume path automatically.
func GetDataDir(conn model.Connection) (string, error) {
	db, err := OpenDB(conn, "")
	if err != nil {
		return "", err
	}
	defer db.Close()

	var datadir string
	if err := db.QueryRow("SELECT @@datadir;").Scan(&datadir); err != nil {
		return "", err
	}
	datadir = strings.TrimRight(datadir, "/")

	if !conn.UseSSH && isLocalHost(conn.Host) && !hasInnoDBFiles(datadir) {
		var hostname string
		_ = db.QueryRow("SELECT @@hostname;").Scan(&hostname)
		if hostDir := resolveLocalDockerDataDir(datadir, hostname, conn.Port); hostDir != "" {
			return hostDir, nil
		}
	}

	return datadir, nil
}

func isLocalHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	return h == "127.0.0.1" || h == "localhost" || h == "::1" || h == "0.0.0.0"
}

func hasInnoDBFiles(dir string) bool {
	if dir == "" {
		return false
	}
	_, err := os.Stat(filepath.Join(dir, "ibdata1"))
	return err == nil
}

func resolveLocalDockerDataDir(containerDir, mysqlHostname string, port int) string {
	if _, err := exec.LookPath("docker"); err != nil {
		return ""
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	psOut, err := exec.CommandContext(ctx, "docker", "ps", "-q").Output()
	if err != nil {
		return ""
	}
	ids := strings.Fields(string(psOut))
	if len(ids) == 0 {
		return ""
	}

	inspectArgs := append([]string{"inspect"}, ids...)
	raw, err := exec.CommandContext(ctx, "docker", inspectArgs...).Output()
	if err != nil {
		return ""
	}

	var containers []struct {
		ID     string `json:"Id"`
		Config struct {
			Hostname string `json:"Hostname"`
		} `json:"Config"`
		NetworkSettings struct {
			Ports map[string][]struct {
				HostPort string `json:"HostPort"`
			} `json:"Ports"`
		} `json:"NetworkSettings"`
		Mounts []struct {
			Source      string `json:"Source"`
			Destination string `json:"Destination"`
		} `json:"Mounts"`
	}
	if err := json.Unmarshal(raw, &containers); err != nil {
		return ""
	}

	targetPort := strconv.Itoa(port)
	if port == 0 {
		targetPort = "3306"
	}

	for _, c := range containers {
		matched := mysqlHostname != "" && (c.Config.Hostname == mysqlHostname || strings.HasPrefix(c.ID, mysqlHostname))
		if !matched {
			for _, bindings := range c.NetworkSettings.Ports {
				for _, b := range bindings {
					if b.HostPort == targetPort {
						matched = true
						break
					}
				}
				if matched {
					break
				}
			}
		}
		if !matched {
			continue
		}
		for _, m := range c.Mounts {
			if strings.TrimRight(m.Destination, "/") == containerDir && m.Source != "" {
				return strings.TrimRight(m.Source, "/")
			}
		}
	}
	return ""
}

// ListDatabases returns all non-system databases
func ListDatabases(conn model.Connection) ([]string, error) {
	db, err := OpenDB(conn, "")
	if err != nil {
		return nil, err
	}
	defer db.Close()

	rows, err := db.Query("SHOW DATABASES;")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var databases []string
	ignored := map[string]bool{
		"information_schema": true,
		"mysql":              true,
		"performance_schema": true,
		"sys":                true,
	}

	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		if !ignored[name] {
			databases = append(databases, name)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return databases, nil
}

// ListTables returns all base tables for a given database
func ListTables(conn model.Connection, dbName string) ([]string, error) {
	db, err := OpenDB(conn, dbName)
	if err != nil {
		return nil, err
	}
	defer db.Close()

	rows, err := db.Query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE';")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tables []string
	for rows.Next() {
		var tableName, tableType string
		if err := rows.Scan(&tableName, &tableType); err != nil {
			return nil, err
		}
		tables = append(tables, tableName)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return tables, nil
}

// TargetDBStatus describes whether a target database exists and has data.
type TargetDBStatus struct {
	Database      string `json:"database"`
	Exists        bool   `json:"exists"`
	TableCount    int    `json:"table_count"`
	EstimatedRows int64  `json:"estimated_rows"`
}

// InspectTargetDatabase checks whether dbName exists and how many tables/rows it holds.
func InspectTargetDatabase(conn model.Connection, dbName string) (TargetDBStatus, error) {
	status := TargetDBStatus{Database: dbName}
	db, err := OpenDB(conn, "")
	if err != nil {
		return status, err
	}
	defer db.Close()

	var schemaCount int
	if err := db.QueryRow(
		"SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name = ?;",
		dbName,
	).Scan(&schemaCount); err != nil {
		return status, err
	}
	if schemaCount == 0 {
		return status, nil
	}

	status.Exists = true
	if err := db.QueryRow(
		"SELECT COUNT(*), COALESCE(SUM(table_rows), 0) FROM information_schema.tables WHERE table_schema = ?;",
		dbName,
	).Scan(&status.TableCount, &status.EstimatedRows); err != nil {
		return status, err
	}
	return status, nil
}
