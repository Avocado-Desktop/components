// Finds where a song is with yt-dlp, in Pyodide, a Python made of WebAssembly. So Deno's limits hold for yt-dlp too: all it can
// do is ask the hosts that Deno lets it. A worker of main.js.
import { loadPyodide } from "pyodide";

const TIMEOUT = 10_000;

/** Python has no connections of its own here. */
globalThis.send = async (url, method, headers, body) => {
  const signal = AbortSignal.timeout(TIMEOUT);
  const answer = await fetch(url, { method, headers: JSON.parse(headers), body, signal });
  return [answer.status, answer.url, JSON.stringify([...answer.headers]), await answer.bytes()];
};

self.onmessage = async ({ data: { request } }) => {
  try {
    const log = (line) => console.error(line);
    const python = await loadPyodide({ stdout: log, stderr: log });
    python.unpackArchive(await Deno.readFile("yt-dlp.tar.gz"), "gztar", { extractDir: "/yt-dlp" });
    python.globals.set("request", JSON.stringify(request));
    self.postMessage({ answer: JSON.parse(await python.runPythonAsync(await Deno.readTextFile("yt-dlp.py"))) });
  } catch (error) {
    // The last line says what went wrong
    self.postMessage({ error: error.message.trim().split("\n").at(-1) });
  }
};
