package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"xtrabackup-web/internal/config"
	"xtrabackup-web/internal/server"
)

func main() {
	cfg := config.LoadConfig()
	srv := server.NewServer(cfg)

	httpServer := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      srv.Routes(),
		ReadTimeout:  30 * time.Minute, // Long timeout for large backup streaming
		WriteTimeout: 30 * time.Minute,
		IdleTimeout:  2 * time.Minute,
	}

	// Graceful shutdown channel
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)

	go func() {
		fmt.Println("================================================================")
		fmt.Println("   _  _ _            __          __  _     ")
		fmt.Println("  | \\| | |_ _ _ __ _ \\ \\        / / | |__  ")
		fmt.Println("  | .` |  _| '_/ _` | \\ \\  /\\  / /  | '_ \\ ")
		fmt.Println("  |_|\\_|\\__|_| \\__,_|  \\_/  \\_/   |_.__/ ")
		fmt.Println("  Automated Percona XtraBackup & Restore Orchestrator")
		fmt.Println("================================================================")
		fmt.Printf(" [✓] Web UI available at: http://localhost:%s\n", cfg.Port)
		fmt.Printf(" [✓] Backup Directory:     %s\n", cfg.BackupDir)
		fmt.Printf(" [✓] Temporary Directory:  %s\n", cfg.TempDir)
		fmt.Printf(" [✓] Docker Runner Mode:   %v (Image: %s)\n", cfg.DockerRunner, cfg.DockerImage)
		if srv.UsingDefaultAuth() {
			fmt.Println(" [!] WARNING: Default credentials active (admin / xtraweb123). Set AUTH_USER and AUTH_PASS in production.")
		}
		fmt.Println("================================================================")

		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("Server error: %v", err)
		}
	}()

	<-stop
	log.Println("Shutting down XtraWeb server gracefully...")

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := httpServer.Shutdown(ctx); err != nil {
		log.Fatalf("Server forced to shutdown: %v", err)
	}

	log.Println("Server exited properly.")
}
