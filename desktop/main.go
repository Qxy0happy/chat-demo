package main

import (
	_ "embed"
	"log"
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed icons/512x512.png
var appIcon []byte

func main() {
	shell := &shellHandler{assets: application.AssetFileServerFS(webAssets)}
	var app *application.App
	app = application.New(application.Options{
		Name:        "DeepSeek Chat Demo",
		Description: "Desktop chat client for the DeepSeek API",
		Icon:        appIcon,
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: "com.deepseek.chatdemo",
			OnSecondInstanceLaunch: func(application.SecondInstanceData) {
				if window := app.Window.Current(); window != nil {
					window.UnMinimise()
					window.Show()
					window.Focus()
				}
			},
		},
		Assets: application.AssetOptions{Handler: shell},
		Server: application.ServerOptions{
			Host: "localhost",
			Port: 8091,
		},
		Linux: application.LinuxOptions{
			ProgramName:   "deepseek-chat-demo",
			ApplicationID: "com.deepseek.chatdemo",
		},
	})
	shell.app = app

	// Dev mode proxies the page through the asset server to the rspack dev
	// server, so the location stays on the fixed wails:// origin. The query
	// marker lets the frontend enable its shell bridge there as well.
	windowURL := "/"
	if os.Getenv("FRONTEND_DEVSERVER_URL") != "" {
		windowURL = "/?desktop=1"
	}

	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "DeepSeek Chat Demo",
		Width:     1200,
		Height:    800,
		MinWidth:  720,
		MinHeight: 480,
		URL:       windowURL,
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
