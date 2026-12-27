"""Puts the newest Deno and Electron into manifest.json, with the checksums that GitHub has for them, and the newest yt-dlp into its bundle.json."""
import hashlib
import json
import os
import pathlib
import urllib.request

BUNDLE = pathlib.Path(__file__).parent / "resolvers/yt-dlp-wasm/bundle.json"
MANIFEST = pathlib.Path(__file__).with_name("manifest.json")
# As Rust names them
PLATFORMS = {
    f"{arch}-{system}": f"{arch}-{triple}"
    for system, triple in {"linux": "unknown-linux-gnu", "macos": "apple-darwin", "windows": "pc-windows-msvc"}.items()
    for arch in ("x86_64", "aarch64")
}


def ask(path):
    request = urllib.request.Request(f"https://api.github.com/repos/{path}")
    if token := os.environ.get("GITHUB_TOKEN"):
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request) as answer:
        return json.load(answer)


def newest(repository):
    release = ask(f"{repository}/releases/latest")
    return release["tag_name"].removeprefix("v"), {asset["name"]: asset for asset in release["assets"]}


def tool(name, purpose, repository, archive_of, program_of):
    version, assets = newest(repository)
    downloads = {}
    for platform, triple in PLATFORMS.items():
        asset = assets[archive_of(triple, version)]
        downloads[platform] = {
            "url": asset["browser_download_url"],
            "sha256": asset["digest"].removeprefix("sha256:"),
            "size": asset["size"],
            "program": program_of(triple),
        }
    return {"id": name.lower(), "name": name, "purpose": purpose, "version": version, "downloads": downloads}


def is_windows(triple):
    return "windows" in triple


def electrons(triple):
    """How Electron calls it."""
    system = "win32" if is_windows(triple) else "darwin" if "darwin" in triple else "linux"
    return f'{system}-{"arm64" if triple.startswith("aarch64") else "x64"}'


def electron(triple):
    return {"win32": "electron.exe", "darwin": "Electron.app/Contents/MacOS/Electron"}.get(electrons(triple).split("-")[0], "electron")


manifest = json.loads(MANIFEST.read_text("utf8"))
manifest["tools"] = [
    tool("Deno", "A JavaScript runtime with a built-in sandbox", "denoland/deno", lambda t, _: f"deno-{t}.zip",
         lambda t: "deno.exe" if is_windows(t) else "deno"),
]
manifest["optional_tools"] = [
    tool("Electron", "A framework for desktop apps, built on Chromium", "electron/electron",
         lambda t, version: f"electron-v{version}-{electrons(t)}.zip", electron),
]
MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", "utf8")
print(*(f'{it["name"]} {it["version"]}' for it in manifest["tools"] + manifest["optional_tools"]), sep="\n")

commit = ask("yt-dlp/yt-dlp/commits/master")["sha"]
url = f"https://codeload.github.com/yt-dlp/yt-dlp/tar.gz/{commit}"
with urllib.request.urlopen(url) as answer:
    digest = hashlib.sha256(answer.read()).hexdigest()
BUNDLE.write_text(json.dumps({"yt-dlp.tar.gz": {"url": url, "sha256": digest}}, indent=2) + "\n", "utf8")
print("yt-dlp", commit)
