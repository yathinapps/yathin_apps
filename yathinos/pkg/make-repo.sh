#!/bin/bash
# Makes the flat, signed apt repo that Settings > Update reads (Packages, Packages.gz, Release, Release.gpg,
# InRelease and the .debs in one directory). The signing key must already be in gpg's keyring.
#   usage: make-repo.sh REPO_DIR DEB...      env: SIGN_KEY (fingerprint; default: the only secret key)
set -euo pipefail
R="$1"; shift
mkdir -p "$R"
rm -f "$R"/*.deb "$R"/Packages* "$R"/Release* "$R"/InRelease
cp "$@" "$R/"
cd "$R"
apt-ftparchive packages . > Packages
gzip -9nkf Packages
apt-ftparchive \
  -o APT::FTPArchive::Release::Origin="Yathin OS" \
  -o APT::FTPArchive::Release::Label="Yathin OS updates" \
  -o APT::FTPArchive::Release::Architectures="all amd64" \
  -o APT::FTPArchive::Release::Description="Yathin OS apps and settings (yathinos-core, yathinos-extras)" \
  release . > Release.tmp
mv Release.tmp Release
KEY=(); [ -n "${SIGN_KEY:-}" ] && KEY=(--local-user "$SIGN_KEY")
gpg --batch --yes --pinentry-mode loopback "${KEY[@]}" --clearsign -o InRelease Release
gpg --batch --yes --pinentry-mode loopback "${KEY[@]}" --armor --detach-sign -o Release.gpg Release
ls -l
