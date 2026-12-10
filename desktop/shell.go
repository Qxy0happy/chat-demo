package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	maxExternalURLLength = 8 << 10
	maxPreviewURLLength  = 16 << 20
	maxDownloadSize      = 512 << 20
)

// shellHandler serves the embedded frontend and the three narrow endpoints the
// web page uses for desktop integration. Everything else is plain static
// content; there is no general-purpose IPC surface.
type shellHandler struct {
	assets http.Handler
	app    *application.App
}

func (h *shellHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/external":
		h.openExternal(w, r)
	case "/api/download":
		h.saveDownload(w, r)
	case "/api/preview":
		h.openPreview(w, r)
	default:
		h.assets.ServeHTTP(w, r)
	}
}

// openExternal hands an HTTP(S) URL to the system browser. The page must never
// navigate the chat window itself, and non-Web protocols are rejected.
func (h *shellHandler) openExternal(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	raw, err := readBody(w, r, maxExternalURLLength)
	if err != nil {
		writeBodyError(w, err)
		return
	}
	target, err := parseExternalURL(raw)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if h.app == nil {
		http.Error(w, "shell is not ready", http.StatusServiceUnavailable)
		return
	}
	if err := h.app.Browser.OpenURL(target.String()); err != nil {
		log.Printf("failed to open %s: %v", target, err)
		http.Error(w, "cannot open the system browser", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func parseExternalURL(raw string) (*url.URL, error) {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Host == "" {
		return nil, fmt.Errorf("invalid URL")
	}
	if scheme := strings.ToLower(parsed.Scheme); scheme != "http" && scheme != "https" {
		return nil, fmt.Errorf("only http(s) URLs are allowed")
	}
	return parsed, nil
}

// openPreview opens a blob: or data: attachment in a separate native window.
// WebKitGTK does not create a window for target=_blank on its own, and Wails
// v3.1 has no public new-window hook, so the page asks the shell explicitly.
func (h *shellHandler) openPreview(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	raw, err := readBody(w, r, maxPreviewURLLength)
	if err != nil {
		writeBodyError(w, err)
		return
	}
	target := strings.TrimSpace(raw)
	parsed, err := url.Parse(target)
	if err != nil || parsed.Host != "" {
		http.Error(w, "invalid preview URL", http.StatusBadRequest)
		return
	}
	if parsed.Scheme != "blob" && parsed.Scheme != "data" {
		http.Error(w, "only blob: and data: previews are allowed", http.StatusBadRequest)
		return
	}
	if h.app == nil {
		http.Error(w, "shell is not ready", http.StatusServiceUnavailable)
		return
	}

	// The custom-scheme handler runs on the GTK main thread; creating the
	// window here directly avoids a nested main-thread dispatch.
	window := h.app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:  "Preview",
		Width:  900,
		Height: 700,
		URL:    target,
	})
	window.Show()
	w.WriteHeader(http.StatusAccepted)
}

func readBody(w http.ResponseWriter, r *http.Request, limit int64) (string, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	return string(body), err
}

func writeBodyError(w http.ResponseWriter, err error) {
	if err == nil {
		return
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		http.Error(w, "payload too large", http.StatusRequestEntityTooLarge)
		return
	}
	http.Error(w, "cannot read request body", http.StatusBadRequest)
}
