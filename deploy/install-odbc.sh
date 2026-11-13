#!/bin/sh
set -eu
export DEBIAN_FRONTEND=noninteractive
ca="${SSL_CERT_FILE:-/etc/ssl/certs/ca-certificates.crt}"
apt-get -o Acquire::https::CaInfo="$ca" update
apt-get -o Acquire::https::CaInfo="$ca" install -y --no-install-recommends ca-certificates curl unixodbc krb5-user libgssapi-krb5-2
curl --fail --silent --show-error --location https://packages.microsoft.com/config/debian/12/packages-microsoft-prod.deb -o /tmp/microsoft-prod.deb
dpkg -i /tmp/microsoft-prod.deb
apt-get -o Acquire::https::CaInfo="$ca" update
ACCEPT_EULA=Y apt-get -o Acquire::https::CaInfo="$ca" install -y --no-install-recommends msodbcsql18
rm -f /tmp/microsoft-prod.deb
rm -rf /var/lib/apt/lists/*
