package main

import (
	"bytes"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"
)

func TestIsSafeFileName(t *testing.T) {
	valid := []string{"report.txt", "报告 1.pdf", ".hidden", "a+b.zip"}
	for _, name := range valid {
		if !isSafeFileName(name) {
			t.Errorf("expected %q to be a safe file name", name)
		}
	}
	invalid := []string{"", ".", "..", "../escape.txt", "dir/file.txt", `dir\file.txt`, "a\x00b"}
	for _, name := range invalid {
		if isSafeFileName(name) {
			t.Errorf("expected %q to be rejected", name)
		}
	}
}

func TestUniqueDownloadPath(t *testing.T) {
	directory := t.TempDir()
	writeFile(t, filepath.Join(directory, "report.pdf"))
	writeFile(t, filepath.Join(directory, "report (1).pdf"))
	writeFile(t, filepath.Join(directory, ".bashrc"))

	if got, want := uniqueDownloadPath(directory, "report.pdf"), filepath.Join(directory, "report (2).pdf"); got != want {
		t.Fatalf("uniqueDownloadPath(report.pdf) = %q, want %q", got, want)
	}
	if got, want := uniqueDownloadPath(directory, ".bashrc"), filepath.Join(directory, ".bashrc (1)"); got != want {
		t.Fatalf("uniqueDownloadPath(.bashrc) = %q, want %q", got, want)
	}
	if got, want := uniqueDownloadPath(directory, "fresh.txt"), filepath.Join(directory, "fresh.txt"); got != want {
		t.Fatalf("uniqueDownloadPath(fresh.txt) = %q, want %q", got, want)
	}
}

func TestConfiguredDownloadsDirectory(t *testing.T) {
	home := t.TempDir()
	configHome := filepath.Join(home, "config")
	if err := os.MkdirAll(configHome, 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("XDG_CONFIG_HOME", configHome)

	cases := []struct {
		name  string
		value string
		want  string
	}{
		{"home relative", `"$HOME/dl"`, filepath.Join(home, "dl")},
		{"absolute", `"/tmp/deepseek downloads"`, "/tmp/deepseek downloads"},
		{"relative", `"dl"`, filepath.Join(home, "dl")},
		{"disabled", `"$HOME"`, ""},
		{"empty", `""`, ""},
		{"missing", "", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(configHome, "user-dirs.dirs")
			if tc.value == "" {
				_ = os.Remove(path)
			} else if err := os.WriteFile(path, []byte("XDG_DOWNLOAD_DIR="+tc.value+"\n"), 0o644); err != nil {
				t.Fatal(err)
			}
			if got := configuredDownloadsDirectory(home); got != tc.want {
				t.Fatalf("configuredDownloadsDirectory() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestSaveDownloadWritesUniqueFile(t *testing.T) {
	home := t.TempDir()
	configHome := filepath.Join(home, "config")
	if err := os.MkdirAll(configHome, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(configHome, "user-dirs.dirs"), []byte(`XDG_DOWNLOAD_DIR="$HOME/dl"`), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", home)
	t.Setenv("XDG_CONFIG_HOME", configHome)

	handler := &shellHandler{}
	for range 2 {
		request := httptest.NewRequest("POST", "/api/download", bytes.NewReader([]byte("payload")))
		request.Header.Set("x-file-name", url.PathEscape("报告 1.txt"))
		recorder := httptest.NewRecorder()
		handler.saveDownload(recorder, request)
		if recorder.Code != 200 {
			t.Fatalf("saveDownload status = %d, body = %q", recorder.Code, recorder.Body.String())
		}
	}

	for _, name := range []string{"报告 1.txt", "报告 1 (1).txt"} {
		contents, err := os.ReadFile(filepath.Join(home, "dl", name))
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		if string(contents) != "payload" {
			t.Fatalf("%s contents = %q", name, contents)
		}
	}

	bad := httptest.NewRequest("POST", "/api/download", bytes.NewReader(nil))
	bad.Header.Set("x-file-name", url.PathEscape("../escape.txt"))
	badRecorder := httptest.NewRecorder()
	handler.saveDownload(badRecorder, bad)
	if badRecorder.Code != 400 {
		t.Fatalf("unsafe name status = %d, want 400", badRecorder.Code)
	}

	get := httptest.NewRequest("GET", "/api/download", nil)
	getRecorder := httptest.NewRecorder()
	handler.saveDownload(getRecorder, get)
	if getRecorder.Code != 405 {
		t.Fatalf("GET status = %d, want 405", getRecorder.Code)
	}
}

func TestParseExternalURL(t *testing.T) {
	valid := []string{"https://example.com/a?b=c", "http://localhost:8080/x"}
	for _, raw := range valid {
		if _, err := parseExternalURL(raw); err != nil {
			t.Errorf("parseExternalURL(%q) error = %v", raw, err)
		}
	}
	invalid := []string{
		"mailto:user@example.com",
		"file:///etc/passwd",
		"javascript:alert(1)",
		"https://",
		"not a url",
	}
	for _, raw := range invalid {
		if _, err := parseExternalURL(raw); err == nil {
			t.Errorf("parseExternalURL(%q) accepted an invalid URL", raw)
		}
	}
}

func writeFile(t *testing.T, path string) {
	t.Helper()
	if err := os.WriteFile(path, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
}
