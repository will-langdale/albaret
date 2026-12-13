package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
)

//go:embed dist
var assets embed.FS

func main() {
	root, _ := fs.Sub(assets, "dist")
	log.Fatal(http.ListenAndServe("127.0.0.1:8080", http.FileServerFS(root)))
}
