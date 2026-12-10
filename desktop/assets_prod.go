//go:build production

package main

import "embed"

//go:embed all:web
var webAssets embed.FS
