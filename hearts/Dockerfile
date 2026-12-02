# The hearts service, built into a small image: a static Go binary on distroless (certificates and time zones included,
# no shell), run as the unprivileged "nonroot" user (uid 65532), with its database in /data.
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /hearts . && mkdir /data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /hearts /hearts
# a named volume mounted here starts owned by nonroot; a folder on the host has to be: chown 65532:65532 it
COPY --from=build --chown=65532:65532 /data /data
EXPOSE 8080
ENTRYPOINT ["/hearts"]
