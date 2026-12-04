# Standalone build for the mock-vyos dev/testing helper (see
# backend/cmd/mock-vyos). NOT part of the production vyos-client image
# (deploy/Dockerfile) - this is only used by docker-compose.yml for
# local testing without a real router.
#
# Deliberately no `# syntax=docker/dockerfile:1` pragma - see
# deploy/Dockerfile's own doc comment for why.

FROM golang:1.27-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS build
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/mock-vyos ./cmd/mock-vyos

FROM gcr.io/distroless/static-debian12:nonroot@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab
COPY --from=build /out/mock-vyos /usr/local/bin/mock-vyos
USER nonroot:nonroot
EXPOSE 8443
ENTRYPOINT ["/usr/local/bin/mock-vyos"]
