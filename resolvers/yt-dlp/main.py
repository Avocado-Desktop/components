"""Finds where a song is with yt-dlp. A request comes in on stdin, and an answer goes out on stdout: see the README."""
import json
import sys
import urllib.error
import urllib.request

from yt_dlp import YoutubeDL

TRIES = 3
# Needs neither JavaScript nor a proof of origin, so this works when the other resolver doesn't
CLIENT = "visionos"


def is_whole(url, length):
    """Some addresses only lead to the start of a song. Which ones is a matter of luck."""
    try:
        with urllib.request.urlopen(f"{url}&range={length - 1}-{length - 1}", timeout=10) as end:
            return end.status == 200 and len(end.read()) == 1
    except urllib.error.HTTPError:
        return False


def find(video_id):
    options = {
        "quiet": True,
        "no_warnings": True,
        "logtostderr": True,
        "cachedir": False,
        "js_runtimes": {},
        "format": "bestaudio",
        "extractor_args": {"youtube": {"player_client": [CLIENT]}},
    }
    with YoutubeDL(options) as downloader:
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
    }


def main():
    request = json.load(sys.stdin)
    for _ in range(TRIES):
        song = find(request["videoId"])
        if is_whole(song["url"], song["contentLength"]):
            json.dump(song, sys.stdout)
            return
    sys.exit("YouTube only sends the start of this song")


main()
