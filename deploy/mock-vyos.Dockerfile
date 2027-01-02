# Standalone build for the mock-vyos dev/testing helper (see
# backend/cmd/mock-vyos). NOT part of the production vyos-client image
# (deploy/Dockerfile) - this is only used by docker-compose.yml for
# local testing without a real router.
#
# Deliberately no `# syntax=docker/dockerfile:1` pragma - see
# deploy/Dockerfile's own doc comment for why.

FROM golang:1.27-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS build
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/mock-vyos ./cmd/mock-vyos

FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=build /out/mock-vyos /usr/local/bin/mock-vyos
USER nonroot:nonroot
EXPOSE 8443
ENTRYPOINT ["/usr/local/bin/mock-vyos"]
