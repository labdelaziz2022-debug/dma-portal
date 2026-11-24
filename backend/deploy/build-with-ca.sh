#!/bin/sh
set -eu
if [ -s /run/secrets/proxy_ca ]; then
    if [ -s /etc/ssl/certs/ca-certificates.crt ]; then cat /etc/ssl/certs/ca-certificates.crt > /tmp/dma-build-ca.pem; else : > /tmp/dma-build-ca.pem; fi
    cat /run/secrets/proxy_ca >> /tmp/dma-build-ca.pem
    export SSL_CERT_FILE=/tmp/dma-build-ca.pem CURL_CA_BUNDLE=/tmp/dma-build-ca.pem
    export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca
fi
trap 'rm -f /tmp/dma-build-ca.pem' EXIT
"$@"
