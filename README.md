# Avocado components

[Avocado](https://github.com/Avocado-Desktop) is a desktop player for YouTube Music. The parts of it that have to keep up with YouTube live
here, and are downloaded and updated by the app, so a fix doesn't need a new version of Avocado.

| Component | Does |
|---|---|
| `resolvers/web` | Finds a song as the website does, with [YouTube.js](https://github.com/LuanRT/YouTube.js), [BgUtils](https://github.com/LuanRT/BgUtils) and [jsdom](https://github.com/jsdom/jsdom). Runs in Deno |
| `resolvers/yt-dlp` | Finds it with [yt-dlp](https://github.com/yt-dlp/yt-dlp), pinned to a commit, when the first one can't. Runs in a Python that uv sets up |
| Deno, uv | Come from their own releases. `manifest.json` says which |

## What a resolver is

A folder with a script and a lockfile. `manifest.json` says how to `prepare` and `run` it, and the order there is the order
in which they are asked. In the arguments and the environment, `{data}` is a folder for this version and `{shared}` one for
all versions of this resolver. Nothing else of the environment is passed on. They run in the folder with the script.

It gets one JSON object on stdin, and answers with one on stdout:

```jsonc
{ "videoId": "…" }

{
  "url": "…",             // has to work with &range=0-99 added
  "mimeType": "audio/webm; codecs=\"opus\"",
  "itag": 251,
  "contentLength": 3347570,
  "durationMs": 201581,
  "bitrate": 143824,
  "loudnessDb": 0.28,      // optional, as are the rest
  "title": "…",
  "author": "…",
  "headers": {}            // to send when downloading
}

{ "unplayable": "Why, for the listener" }
```

With `unplayable` the others are not asked. Anything else counts as a failure, as does taking longer than 30 seconds. The last line on stderr then says
why, and is shown in Avocado's settings.

- Ignore fields you don't know. When Avocado can sign in, a `session` will come with the request, but only to resolvers
  that list it in `accepts`.
- Answer only with what plays to its end. YouTube likes to send just the first minute.
- Never log requests or answers, and store nothing about the listener.

Try one:

```sh
cd resolvers/web && echo '{"videoId":"J7p4bzqLvCw"}' | deno run -A main.js /tmp
cd resolvers/yt-dlp && echo '{"videoId":"J7p4bzqLvCw"}' | uv run main.py
```

## Publishing

Edit a resolver and its lockfile (`deno install --entrypoint main.js`, or `uv lock`), or run `python3 update_tools.py` for a newer Deno and
uv. Commit, then push a tag:

```sh
git tag 2026.12.26 && git push origin main --tags
```

Every running Avocado has it within a day. It tries each update on a song first (`trial` in `manifest.json`), and keeps the old version if that fails.
To take something back, publish the older content again.

## Trust

Avocado checks every download against the checksum in the manifest, and gets the manifest over HTTPS from the latest release
here. So whoever can publish here can run code on the computers of everybody who uses Avocado. Deno only lets its
resolver reach YouTube and its own folders. yt-dlp has no such limits.

## License

MIT. The libraries and tools have their own licenses, and are downloaded from where they are published.
