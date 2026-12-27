"""Writes what a release consists of into dist/: an archive of each resolver and helper, and the manifest that the app reads."""
import gzip
import hashlib
import io
import json
import pathlib
import subprocess
import tarfile

from bundle import bundle

HERE = pathlib.Path(__file__).parent
DIST = HERE / "dist"
RELEASES = "https://github.com/Avocado-Desktop/components/releases/download"


def git(*arguments):
    return subprocess.run(["git", *arguments], cwd=HERE, check=True, capture_output=True, text=True).stdout.strip()


def pack(folder):
    """The same files always give the same archive."""
    packed = io.BytesIO()
    with tarfile.open(fileobj=packed, mode="w") as archive:
        brought = [f"{folder}/{name}" for name in bundle(HERE / folder)]
        for name in git("ls-files", folder).splitlines() + brought:
            content = (HERE / name).read_bytes()
            entry = tarfile.TarInfo(str(pathlib.PurePosixPath(name).relative_to(folder)))
            entry.size = len(content)
            archive.addfile(entry, io.BytesIO(content))
    return gzip.compress(packed.getvalue(), mtime=0)


tag = git("describe", "--tags", "--exact-match")
if git("status", "--porcelain"):
    raise SystemExit("There are changes that aren't committed.")
DIST.mkdir(exist_ok=True)
manifest = json.loads((HERE / "manifest.json").read_text("utf8"))
parts = [("resolvers", it) for it in manifest["resolvers"]] + [("helpers", it) for it in manifest["helpers"]]
for kind, part in parts:
    folder = f'{kind}/{part["id"]}'
    archive = pack(folder)
    digest = hashlib.sha256(archive).hexdigest()
    # Changes only when the part does, so nobody downloads the same one twice
    date = git("log", "-1", "--format=%cd", "--date=format:%Y.%m.%d", "--", folder)
    part["version"] = f"{date}-{digest[:7]}"
    name = f'{part["id"]}-{part["version"]}.tar.gz'
    (DIST / name).write_bytes(archive)
    part["archive"] = {"url": f"{RELEASES}/{tag}/{name}", "sha256": digest, "size": len(archive)}
(DIST / "manifest-v1.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", "utf8")
