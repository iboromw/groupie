package main

import (
	"bytes"
	"encoding/json"
	"html/template"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const apiURL = "https://groupietrackers.01edu.ai"

// App holds the templates and the band data, which is loaded from the API on first use.
type App struct {
	base string
	tmpl *template.Template

	mu      sync.Mutex
	artists []Artist
}

func main() {
	tmpl, err := template.ParseGlob("*.html")
	if err != nil {
		log.Fatal(err)
	}
	app := &App{base: apiURL, tmpl: tmpl}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           app.routes(),
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Printf("listening on http://localhost:%s", port)
	log.Fatal(srv.ListenAndServe())
}

func (a *App) routes() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/assets/", http.StripPrefix("/assets/", http.FileServer(http.Dir("assets"))))
	mux.HandleFunc("/artist", a.artist)
	mux.HandleFunc("/artist/", a.artist)
	mux.HandleFunc("/api/search", a.search)
	mux.HandleFunc("/", a.home)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			a.fail(w, http.StatusMethodNotAllowed, "Only GET requests are supported.")
			return
		}
		mux.ServeHTTP(w, r)
	})
}

// data returns the artists. The API data does not change, so it is
// fetched once and kept; a failed fetch is simply retried on the next request.
func (a *App) data() ([]Artist, error) {
	a.mu.Lock()
	list := a.artists
	a.mu.Unlock()
	if list != nil {
		return list, nil
	}

	list, err := loadArtists(a.base)
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	a.artists = list
	a.mu.Unlock()
	return list, nil
}

func (a *App) home(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		a.fail(w, http.StatusNotFound, "That page doesn’t exist.")
		return
	}
	artists, err := a.data()
	if err != nil {
		a.unavailable(w, err)
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	by := strings.TrimSpace(r.URL.Query().Get("by"))
	shown := artists
	if q != "" {
		shown = filter(artists, q, by)
	}
	var artistes, bands []Artist
	for _, item := range shown {
		if len(item.Members) == 1 {
			artistes = append(artistes, item)
		} else {
			bands = append(bands, item)
		}
	}
	a.render(w, http.StatusOK, "index.html", struct {
		Artistes []Artist
		Bands    []Artist
		Total    int
	}{
		Artistes: artistes,
		Bands:    bands,
		Total:    len(shown),
	})
}

func (a *App) artist(w http.ResponseWriter, r *http.Request) {
	idText := r.URL.Query().Get("id")
	if idText == "" {
		idText = strings.TrimPrefix(r.URL.Path, "/artist/")
	}
	id, err := strconv.Atoi(idText)
	if err != nil || id < 1 {
		a.fail(w, http.StatusBadRequest, "That artist ID isn’t valid.")
		return
	}
	artists, err := a.data()
	if err != nil {
		a.unavailable(w, err)
		return
	}
	for _, artist := range artists {
		if artist.ID == id {
			datesLocations := make(map[string][]string, len(artist.Concerts))
			for _, concert := range artist.Concerts {
				datesLocations[concert.Place] = concert.Dates
			}
			a.render(w, http.StatusOK, "artist.html", struct {
				ID             int
				Image          string
				Name           string
				Members        []string
				CreationDate   int
				FirstAlbum     string
				DatesLocations map[string][]string
			}{
				ID:             artist.ID,
				Image:          artist.Image,
				Name:           artist.Name,
				Members:        artist.Members,
				CreationDate:   artist.CreationDate,
				FirstAlbum:     artist.FirstAlbum,
				DatesLocations: datesLocations,
			})
			return
		}
	}
	a.fail(w, http.StatusNotFound, "We couldn’t find that band.")
}

// search is the client-server call behind the search box: the browser
// sends what was typed and gets the matching bands back as JSON.
func (a *App) search(w http.ResponseWriter, r *http.Request) {
	artists, err := a.data()
	if err != nil {
		log.Println(err)
		http.Error(w, "band data is unavailable", http.StatusServiceUnavailable)
		return
	}
	hits := search(artists, r.URL.Query().Get("q"), r.URL.Query().Get("by"))
	if len(hits) > 8 {
		hits = hits[:8]
	}
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(hits); err != nil {
		log.Println(err)
	}
}

// render writes the page to a buffer first, so a template error
// gives a clean 500 instead of a half-written page.
func (a *App) render(w http.ResponseWriter, status int, name string, data any) {
	var buf bytes.Buffer
	if err := a.tmpl.ExecuteTemplate(&buf, name, data); err != nil {
		log.Println(err)
		if name != "error.html" {
			a.fail(w, http.StatusInternalServerError, "Something went wrong while loading this page.")
			return
		}
		http.Error(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	if _, err := w.Write(buf.Bytes()); err != nil {
		log.Println(err)
	}
}

func statusTitle(status int) string {
	switch status {
	case http.StatusBadRequest:
		return "Bad Request"
	case http.StatusNotFound:
		return "Page Not Found"
	case http.StatusMethodNotAllowed:
		return "Method Not Allowed"
	case http.StatusInternalServerError:
		return "Internal Server Error"
	case http.StatusServiceUnavailable:
		return "Service Unavailable"
	default:
		if text := http.StatusText(status); text != "" {
			return text
		}
		return "Error"
	}
}

func (a *App) fail(w http.ResponseWriter, status int, msg string) {
	a.render(w, status, "error.html", struct {
		Status  int
		Title   string
		Message string
	}{
		Status:  status,
		Title:   statusTitle(status),
		Message: msg,
	})
}

func (a *App) unavailable(w http.ResponseWriter, err error) {
	log.Println(err)
	a.fail(w, http.StatusServiceUnavailable, "We couldn’t load band data from the API. Try again in a moment.")
}
