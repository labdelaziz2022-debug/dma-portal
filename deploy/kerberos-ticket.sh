#!/bin/sh
set -eu
umask 077
: "${KRB5_PRINCIPAL:?A service-account principal is required}"
: "${KRB5_CONFIG:?A Kerberos configuration file is required}"
: "${KRB5CCNAME:?A FILE credential cache is required}"
case "$KRB5CCNAME" in FILE:/var/run/krb5/ccache) ;; *) echo 'Invalid Kerberos cache configuration.' >&2; exit 1;; esac
keytab=/run/kerberos-key/service.keytab
acquire() { kinit -k -t "$keytab" "$KRB5_PRINCIPAL" >/dev/null 2>&1; }
if [ "${1:-}" = once ]; then
    acquire || { echo 'Initial Kerberos ticket acquisition failed.' >&2; exit 1; }
    exit 0
fi
trap 'exit 0' TERM INT
while :; do
    if acquire; then delay=3600; else echo 'Kerberos ticket refresh failed; retrying.' >&2; delay=30; fi
    sleep "$delay" & wait "$!" || true
done
