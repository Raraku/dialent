#!/bin/bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
version=0.8.1
release="https://github.com/gradium-ai/xn-ptts/releases/download/v$version"
destination="$root/modules/repartee-voice/ios/.phonon"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ "$#" -ne 0 ] && [ "$#" -ne 3 ]; then
  printf '%s\n' 'Pass the framework, model and Swift archives, or run with no arguments to download them.' >&2
  exit 2
fi

unpack() {
  local name=$1 digest=$2 target=$3 archive=$4
  if [ -z "$archive" ]; then
    archive="$work/$name"
    curl --fail --location --silent --show-error --retry 2 --connect-timeout 20 \
      --output "$archive" "$release/$name"
  fi
  if [ "$(shasum -a 256 < "$archive" | cut -d ' ' -f 1)" != "$digest" ]; then
    printf 'Checksum mismatch for %s\n' "$name" >&2
    exit 1
  fi
  mkdir -p "$target"
  ditto -x -k "$archive" "$target"
}

unpack PhononCore.xcframework.zip \
  d47f49f78b28bbc6d92fe862f8fb381d2feb6ef19bdcaf87746271e0446acecf "$work/core" "${1:-}"
unpack phonon-31m-en-coreml.zip \
  843f9b39bed2068861777b121f12b9a233c2595d0175317ed2f12c55ea78217f "$work/model" "${2:-}"
unpack "ptts-swift-$version.zip" \
  0dfa5200ebf30e34fb94d716173f3d1a561823478c74400ab9ee591b1ac31f84 "$work/swift" "${3:-}"

swift="$work/swift/ptts-swift-$version"
stage="$work/stage"
mkdir -p "$stage/Swift" "$stage/ReparteePhononAssets"
mv "$work/core/PhononCore.xcframework" "$stage/"
mv "$work/model/phonon-31m-en" "$stage/ReparteePhononAssets/phonon-31m-en-coreml"
cp "$swift/LICENSE-APACHE" "$swift/LICENSE-MIT" "$stage/ReparteePhononAssets/"
cp "$swift/Sources/PhononTTS/PhononModels.swift" "$stage/Swift/"
# The original package has an iOS 18 deployment target. Keep that API requirement
# on the affected types when compiling the source in Repartee's iOS 16.4 pod.
awk '/^public (final class Phonon|struct SpeechStats):/ { print "@available(iOS 18.0, *)" } { print }' \
  "$swift/Sources/PhononTTS/Phonon.swift" > "$stage/Swift/Phonon.swift"

rm -rf "$destination"
mv "$stage" "$destination"
printf 'Phonon %s is ready for pod install.\n' "$version"
