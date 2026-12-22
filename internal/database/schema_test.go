package database

import "testing"

func TestEscapeIdentifier(t *testing.T) {
	tests := []struct {
		input    string
		expected string
	}{
		{"users", "users"},
		{"order details", "order details"},
		{"test`table", "test``table"},
		{"a`b`c", "a``b``c"},
	}

	for _, tt := range tests {
		got := EscapeIdentifier(tt.input)
		if got != tt.expected {
			t.Errorf("EscapeIdentifier(%q) = %q; want %q", tt.input, got, tt.expected)
		}
	}
}
