#!/usr/bin/env bash
# Keep a reviewed copy of this verifier and the trusted public key off the media.
set -euo pipefail
if [[ $# != 4 || ! $2 =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo 'Usage: release.sh verify|verify-digest|extract|install|rollback VERSION PACKAGE.deb TRUSTED_PUBLIC_KEY' >&2
  exit 2
fi
mode=$1 version=$2 package=$3 key=$4
umask 077
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# Verify the same private copy that dpkg will consume.
cp -- "$package" "$work/wardstack.deb"
deb=$work/wardstack.deb
verify_signature() {
  openssl dgst -sha256 -verify "$key" -signature "$package.sig" "$deb"
}
if [[ $mode == verify-digest ]]; then
  verify_signature >&2
else
  verify_signature
fi
[[ $(dpkg-deb -f "$deb" Package) == wardstack &&
   $(dpkg-deb -f "$deb" Architecture) == amd64 &&
   $(dpkg-deb -f "$deb" Version) == "$version" ]] || {
  echo 'Unexpected package, architecture or version' >&2
  exit 1
}
case "$mode" in
  verify) exit 0 ;;
  verify-digest)
    # Bind the review to this verified copy, even if media are later changed.
    sha256sum < "$deb" | cut -d ' ' -f 1
    ;;
  extract)
    destination="wardstack-$version"
    mkdir -m 0700 "$destination"
    dpkg-deb -x "$deb" "$destination"
    ;;
  install|rollback)
    [[ $(dpkg --print-architecture) == amd64 ]] || exit 1
    current=$(dpkg-query -W -f='${db:Status-Status} ${Version}' wardstack 2>/dev/null || true)
    if [[ $mode == rollback ]]; then
      [[ $current == installed\ * ]] && dpkg --compare-versions "$version" lt "${current#installed }" || {
        echo 'Rollback requires an installed newer version' >&2
        exit 1
      }
      dpkg --force-downgrade --install "$deb"
    else
      dpkg --refuse-downgrade --install "$deb"
    fi
    [[ $(dpkg-query -W -f='${db:Status-Status} ${Version}' wardstack) == "installed $version" ]] || {
      echo 'Installed package does not match the requested version' >&2
      exit 1
    }
    ;;
  *) echo 'Unknown release operation' >&2; exit 2 ;;
esac
