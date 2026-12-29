"""Turns VyOS's own option reference into the command list of a version.

Usage: extract.py <tag> <cache.py> <listing>, prints JSON.
  <cache.py> is vyos/xml_ref/cache.py from the image, <listing> the
  output of `unsquashfs -l` for the same image (see list-options.sh).
"""

import ast
import json
import sys
from pathlib import Path

TEMPLATES = "squashfs-root/opt/vyatta/share/vyatta-cfg/templates/"


def options(cache_text: str, listing: str) -> dict:
    # Parsed as a literal, never imported: it is code from a download.
    reference = ast.literal_eval(cache_text.split("=", 1)[1].strip())
    files = set(listing.splitlines())
    found = {}

    def walk(children, path, template):
        for name, child in children.items():
            if name in ("node_data", "component_version"):
                continue
            data = child["node_data"]
            child_path = f"{path}{name}"
            child_template = f"{template}{name}/"
            # The reference also has nodes the CLI doesn't offer.
            has_template = f"{child_template}node.def" in files
            if data["node_type"] == "tag":
                child_path += " <v>"
                child_template += "node.tag/"
            if has_template:
                found[child_path] = {
                    "type": data["node_type"],
                    "default": data["default_value"],
                }
            walk(child, f"{child_path} ", child_template)

    walk(reference, "", TEMPLATES)
    return found


if __name__ == "__main__":
    tag, cache_path, listing_path = sys.argv[1:]
    found = options(Path(cache_path).read_text(), Path(listing_path).read_text())
    if not found:
        sys.exit(f"no options found in the image of {tag}")
    json.dump({"tag": tag, "options": found}, sys.stdout, indent=1)
    print()
