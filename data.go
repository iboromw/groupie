package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

type Artist struct {
	// JSON tags map Go's field names to the camel-case names used by the API.
	ID           int      `json:"id"`
	Image        string   `json:"image"`
	Name         string   `json:"name"`
	Members      []string `json:"members"`
	CreationDate int      `json:"creationDate"`
	FirstAlbum   string   `json:"firstAlbum"`
	// Concerts is populated from the separate relation endpoint, not directly
	// from the artist response.
	Concerts []Concert `json:"-"`
}

// Concert lists the dates an artist plays in one place.
type Concert struct {
	// Place is a display-ready location generated from the relation API's slug.
	Place string
	Dates []string
}

// Hit is one search result: the artist and why it matched.
type Hit struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Match string `json:"match"`
}

// client has a timeout so an unavailable upstream API cannot hold a request
// open indefinitely.
var client = &http.Client{Timeout: 10 * time.Second}

// getJSON fetches one API resource and decodes its JSON only after confirming
// that the upstream returned a successful response.
func getJSON(url string, v any) error {
	resp, err := client.Get(url)
	if err != nil {
		return err
	}
	// Always close the body so Go can release or reuse the HTTP connection.
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: %s", url, resp.Status)
	}
	return json.NewDecoder(resp.Body).Decode(v)
}

// loadArtists fetches the artists and joins them with their concerts
// from the relation endpoint, which links dates and locations.
func loadArtists(base string) ([]Artist, error) {
	var artists []Artist
	if err := getJSON(base+"/api/artists", &artists); err != nil {
		return nil, err
	}
	// The relation response contains more structure than we need, so decode
	// only its index of artist IDs and date/location mappings.
	var rel struct {
		Index []struct {
			ID             int                 `json:"id"`
			DatesLocations map[string][]string `json:"datesLocations"`
		} `json:"index"`
	}
	if err := getJSON(base+"/api/relation", &rel); err != nil {
		return nil, err
	}

	// Build a lookup first: relation records are keyed by artist ID, while the
	// artist list is stored as a slice.
	concerts := map[int][]Concert{}
	for _, r := range rel.Index {
		for slug, dates := range r.DatesLocations {
			// Convert the machine-readable location key before it reaches a page.
			concerts[r.ID] = append(concerts[r.ID], Concert{place(slug), dates})
		}
	}
	for i := range artists {
		a := &artists[i]
		// Normalization keeps matching and template output consistent even if the
		// API contains surrounding whitespace.
		a.Name = strings.TrimSpace(a.Name)
		for j := range a.Members {
			a.Members[j] = strings.TrimSpace(a.Members[j])
		}
		a.Concerts = concerts[a.ID]
		// Map iteration order is unspecified, so sort locations for stable output.
		sort.Slice(a.Concerts, func(x, y int) bool { return a.Concerts[x].Place < a.Concerts[y].Place })
	}
	sort.SliceStable(artists, func(i, j int) bool {
		return len(artists[i].Members) == 1 && len(artists[j].Members) != 1
	})
	return artists, nil
}

// place turns "north_carolina-usa" into "North Carolina, USA".
func place(slug string) string {
	city, country, _ := strings.Cut(strings.ReplaceAll(slug, "_", " "), "-")
	if country == "" {
		return title(city)
	}
	if len(country) <= 3 {
		country = strings.ToUpper(country)
	} else {
		country = title(country)
	}
	return title(city) + ", " + country
}

func title(s string) string {
	// Fields also collapses repeated whitespace before capitalizing each word.
	words := strings.Fields(s)
	for i, w := range words {
		words[i] = strings.ToUpper(w[:1]) + w[1:]
	}
	return strings.Join(words, " ")
}

// matchBy reports whether q (lowercase) is found in the requested scope
// ("all", "name", "member", "location", or "date").
// The text says why it matched, and is empty for a name match.
func (a Artist) matchBy(q, scope string) (string, bool) {
	has := func(s string) bool { return strings.Contains(strings.ToLower(s), q) }
	all := scope == "" || scope == "all"

	if all || scope == "name" {
		if has(a.Name) {
			return "", true
		}
	}
	if all || scope == "member" {
		for _, m := range a.Members {
			if has(m) {
				return "member: " + m, true
			}
		}
	}
	if all || scope == "location" {
		for _, c := range a.Concerts {
			if has(c.Place) {
				return "concert: " + c.Place, true
			}
		}
	}
	if all || scope == "date" {
		for _, c := range a.Concerts {
			for _, d := range c.Dates {
				if has(d) {
					return "tour date: " + strings.TrimPrefix(d, "*"), true
				}
			}
		}
		if year := strconv.Itoa(a.CreationDate); has(year) {
			return "formed: " + year, true
		}
		if has(a.FirstAlbum) {
			return "first album: " + a.FirstAlbum, true
		}
	}
	return "", false
}

func (a Artist) match(q string) (string, bool) {
	return a.matchBy(q, "all")
}

func search(artists []Artist, q, scope string) []Hit {
	hits := []Hit{}
	// Match works case-insensitively and expects a normalized query.
	q = strings.ToLower(strings.TrimSpace(q))
	if q == "" {
		return hits
	}
	scope = strings.ToLower(strings.TrimSpace(scope))
	for _, a := range artists {
		if why, ok := a.match(q); ok {
			// Match holds the non-name field that caused this result to appear.
			hits = append(hits, Hit{a.ID, a.Name, why})
		}
	}
	return hits
}

func filter(artists []Artist, q, scope string) []Artist {
	var out []Artist
	// home already removes surrounding whitespace; lowercasing makes this use
	// the same matching rules as the JSON search endpoint.
	q = strings.ToLower(q)
	scope = strings.ToLower(strings.TrimSpace(scope))
	for _, a := range artists {
		if _, ok := a.matchBy(q, scope); ok {
			out = append(out, a)
		}
	}
	return out
}
