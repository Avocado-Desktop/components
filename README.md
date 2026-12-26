# Avocado components

[Avocado](https://github.com/Avocado-Desktop) is a desktop player for YouTube Music. The parts of it that have to keep up with YouTube live
here, and are downloaded and updated by the app, so a fix doesn't need a new version of Avocado.

| Component | Does |
|---|---|
| `resolvers/web` | Finds a song as the website does, with [YouTube.js](https://github.com/LuanRT/YouTube.js), [BgUtils](https://github.com/LuanRT/BgUtils) and [jsdom](https://github.com/jsdom/jsdom). Runs in Deno |
| `resolvers/yt-dlp-wasm` | Finds it with [yt-dlp](https://github.com/yt-dlp/yt-dlp), pinned to a commit, when the first one can't. Runs in [Pyodide](https://pyodide.org), a Python made of WebAssembly, in Deno |
| Deno | Comes from its own releases. `manifest.json` says which |

## What a resolver is

A folder with a script and a lockfile. A `bundle.json` lists files that are added when it is published. `manifest.json` says how to `prepare` and `run` it, and the order there is the order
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

python3 bundle.py  # fetches yt-dlp
cd resolvers/yt-dlp-wasm && echo '{"videoId":"J7p4bzqLvCw"}' | deno run -A main.js
```

## Publishing

Edit a resolver and its lockfile (`deno install --entrypoint main.js`), or run `python3 update_tools.py` for a newer Deno
and yt-dlp. Commit, then push a tag:

```sh
git tag 2026.12.26 && git push origin main --tags
```

Every running Avocado has it within a day. It tries each update on a song first (`trial` in `manifest.json`), and keeps the old version if that fails.
To take something back, publish the older content again.

## Security

- **Checked downloads.** The manifest comes over HTTPS, and everything it lists has to match its checksum.
- **Limited access.** Resolvers run in Deno's sandbox. They can reach the YouTube and Google hosts they need and
  their own folders, but not your other files, your programs or the rest of the network. That goes for yt-dlp too, since its Python runs inside of Deno.
- **Pinned versions.** Libraries come from lockfiles, and yt-dlp from one commit, so a release always means the same code.

## License

MIT. The libraries and tools have their own licenses. Releases contain a copy of yt-dlp, which is in the public domain
([Unlicense](https://github.com/yt-dlp/yt-dlp/blob/master/LICENSE)); the others are downloaded from where they are published.
