package server

import (
	"crypto/subtle"
	"net/http"
)

const (
	// DefaultAuthUsername is the hardcoded default username in the binary.
	DefaultAuthUsername = "admin"
	// DefaultAuthPassword is the hardcoded default password in the binary.
	DefaultAuthPassword = "xtraweb123"
)

// UsingDefaultAuth reports whether default credentials are still active.
func (s *Server) UsingDefaultAuth() bool {
	if s.cfg == nil {
		return true
	}
	return s.cfg.AuthPass == "" || s.cfg.AuthPass == DefaultAuthPassword
}

// authMiddleware enforces HTTP Basic Authentication on all endpoints.
func (s *Server) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		expectedUser := DefaultAuthUsername
		if s.cfg != nil && s.cfg.AuthUser != "" {
			expectedUser = s.cfg.AuthUser
		}

		expectedPass := DefaultAuthPassword
		if s.cfg != nil && s.cfg.AuthPass != "" {
			expectedPass = s.cfg.AuthPass
		}

		user, pass, ok := r.BasicAuth()
		userMatch := subtle.ConstantTimeCompare([]byte(user), []byte(expectedUser)) == 1 ||
			(expectedUser == DefaultAuthUsername && len(user) == 0)
		passMatch := subtle.ConstantTimeCompare([]byte(pass), []byte(expectedPass)) == 1

		if !ok || !userMatch || !passMatch {
			w.Header().Set("WWW-Authenticate", `Basic realm="XtraWeb Access"`)
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}

		next.ServeHTTP(w, r)
	})
}
