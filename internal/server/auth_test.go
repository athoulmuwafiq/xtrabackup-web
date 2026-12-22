package server

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"xtrabackup-web/internal/config"
)

func TestAuthMiddleware(t *testing.T) {
	cfg := &config.AppConfig{}
	s := &Server{cfg: cfg}

	handler := s.authMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	}))

	// Case 1: No auth header
	req := httptest.NewRequest("GET", "/", nil)
	rr := httptest.NewRecorder()
	handler.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 Unauthorized, got %d", rr.Code)
	}
	if authHeader := rr.Header().Get("WWW-Authenticate"); authHeader == "" {
		t.Fatalf("expected WWW-Authenticate header")
	}

	// Case 2: Wrong password
	req = httptest.NewRequest("GET", "/", nil)
	req.SetBasicAuth("admin", "wrongpassword")
	rr = httptest.NewRecorder()
	handler.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 Unauthorized, got %d", rr.Code)
	}

	// Case 3: Correct default credentials
	req = httptest.NewRequest("GET", "/", nil)
	req.SetBasicAuth(DefaultAuthUsername, DefaultAuthPassword)
	rr = httptest.NewRecorder()
	handler.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rr.Code)
	}

	// Case 4: Blank username with default password
	req = httptest.NewRequest("GET", "/", nil)
	req.SetBasicAuth("", DefaultAuthPassword)
	rr = httptest.NewRecorder()
	handler.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rr.Code)
	}

	// Case 5: Custom credentials override
	customServer := &Server{
		cfg: &config.AppConfig{
			AuthUser: "customuser",
			AuthPass: "secret999",
		},
	}
	customHandler := customServer.authMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req = httptest.NewRequest("GET", "/", nil)
	req.SetBasicAuth("customuser", "secret999")
	rr = httptest.NewRecorder()
	customHandler.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for custom credentials, got %d", rr.Code)
	}
}
