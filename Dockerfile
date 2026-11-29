# Multi-stage: `dev` is the development container of docker-compose.yml (`web`: source
# bind-mounted; installs node_modules when the lockfile is newer, then runs the Vite dev server);
# `e2e` runs the browser suites on the Playwright image (compose `e2e`).
# Base images are pinned by digest, the tag kept for reading (plan decision 132).

FROM node:24-alpine@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1 AS dev

ARG UID=1000
ARG GID=1000

RUN deluser node 2>/dev/null || true; \
    delgroup node 2>/dev/null || true; \
    addgroup -g ${GID} appuser && \
    adduser -D -u ${UID} -G appuser -h /home/appuser appuser

WORKDIR /app
RUN mkdir -p /app/node_modules && chown -R appuser:appuser /app

USER appuser

EXPOSE 9000
CMD ["sh", "-c", "[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-audit --no-fund; exec npx vite"]


FROM mcr.microsoft.com/playwright:v1.63.0-noble@sha256:eff16c30e6f3f4af0a03fa4b706120d5e9b0891c344a27d64559aff5900a4a27 AS e2e

ARG UID=1000
ARG GID=1000

WORKDIR /repo/chlorofil-os
RUN mkdir -p /repo/chlorofil-os/node_modules /home/e2e && chown -R ${UID}:${GID} /repo /home/e2e

USER ${UID}:${GID}
ENV HOME=/home/e2e

CMD ["sh", "-c", "[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-audit --no-fund; npm run test:e2e"]

