# Avocado components

[Avocado](https://github.com/Avocado-Desktop) is a desktop player for YouTube Music. The parts of it that have to keep up with YouTube live
here, and are downloaded and updated by the app, so a fix doesn't need a new version of Avocado.

| Component | Does |
|---|---|
| `resolvers/youtube` | Finds a song on YouTube. First as the website does, with [YouTube.js](https://github.com/LuanRT/YouTube.js), [BgUtils](https://github.com/LuanRT/BgUtils) and [jsdom](https://github.com/jsdom/jsdom). If that fails, with [yt-dlp](https://github.com/yt-dlp/yt-dlp), pinned to a commit, in [Pyodide](https://pyodide.org), a Python made of WebAssembly. Runs in Deno |
| `helpers/google-login` | Shows Google's own page when you sign in, and hands the cookies of YouTube to Avocado. Runs in Electron |
| Deno, Electron | Come from their own releases. `manifest.json` says which. Electron is only downloaded for the first sign-in |

## What a resolver is

There is one for each platform, however many ways it knows to find a song there.

A folder with a script and a lockfile. A `bundle.json` lists files that are added when it is published. `manifest.json` says how to `prepare` and `run` it, and the order there is the order
in which they are asked. In the arguments and the environment, `{data}` is a folder for this version and `{shared}` one for
all versions of this resolver. Nothing else of the environment is passed on. They run in the folder with the script.

It gets one JSON object on stdin, and answers with one on stdout:

```jsonc
{
  "videoId": "…",
  "session": {             // only when somebody is signed in, and only for resolvers that list it in `accepts`
    "cookies": "a=1; b=2", // of youtube.com
    "userAgent": "…",      // of the browser that they came from
    "visitorData": "…",
    "index": "0",          // which of the logins, for X-Goog-AuthUser
    "user": "…",           // the account's id in YouTube's data-sync id
    "channel": null        // the page id, if it isn't the account's first channel
  }
}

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
  "video": {               // the picture that goes with it: H.264 in MP4 without sound, in fragments with an index (sidx)
    "url": "…",            // like the other
    "mimeType": "video/mp4; codecs=\"avc1.4D401F\"",
    "itag": 136,
    "contentLength": 28739397,
    "width": 1280,
    "height": 720,
    "fps": 24
  },
  "headers": {},           // to send when downloading either
  "cookies": []            // lines of Set-Cookie that YouTube answered with, if there was a session
}

{ "unplayable": "Why, for the listener" }
```

With `unplayable` the others are not asked. Anything else counts as a failure, as does taking longer than 30 seconds. The last line on stderr then says
why, and is shown in Avocado's settings.

- Ignore fields you don't know.
- A `session` is whoever is signed in. Avocado sends it for songs that aren't available without, and to accounts with
  Premium. The token has to be made for the account then, not for the song.
- Answer only with what plays to its end. YouTube likes to send just the first minute.
- `video` also goes with a song that has only a picture of its cover. Avocado knows them apart. Leave it out if there is none.
- Never log requests or answers, and store nothing about the listener.

### YouTube

`main.js` asks `youtubejs.js`, and then `yt-dlp.js` if that fails or takes longer than 16 seconds. Each is a worker with permissions of its own, so
neither can do more than it needs. Try it:

```sh
python3 bundle.py  # fetches yt-dlp
cd resolvers/youtube
echo '{"videoId":"J7p4bzqLvCw"}' | deno run -A main.js "$(mktemp -d)" "$(mktemp -d)"
```

With `"only": "YouTube.js"` or `"only": "yt-dlp"` in the request, just one of them is asked. Avocado never sends that. Try both before publishing: an
update counts as working if either finds the song.

yt-dlp doesn't take a session: its clients that can sign in need a JavaScript engine, which it doesn't have in here. So nothing falls back to it
while somebody is signed in, and Avocado asks again without the session.

## What a helper is

A folder with a program that has a window of its own. `run` in `manifest.json` are its arguments, where `{temporary}` is a folder that Avocado deletes
afterwards. It answers with one JSON object on stdout. Lines on stderr that begin with `avocado: ` are shown when it fails, and the others are dropped.

`google-login` answers with `{ "cookies": [{ "name", "value", "domain", "path", "expires" }], "agent": "…" }`, or `{ "cancelled": true }`. Its page
can only open addresses of Google and YouTube, gets no permissions, and is kept in memory. Avocado never sees a password.

## Publishing

Edit a resolver and its lockfile (`deno install --entrypoint main.js youtubejs.js yt-dlp.js`), or run `python3 update_tools.py` for newer versions of Deno, Electron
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
