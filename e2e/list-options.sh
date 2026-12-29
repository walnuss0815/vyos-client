#!/usr/bin/env bash
# Writes the command list of a pinned VyOS version (see
# vyos-versions.env) to .cache/<version-key>/options.json, read from the
# ISO without booting it. Idempotent: skips everything if the list of
# the currently-pinned tag is already there.
#
# Usage: list-options.sh <version-key>
#   <version-key> is one of: rolling, stream-0, stream-1, stream-2,
#   stream-3 (see vyos-versions.env for what each currently points at).
# Requires: 7z, unsquashfs, python3 and what download-vyos-iso.sh needs
# (all in flake.nix's dev shell).
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=vyos-versions.env
source "$script_dir/vyos-versions.env"

version_key="${1:-}"
if [ -z "$version_key" ]; then
  echo "usage: $0 <version-key>" >&2
  echo "  version-key is one of: rolling, stream-0, stream-1, stream-2, stream-3" >&2
  exit 1
fi

# An unknown version-key leaves the tag empty, download-vyos-iso.sh
# rejects it below.
tag_var="VYOS_$(echo "$version_key" | tr '[:lower:]-' '[:upper:]_')_TAG"
tag="${!tag_var:-}"
out_dir="$script_dir/.cache/$version_key"
options_path="$out_dir/options.json"

if [ -n "$tag" ] && grep -qsF "\"tag\": \"$tag\"" "$options_path"; then
  echo "Already have the command list of $version_key ($tag) at $options_path - skipping."
  exit 0
fi

"$script_dir/download-vyos-iso.sh" "$version_key"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

echo "Reading the command list of $version_key ($tag)..."
7z e -y -o"$work_dir" "$out_dir/vyos.iso" live/filesystem.squashfs > /dev/null
image="$work_dir/filesystem.squashfs"
unsquashfs -cat "$image" usr/lib/python3/dist-packages/vyos/xml_ref/cache.py > "$work_dir/cache.py"
unsquashfs -l "$image" > "$work_dir/listing"

python3 "$script_dir/parity/extract.py" "$tag" "$work_dir/cache.py" "$work_dir/listing" > "$options_path.tmp"
mv "$options_path.tmp" "$options_path"
echo "Wrote $options_path"
