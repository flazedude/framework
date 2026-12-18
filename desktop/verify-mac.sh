#!/bin/bash
set -euo pipefail
image="$PWD/exports/FrameWork.dmg"
work=$(mktemp -d)
mount="$work/volume"
mkdir "$mount"
finish() {
  if mount | grep -F " on $mount " > /dev/null; then
    hdiutil detach "$mount" || return 1
  fi
  rm -rf "$work"
}
trap finish EXIT
hdiutil verify "$image"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$image"
test -L "$mount/Applications"
test "$(readlink "$mount/Applications")" = "/Applications"
test -s "$mount/.DS_Store"
ditto "$mount/FrameWork.app" "$work/FrameWork.app"
hdiutil detach "$mount"
app="$work/FrameWork.app"
binary="$app/Contents/MacOS/FrameWork"
codesign --verify --deep --strict --verbose=2 "$app"
lipo -archs "$binary"
lipo "$binary" -verify_arch arm64 x86_64
plutil -extract LSMinimumSystemVersion raw "$app/Contents/Info.plist"
node desktop/smoke.mjs "$binary"
shasum -a 256 "$image"
