package main

import "testing"

func TestPlace(t *testing.T) {
	got := place("north_carolina-usa")
	want := "North Carolina, USA"
	if got != want {
		t.Fatalf("place() = %q, want %q", got, want)
	}
}

func TestSearchMatchesArtistMemberAndYear(t *testing.T) {
	artists := []Artist{
		{ID: 1, Name: "Queen", Members: []string{"Freddie Mercury"}, CreationDate: 1970},
		{ID: 2, Name: "ABBA", CreationDate: 1972},
	}

	tests := []struct {
		query string
		id    int
	}{
		{query: "queen", id: 1},
		{query: "freddie", id: 1},
		{query: "1972", id: 2},
	}

	for _, tt := range tests {
		hits := search(artists, tt.query, "all")
		if len(hits) != 1 || hits[0].ID != tt.id {
			t.Errorf("search(%q) = %#v, want artist ID %d", tt.query, hits, tt.id)
		}
	}
}
