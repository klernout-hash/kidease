#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
archive="$(mktemp)"
trap 'rm -f "$archive"' EXIT
curl --fail --silent --show-error --location --retry 3 \
  https://amzndevresources.com/adm/sdk/AmazonDeviceMessaging.zip -o "$archive"
printf '%s  %s\n' 'd5bd35fe4d713ba6bd92ba472554ca185bfc95ce91617aeeed7a0dfa06ce5dc0' "$archive" | sha256sum -c -
mkdir -p "$root/android/app/adm-sdk"
unzip -p "$archive" AmazonDeviceMessaging/amazon-device-messaging-1.2.0.jar \
  > "$root/android/app/adm-sdk/amazon-device-messaging-1.2.0.jar"
