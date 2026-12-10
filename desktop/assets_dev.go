//go:build !production

package main

import (
	"io/fs"
	"os"
)

// Dev builds read the prepared web directory directly; with
// FRONTEND_DEVSERVER_URL set the asset server proxies to rspack instead.
var webAssets fs.FS = os.DirFS("web")
