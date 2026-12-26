// Finds where a song is, as the website does. A request comes in on stdin, and an answer goes out on stdout: see the README.
import { BotGuardClient, getChallenge } from "bgutils-js/botguard";
import { buildURL, getHeaders } from "bgutils-js/utils";
import { WebPoMinter } from "bgutils-js/webpo";
import { JSDOM } from "jsdom";
import { Innertube, Platform, UniversalCache } from "youtubei.js";

const TRIES = 3;
const REQUEST_KEY = "O43z0dpjhgX20SCx4KAo";

const [cache] = Deno.args;
const { videoId } = await new Response(Deno.stdin.readable).json();

/** YouTube sends whole songs only to those who show a token for them. BotGuard makes it, a script that looks at the page it is in. */
async function proofOfOrigin() {
  const { window } = new JSDOM("", { url: "https://www.youtube.com/" });
  for (const name of ["document", "location", "origin", "navigator"]) {
    Object.defineProperty(globalThis, name, { value: window[name], configurable: true });
  }
  Object.assign(globalThis, { window: globalThis, self: globalThis });
  // Google compares this with what the page says. If they differ, the token is worth nothing.
  const headers = { "user-agent": window.navigator.userAgent };
  const ask = (url, options) => fetch(url, { ...options, headers: { ...options.headers, ...headers } });

  const challenge = await getChallenge({ requestKey: REQUEST_KEY, fetchFunction: ask, useYouTubeAPI: true });
  new Function(challenge.interpreterJavascript.privateDoNotAccessOrElseSafeScriptWrappedValue)();
  const guard = await BotGuardClient.create({ ...challenge, globalObject: globalThis });
  const webPoSignalOutput = [];
  const report = await guard.snapshot({ webPoSignalOutput });
  const body = JSON.stringify([REQUEST_KEY, report]);
  const answer = await ask(buildURL("GenerateIT", true), { method: "POST", headers: getHeaders(), body });
  const [integrityToken] = await answer.json();
  const minter = await WebPoMinter.create({ integrityToken }, webPoSignalOutput);
  return await minter.mintAsWebsafeString(videoId);
}

async function findFormat() {
  // Runs the part of YouTube's player that unscrambles addresses
  Platform.shim.eval = ({ output }) => new Function(output)();
  const youtube = await Innertube.create({ cache: new UniversalCache(true, cache) });
  const info = await youtube.music.getInfo(videoId);
  const { status, reason } = info.playability_status ?? {};
  if (status !== "OK") finish({ unplayable: reason || "This song is not available." });
  const format = info.chooseFormat({ type: "audio", quality: "best", format: "any" });
  return { info, format, url: await format.decipher(youtube.session.player) };
}

/** Without a good token, only the start of a song can be had. */
async function isWhole(url, length) {
  const end = await fetch(`${url}&range=${length - 1}-${length - 1}`);
  return end.ok && (await end.bytes()).length === 1;
}

function finish(answer) {
  Deno.stdout.writeSync(new TextEncoder().encode(JSON.stringify(answer)));
  Deno.exit();
}

const finding = findFormat().catch((error) => {
  if (error.message === "This video is unavailable") finish({ unplayable: "This song is not available." });
  throw error;
});
for (let tried = 1; ; tried++) {
  try {
    const [token, { info, format, url: bare }] = await Promise.all([proofOfOrigin(), finding]);
    const url = `${bare}&pot=${token}`;
    if (!await isWhole(url, format.content_length)) throw new Error("YouTube did not accept the token");
    finish({
      url,
      mimeType: format.mime_type,
      itag: format.itag,
      contentLength: format.content_length,
      durationMs: format.approx_duration_ms,
      bitrate: format.bitrate,
      loudnessDb: format.loudness_db,
      title: info.basic_info.title,
      author: info.basic_info.author,
    });
  } catch (error) {
    // BotGuard fails now and then, and passes with another challenge
    if (tried === TRIES) {
      console.error(`YouTube turned down ${TRIES} tries (${error.message})`);
      Deno.exit(1);
    }
    console.error(`Try ${tried}: ${error.message}`);
  }
}
