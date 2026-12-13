package main

import "net/http"

func command(w http.ResponseWriter, r *http.Request) { w.WriteHeader(503) }
