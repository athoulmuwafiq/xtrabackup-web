package remotessh

import (
	"context"
	"fmt"
	"io"
	"net"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
	"xtrabackup-web/internal/model"
)

// NewSSHClient creates an authenticated *ssh.Client
func NewSSHClient(conn model.Connection) (*ssh.Client, error) {
	if conn.SSHPort == 0 {
		conn.SSHPort = 22
	}
	if conn.SSHUser == "" {
		conn.SSHUser = "root"
	}

	var authMethods []ssh.AuthMethod
	if conn.SSHPassword != "" {
		authMethods = append(authMethods, ssh.Password(conn.SSHPassword))
	}
	if strings.TrimSpace(conn.SSHPrivateKey) != "" {
		signer, err := ssh.ParsePrivateKey([]byte(conn.SSHPrivateKey))
		if err != nil {
			return nil, fmt.Errorf("invalid SSH private key: %w", err)
		}
		authMethods = append(authMethods, ssh.PublicKeys(signer))
	}

	if len(authMethods) == 0 {
		return nil, fmt.Errorf("no SSH authentication method provided (password or private key required)")
	}

	sshConfig := &ssh.ClientConfig{
		User:            conn.SSHUser,
		Auth:            authMethods,
		HostKeyCallback: ssh.InsecureIgnoreHostKey(),
		Timeout:         10 * time.Second,
	}

	target := fmt.Sprintf("%s:%d", conn.SSHHost, conn.SSHPort)
	return ssh.Dial("tcp", target, sshConfig)
}

// TestSSH tests connectivity to the remote SSH server
func TestSSH(conn model.Connection) error {
	client, err := NewSSHClient(conn)
	if err != nil {
		return err
	}
	defer client.Close()

	session, err := client.NewSession()
	if err != nil {
		return err
	}
	defer session.Close()

	return session.Run("echo ok")
}

// DialContext creates a net.Conn tunneled through SSH (for MySQL custom dialer)
func DialContext(ctx context.Context, conn model.Connection, remoteAddr string) (net.Conn, error) {
	client, err := NewSSHClient(conn)
	if err != nil {
		return nil, err
	}

	done := make(chan struct{})
	var netConn net.Conn
	var dialErr error

	go func() {
		netConn, dialErr = client.Dial("tcp", remoteAddr)
		close(done)
	}()

	select {
	case <-ctx.Done():
		_ = client.Close()
		return nil, ctx.Err()
	case <-done:
		if dialErr != nil {
			_ = client.Close()
			return nil, dialErr
		}
		return &sshConnWrapper{Conn: netConn, client: client}, nil
	}
}

type sshConnWrapper struct {
	net.Conn
	client *ssh.Client
}

func (w *sshConnWrapper) Close() error {
	err := w.Conn.Close()
	_ = w.client.Close()
	return err
}

// RemoteStreamResult holds pipes for an asynchronous remote command
type RemoteStreamResult struct {
	Client  *ssh.Client
	Session *ssh.Session
	Stdout  io.Reader
	Stderr  io.Reader
}

// Close closes the session and client
func (r *RemoteStreamResult) Close() {
	if r.Session != nil {
		_ = r.Session.Close()
	}
	if r.Client != nil {
		_ = r.Client.Close()
	}
}

// StartRemoteStream runs a command on the remote server and returns stdout/stderr readers
func StartRemoteStream(conn model.Connection, command string) (*RemoteStreamResult, error) {
	client, err := NewSSHClient(conn)
	if err != nil {
		return nil, err
	}

	session, err := client.NewSession()
	if err != nil {
		_ = client.Close()
		return nil, err
	}

	stdout, err := session.StdoutPipe()
	if err != nil {
		_ = session.Close()
		_ = client.Close()
		return nil, err
	}

	stderr, err := session.StderrPipe()
	if err != nil {
		_ = session.Close()
		_ = client.Close()
		return nil, err
	}

	if err := session.Start(command); err != nil {
		_ = session.Close()
		_ = client.Close()
		return nil, err
	}

	return &RemoteStreamResult{
		Client:  client,
		Session: session,
		Stdout:  stdout,
		Stderr:  stderr,
	}, nil
}
