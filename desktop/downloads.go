package main

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

// saveDownload receives raw bytes from the page. WebKitGTK never emits a
// download event for blob: URLs, so attachments and history exports use this
// endpoint instead; the file name travels percent-encoded in x-file-name.
func (h *shellHandler) saveDownload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	rawName := r.Header.Get("x-file-name")
	name, err := url.PathUnescape(rawName)
	if err != nil || !isSafeFileName(name) {
		http.Error(w, "missing or invalid download file name", http.StatusBadRequest)
		return
	}

	directory, err := downloadsDirectory()
	if err != nil {
		log.Printf("failed to prepare the download directory: %v", err)
		http.Error(w, "cannot prepare the download directory", http.StatusInternalServerError)
		return
	}
	path := uniqueDownloadPath(directory, name)

	temp, err := os.CreateTemp(directory, ".deepseek-download-*")
	if err != nil {
		log.Printf("failed to create a temporary download file: %v", err)
		http.Error(w, "cannot create the download file", http.StatusInternalServerError)
		return
	}
	tempName := temp.Name()
	cleanup := func() {
		_ = os.Remove(tempName)
	}

	_, copyErr := io.Copy(temp, http.MaxBytesReader(w, r.Body, maxDownloadSize))
	closeErr := temp.Close()
	if copyErr != nil || closeErr != nil {
		cleanup()
		if copyErr != nil {
			writeBodyError(w, copyErr)
			return
		}
		log.Printf("failed to finish %s: %v", tempName, closeErr)
		http.Error(w, "cannot write the download file", http.StatusInternalServerError)
		return
	}
	if err := os.Chmod(tempName, 0o644); err != nil {
		cleanup()
		log.Printf("failed to set permissions on %s: %v", tempName, err)
		http.Error(w, "cannot write the download file", http.StatusInternalServerError)
		return
	}
	if err := os.Rename(tempName, path); err != nil {
		cleanup()
		log.Printf("failed to move the download to %s: %v", path, err)
		http.Error(w, "cannot save the download file", http.StatusInternalServerError)
		return
	}

	log.Printf("saved download to %s", path)
	fmt.Fprintln(w, path)
}

func isSafeFileName(name string) bool {
	return name != "" && name != "." && name != ".." &&
		!strings.ContainsAny(name, "/\\\x00")
}

func uniqueDownloadPath(directory, name string) string {
	if !pathExists(filepath.Join(directory, name)) {
		return filepath.Join(directory, name)
	}
	base, extension := name, ""
	if index := strings.LastIndex(name, "."); index > 0 {
		base, extension = name[:index], name[index:]
	}
	for counter := 1; ; counter++ {
		candidate := filepath.Join(directory, fmt.Sprintf("%s (%d)%s", base, counter, extension))
		if !pathExists(candidate) {
			return candidate
		}
	}
}

func pathExists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil || !errors.Is(err, fs.ErrNotExist)
}

// downloadsDirectory mirrors the previous Tauri implementation: prefer
// XDG_DOWNLOAD_DIR from user-dirs.dirs, fall back to $HOME/Downloads, and
// create the directory on demand.
func downloadsDirectory() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	directory := configuredDownloadsDirectory(home)
	if directory == "" {
		directory = filepath.Join(home, "Downloads")
	}
	if err := os.MkdirAll(directory, 0o755); err != nil {
		return "", err
	}
	return directory, nil
}

func configuredDownloadsDirectory(home string) string {
	configHome := os.Getenv("XDG_CONFIG_HOME")
	if configHome == "" {
		configHome = filepath.Join(home, ".config")
	}
	contents, err := os.ReadFile(filepath.Join(configHome, "user-dirs.dirs"))
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(contents), "\n") {
		key, value, found := strings.Cut(line, "=")
		if !found || strings.TrimSpace(key) != "XDG_DOWNLOAD_DIR" {
			continue
		}
		value = strings.Trim(strings.TrimSpace(value), "\"'")
		if value == "" {
			return ""
		}
		if value == "$HOME" || value == "$HOME/" {
			return ""
		}
		if strings.HasPrefix(value, "$HOME/") {
			value = filepath.Join(home, strings.TrimPrefix(value, "$HOME/"))
		} else if !filepath.IsAbs(value) {
			value = filepath.Join(home, value)
		}
		if filepath.Clean(value) == filepath.Clean(home) {
			return ""
		}
		return value
	}
	return ""
}
