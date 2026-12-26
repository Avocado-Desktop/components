"""Puts the newest Deno and uv into manifest.json, with the checksums that GitHub has for them."""
import json
import os
import pathlib
import urllib.request

MANIFEST = pathlib.Path(__file__).with_name("manifest.json")
# As Rust names them
PLATFORMS = {
    f"{arch}-{system}": f"{arch}-{triple}"
    for system, triple in {"linux": "unknown-linux-gnu", "macos": "apple-darwin", "windows": "pc-windows-msvc"}.items()
    for arch in ("x86_64", "aarch64")
}


def newest(repository):
    request = urllib.request.Request(f"https://api.github.com/repos/{repository}/releases/latest")
    if token := os.environ.get("GITHUB_TOKEN"):
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request) as answer:
        release = json.load(answer)
    return release["tag_name"].removeprefix("v"), {asset["name"]: asset for asset in release["assets"]}


def tool(name, purpose, repository, archive_of, program_of):
    version, assets = newest(repository)
    downloads = {}
    for platform, triple in PLATFORMS.items():
        asset = assets[archive_of(triple)]
        downloads[platform] = {
            "url": asset["browser_download_url"],
            "sha256": asset["digest"].removeprefix("sha256:"),
            "size": asset["size"],
            "program": program_of(triple),
        }
    return {"id": name.lower(), "name": name, "purpose": purpose, "version": version, "downloads": downloads}


def is_windows(triple):
    return "windows" in triple


manifest = json.loads(MANIFEST.read_text("utf8"))
manifest["tools"] = [
    tool("Deno", "Runs the YouTube resolver, locked in", "denoland/deno", lambda t: f"deno-{t}.zip",
         lambda t: "deno.exe" if is_windows(t) else "deno"),
    tool("uv", "Sets up Python for yt-dlp, and runs it", "astral-sh/uv", lambda t: f"uv-{t}.zip" if is_windows(t) else f"uv-{t}.tar.gz",
         lambda t: "uv.exe" if is_windows(t) else f"uv-{t}/uv"),
]
MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", "utf8")
print(*(f'{it["name"]} {it["version"]}' for it in manifest["tools"]), sep="\n")
