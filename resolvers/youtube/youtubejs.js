// Finds where a song is as the website does, with YouTube.js and BgUtils. A worker of main.js.
import { BotGuardClient, getChallenge } from "bgutils-js/botguard";
import { buildURL, getHeaders } from "bgutils-js/utils";
import { WebPoMinter } from "bgutils-js/webpo";
import { JSDOM } from "jsdom";
import { Innertube, Platform, UniversalCache } from "youtubei.js";

const TRIES = 3;
/** Of a picture. More would hardly be seen, and is several times as much to download. */
const MOST_LINES = 720;
const REQUEST_KEY = "O43z0dpjhgX20SCx4KAo";

// `session`: who is signed in. Nothing of it is written down, and what YouTube changes about it goes back with the answer
const { promise: asked, resolve: begin } = Promise.withResolvers();
self.onmessage = ({ data }) => begin(data);
// Before anything here pretends to be a page
const answerWith = self.postMessage.bind(self);
const { request: { videoId, session }, shared: cache } = await asked;

const cookies = new Map();
/** Remembers what YouTube sets, for the next request of whoever is signed in. */
async function ask(input, options) {
  const answer = await Platform.shim.fetch(input, options);
  const { hostname } = new URL(answer.url || (input.url ?? input));
  if (session && (hostname === "youtube.com" || hostname.endsWith(".youtube.com"))) {
    for (const line of answer.headers.getSetCookie()) cookies.set(line.split("=")[0], line);
  }
  return answer;
}
/** What a token is good for: this song, or everything that this channel plays. */
function binding() {
  if (!session) return videoId;
  return session.channel ? `${session.channel}||${session.user}` : `${session.user}||`;
}

/** YouTube sends whole songs only to those who show a token for them. BotGuard makes it, a script that looks at the page it is in. */
async function proofOfOrigin() {
  const { window } = new JSDOM("", { url: "https://www.youtube.com/" });
  for (const name of ["document", "location", "origin", "navigator"]) {
    Object.defineProperty(globalThis, name, { value: window[name], configurable: true });
  }
  Object.assign(globalThis, { window: globalThis, self: globalThis });
  // Google compares this with what the page says. If they differ, the token is worth nothing.
  const headers = { "user-agent": window.navigator.userAgent };
  const askGoogle = (url, options) => fetch(url, { ...options, headers: { ...options.headers, ...headers } });

  const challenge = await getChallenge({ requestKey: REQUEST_KEY, fetchFunction: askGoogle, useYouTubeAPI: true });
  new Function(challenge.interpreterJavascript.privateDoNotAccessOrElseSafeScriptWrappedValue)();
  const guard = await BotGuardClient.create({ ...challenge, globalObject: globalThis });
  const webPoSignalOutput = [];
  const report = await guard.snapshot({ webPoSignalOutput });
  const body = JSON.stringify([REQUEST_KEY, report]);
  const answer = await askGoogle(buildURL("GenerateIT", true), { method: "POST", headers: getHeaders(), body });
  const [integrityToken] = await answer.json();
  const minter = await WebPoMinter.create({ integrityToken }, webPoSignalOutput);
  return await minter.mintAsWebsafeString(binding());
}

async function findFormat() {
  // Runs the part of YouTube's player that unscrambles addresses
  Platform.shim.eval = ({ output }) => new Function(output)();
  const listener = session && {
    cookie: session.cookies,
    user_agent: session.userAgent,
    visitor_data: session.visitorData,
    account_index: Number(session.index) || 0,
    on_behalf_of_user: session.channel ?? undefined,
    // Only the player is kept
    enable_session_cache: false,
    fetch: ask,
  };
  const youtube = await Innertube.create({ cache: new UniversalCache(true, cache), ...listener });
  const info = await youtube.music.getInfo(videoId);
  const { status, reason } = info.playability_status ?? {};
  if (status !== "OK") await finish({ unplayable: reason || "This song is not available." });
  const format = info.chooseFormat({ type: "audio", quality: "best", format: "any" });
  const { player } = youtube.session;
  const picture = findPicture(info);
  return { info, format, url: await format.decipher(player), picture, pictureUrl: await picture?.decipher(player) };
}

/** The picture that goes with the sound, if there is one: H.264 in MP4, which every video has. */
function findPicture({ streaming_data: { adaptive_formats: formats = [] } = {} }) {
  const lines = ({ width, height }) => Math.min(width, height);
  const fits = (format) => format.has_video && !format.has_audio && format.content_length && lines(format) <= MOST_LINES;
  const pictures = formats.filter((format) => fits(format) && format.mime_type.startsWith('video/mp4; codecs="avc1'));
  return pictures.sort((a, b) => lines(b) - lines(a) || b.bitrate - a.bitrate)[0];
}

/** Without a good token, only the start of a song can be had. */
async function isWhole(url, length) {
  const end = await fetch(`${url}&range=${length - 1}-${length - 1}`);
  return end.ok && (await end.bytes()).length === 1;
}

/** Ends the worker too: nothing after this happens. */
function finish(answer) {
  answerWith({ answer: JSON.parse(JSON.stringify(answer)) });
  return new Promise(() => {});
}

const finding = findFormat().catch((error) => {
  if (error.message === "This video is unavailable") return finish({ unplayable: "This song is not available." });
  throw error;
});
for (let tried = 1; ; tried++) {
  try {
    const [token, { info, format, url: bare, picture, pictureUrl }] = await Promise.all([proofOfOrigin(), finding]);
    const url = `${bare}&pot=${token}`;
    if (!await isWhole(url, format.content_length)) throw new Error("YouTube did not accept the token");
    await finish({
      url,
      mimeType: format.mime_type,
      itag: format.itag,
      contentLength: format.content_length,
      durationMs: format.approx_duration_ms,
      bitrate: format.bitrate,
      loudnessDb: format.loudness_db,
      title: info.basic_info.title,
      author: info.basic_info.author,
      video: picture && {
        url: `${pictureUrl}&pot=${token}`,
        mimeType: picture.mime_type,
        itag: picture.itag,
        contentLength: picture.content_length,
        width: picture.width,
        height: picture.height,
        fps: picture.fps,
      },
      cookies: session ? [...cookies.values()] : undefined,
    });
  } catch (error) {
    // BotGuard fails now and then, and passes with another challenge
    if (tried === TRIES) {
      answerWith({ error: `YouTube turned down ${TRIES} tries (${error.message})` });
      break;
    }
    console.error(`Try ${tried}: ${error.message}`);
  }
}
