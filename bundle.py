"""Puts what a resolver brings along, but isn't kept here, beside it: what its bundle.json lists."""
import hashlib
import json
import pathlib
import urllib.request

RESOLVERS = pathlib.Path(__file__).parent / "resolvers"


def bundle(folder):
    """The names of these files."""
    listed = folder / "bundle.json"
    files = json.loads(listed.read_text("utf8")) if listed.exists() else {}
    for name, source in files.items():
        file = folder / name
        if not file.exists() or digest(file.read_bytes()) != source["sha256"]:
            with urllib.request.urlopen(source["url"]) as answer:
                content = answer.read()
            if digest(content) != source["sha256"]:
                raise SystemExit(f'{source["url"]} is not what it was: {digest(content)}')
            file.write_bytes(content)
    return list(files)


def digest(content):
    return hashlib.sha256(content).hexdigest()


if __name__ == "__main__":
    for folder in RESOLVERS.iterdir():
        print(folder.name, *bundle(folder))
