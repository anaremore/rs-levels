# RS Levels service for a hosted container reachable only over Tailscale.
#
# The levels API stays bound to 127.0.0.1 inside the container. Tailscale (userspace
# networking) forwards tailnet port 8765 to it. The only port the host platform can
# route to is a health gate that answers /health with a bare status and nothing else.
# See docs/hosted-tailscale.md.

FROM tailscale/tailscale:stable AS tailscale

FROM node:22-alpine

RUN apk add --no-cache ca-certificates tini

COPY --from=tailscale /usr/local/bin/tailscaled /usr/local/bin/tailscaled
COPY --from=tailscale /usr/local/bin/tailscale /usr/local/bin/tailscale

WORKDIR /app
COPY package.json ./
COPY apps/local-service ./apps/local-service
COPY packages ./packages
COPY docs/openapi.yaml ./docs/openapi.yaml
COPY plugins/manifest.json ./plugins/manifest.json
COPY deploy/clank ./deploy/clank

ENV NODE_ENV=production \
    RS_LEVELS_HOST=127.0.0.1 \
    RS_LEVELS_PORT=8765 \
    RS_LEVELS_ALLOW_REMOTE=0 \
    RS_LEVELS_DATA_DIR=/data/rs-levels \
    TS_STATE_DIR=/data/tailscale \
    TS_HOSTNAME=rs-levels \
    HEALTH_PORT=8080

EXPOSE 8080

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["/bin/sh", "/app/deploy/clank/entrypoint.sh"]
