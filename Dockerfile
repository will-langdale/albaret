FROM --platform=$BUILDPLATFORM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS frontend
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi && \
    bun install --frozen-lockfile
COPY index.html ./
COPY src ./src
RUN bun run build

FROM --platform=$BUILDPLATFORM golang:1.27.5-bookworm@sha256:d4287285014a0f2664e06158c254c19ac707abbdc2120e66cf6a5b6b6d29ed8f AS build
WORKDIR /app
COPY go.mod go.sum *.go ./
COPY --from=frontend /app/dist ./dist
ARG TARGETOS=linux
ARG TARGETARCH
ARG BUILD_REVISION
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w -X main.buildRevision=${BUILD_REVISION}" -o /albaret . && mkdir /data && chown 10001:10001 /data

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /albaret /albaret
COPY --from=build --chown=10001:10001 /data /data
USER 10001:10001
ENV APP_PORT=8080 APP_BIND_ADDR=0.0.0.0 APP_DATA_DIR=/data APP_AUTH_MODE=proxy
EXPOSE 8080
ENTRYPOINT ["/albaret"]
