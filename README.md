# Groupie Tracker

A small Go web application for browsing artists, their members, release details, and concert locations. It loads data from the [Groupie Tracker API](https://groupietrackers.01edu.ai), combines each artist with their concert data, and presents it in a searchable website.

Built by Sri, Abd, and Iboro.

## Features

- Browse all available artists on the home page.
- Search by artist name, member, concert location or date, formation year, or first-album date.
- View an artist's members, creation date, first album, and concert schedule.
- Receive search suggestions from a JSON endpoint.
- Return clear error responses for invalid artist IDs, missing pages, unsupported HTTP methods, and unavailable API data.
- Cache API data in memory after the first successful request.

## Requirements

- Go 1.27 or later

## Run locally

```bash
go run .
```

Open [http://localhost:8080](http://localhost:8080).

The server reads the `PORT` environment variable when it is set; otherwise, it uses port `8080`.

```bash
PORT=3000 go run .
```

## Run with Docker

Use the included helper script:

```bash
./docker.sh build  # Build the image.
./docker.sh run    # Run an already-built image.
# Or build and run in one step:
./docker.sh start
```

Then open [http://localhost:8080](http://localhost:8080).

## Routes

| Route | Description |
| --- | --- |
| `GET /` | Home page with all artists. Use `?q=<term>` to filter results. |
| `GET /artist?id=<id>` | Artist detail page using a query parameter. |
| `GET /artist/<id>` | Artist detail page using a path parameter. |
| `GET /api/search?q=<term>` | Up to eight matching artists as JSON. |
| `GET /assets/...` | Static CSS and JavaScript files. |

Only `GET` and `HEAD` requests are supported.

## How the data is loaded

On the first request, the application fetches artist records from `/api/artists` and concert locations/dates from `/api/relation`. It joins those responses by artist ID, converts location slugs into readable names, sorts concert locations, and stores the completed artist list in memory. If loading fails, no failed result is cached, so the following request tries the API again.

## Project structure

```
.
├── assets/
│   ├── gt.js          # Browser-side search and page behaviour
│   └── styles.css     # Site styles
├── Dockerfile         # Multi-stage container build
├── README.md          # Project documentation
├── artist.html        # Artist detail template
├── data.go            # API loading, data transformation, and search logic
├── data_test.go       # Unit tests for data formatting and search
├── docker.sh          # Docker build and run helper
├── error.html         # Error-page template
├── go.mod             # Go module name and required Go version
├── index.html         # Artist listing template
└── main.go            # HTTP server, routes, templates, and response handling
```

## Verify

```bash
go test ./...
```
