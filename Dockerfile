# ---- Stage 1: build the binary ----
FROM golang:1.27-alpine AS builder
WORKDIR /src
COPY go.mod ./
COPY *.go ./
COPY *.html ./
COPY assets ./assets
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /groupie-tracker .

# ---- Stage 2: small runtime image ----
FROM alpine:3.20

LABEL org.opencontainers.image.title="groupie-tracker" \
      org.opencontainers.image.description="Browse bands and their tours from the Groupie Tracker APIs" \
      org.opencontainers.image.authors="Sri, Abd, Iboro" \
      org.opencontainers.image.version="1.0" \
      org.opencontainers.image.source="https://github.com/iboromw/groupie"

RUN adduser -D appuser
WORKDIR /app
COPY --from=builder /groupie-tracker .
COPY --from=builder /src/*.html ./
COPY --from=builder /src/assets ./assets
USER appuser

EXPOSE 8080
CMD ["./groupie-tracker"]