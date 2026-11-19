#!/bin/sh
set -eu
umask 077
: "${PORTAL_PUBLIC_HOST:?Set the public portal hostname}"
PORTAL_BACKEND_HOST=${PORTAL_BACKEND_HOST:-dma-portal-backend}
PORTAL_BACKEND_TLS_NAME=${PORTAL_BACKEND_TLS_NAME:-$PORTAL_PUBLIC_HOST}
for host in "$PORTAL_PUBLIC_HOST" "$PORTAL_BACKEND_HOST" "$PORTAL_BACKEND_TLS_NAME"; do
    case "$host" in ''|*[!A-Za-z0-9.-]*) echo 'Portal hosts must be exact hostnames, without URLs, ports or wildcards.' >&2; exit 1;; esac
done
PORTAL_PUBLIC_HOST=$(printf '%s' "$PORTAL_PUBLIC_HOST" | tr '[:upper:]' '[:lower:]')
export PORTAL_PUBLIC_HOST PORTAL_BACKEND_HOST PORTAL_BACKEND_TLS_NAME
for file in /etc/portal-tls/tls.crt /etc/portal-tls/tls.key /etc/company-ca/ca-bundle.crt; do
    [ -r "$file" ] || { echo 'Required TLS certificate, key or backend trust bundle is missing.' >&2; exit 1; }
done
envsubst '${PORTAL_PUBLIC_HOST} ${PORTAL_BACKEND_HOST} ${PORTAL_BACKEND_TLS_NAME}' < /etc/portal/nginx.conf.template > /tmp/portal-nginx.conf
exec nginx -c /tmp/portal-nginx.conf -g 'daemon off;'
