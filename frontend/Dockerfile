# syntax=docker/dockerfile:1
ARG BUILD_NODE_IMAGE=node:22-bookworm-slim
ARG FRONTEND_RUNTIME_IMAGE=nginxinc/nginx-unprivileged:stable-alpine
FROM ${BUILD_NODE_IMAGE} AS build
WORKDIR /src/client
COPY --chmod=755 other/deploy/build-with-ca.sh /usr/local/bin/build-with-ca.sh
COPY frontend/client/package*.json ./
RUN --mount=type=secret,id=proxy_ca build-with-ca.sh npm ci
COPY frontend/client/ ./
RUN VITE_API_BASE_URL= npm run build && chmod -R a+rX /src/client/dist
FROM ${FRONTEND_RUNTIME_IMAGE} AS runtime-base
USER 0
RUN mkdir -p /etc/portal && chmod 755 /etc/portal
COPY --chmod=644 frontend/nginx.conf.template /etc/portal/nginx.conf.template
COPY --chmod=755 frontend/start.sh /usr/local/bin/start-portal-frontend
RUN chmod 755 /etc/portal
EXPOSE 8443
USER 1001
ENTRYPOINT ["/usr/local/bin/start-portal-frontend"]

FROM runtime-base AS runtime
COPY --from=build /src/client/dist/ /usr/share/nginx/html/
COPY --chmod=644 other/deploy/split/app.config.json /usr/share/nginx/html/app.config.json
