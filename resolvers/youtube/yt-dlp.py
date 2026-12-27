"""Finds where a song is with yt-dlp. yt-dlp.js runs this, with `request` as it came in. The last expression is the answer."""
import io
import json
import pathlib
import sys

import js
from pyodide.ffi import JsException, run_sync, to_js

sys.path.insert(0, str(next(pathlib.Path("/yt-dlp").iterdir())))

from yt_dlp import YoutubeDL
from yt_dlp.extractor.youtube import YoutubeIE
from yt_dlp.networking.common import Features, RequestHandler, Response, register_preference, register_rh
from yt_dlp.networking.exceptions import HTTPError, TransportError

TRIES = 3
# Needs neither JavaScript nor a proof of origin, so this works when YouTube.js doesn't
CLIENT = "visionos"
# Of a picture. More would hardly be seen, and is several times as much to download
MOST_LINES = 720


def send(url, method="GET", headers=(), body=None):
    status, url, headers, content = run_sync(js.send(url, method, json.dumps(dict(headers)), to_js(body)))
    return status, url, dict(json.loads(headers)), content.to_bytes()


@register_rh
class DenoRH(RequestHandler):
    """Has Deno make the requests."""

    _SUPPORTED_URL_SCHEMES = ("http", "https")
    _SUPPORTED_FEATURES = (Features.NO_PROXY, Features.ALL_PROXY)

    def _check_extensions(self, extensions):
        # How long to wait, and such, is up to Deno
        extensions.clear()

    def _send(self, request):
        try:
            status, url, headers, content = send(request.url, request.method, self._merge_headers(request.headers), request.data)
        except JsException as error:
            raise TransportError(str(error)) from error
        response = Response(io.BytesIO(content), url, headers, status)
        if not 200 <= status < 300:
            raise HTTPError(response)
        return response


@register_preference(DenoRH)
def prefer(handler, request):
    return 1000


def is_whole(url, length):
    """Some addresses only lead to the start of a song. Which ones is a matter of luck."""
    status, _, _, content = send(f"{url}&range={length - 1}-{length - 1}")
    return status == 200 and len(content) == 1


def lines(picture):
    return min(picture["width"], picture["height"])


def find_picture(formats):
    """The picture that goes with the sound, if there is one: H.264 in MP4, which every video has."""
    pictures = [
        it for it in formats
        if (it.get("vcodec") or "").startswith("avc1") and it.get("acodec") == "none" and it.get("ext") == "mp4"
        and it.get("protocol") == "https" and it.get("filesize") and lines(it) <= MOST_LINES
    ]
    best = max(pictures, key=lambda it: (lines(it), it.get("tbr") or 0), default=None)
    if not best or not is_whole(best["url"], best["filesize"]):
        return None
    return {
        "url": best["url"],
        "mimeType": f'video/mp4; codecs="{best["vcodec"]}"',
        "itag": int(best["format_id"].split("-")[0]),
        "contentLength": best["filesize"],
        "width": best["width"],
        "height": best["height"],
        "fps": best["fps"],
    }


def find(downloader, video_id):
    info = downloader.extract_info(f"https://music.youtube.com/watch?v={video_id}", download=False)
    return {
        "url": info["url"],
        "mimeType": f'audio/{"mp4" if info["ext"] == "m4a" else info["ext"]}; codecs="{info["acodec"]}"',
        "itag": int(info["format_id"].split("-")[0]),
        "contentLength": info["filesize"],
        "durationMs": round(info["duration"] * 1000),
        "bitrate": round(info["abr"] * 1000),
        "title": info["title"],
        "author": info["uploader"],
    }, info["formats"]


def answer():
    options = {
        "quiet": True,
        "no_warnings": True,
        "logtostderr": True,
        "cachedir": False,
        "js_runtimes": {},
        "format": "bestaudio",
        "extractor_args": {"youtube": {"player_client": [CLIENT], "skip": ["hls"]}},
    }
    # All the other extractors would take seconds to load
    with YoutubeDL(options, auto_init=False) as downloader:
        downloader.add_info_extractor(YoutubeIE())
        for _ in range(TRIES):
            song, formats = find(downloader, json.loads(request)["videoId"])
            if is_whole(song["url"], song["contentLength"]):
                return json.dumps({**song, "video": find_picture(formats)})
    raise RuntimeError("YouTube only sends the start of this song")


answer()
