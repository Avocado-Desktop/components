// Runs main.py in Pyodide, a Python made of WebAssembly. So Deno's limits hold for yt-dlp too: all it can do is ask the hosts
// that Deno lets it. See the README.
import { loadPyodide } from "pyodide";

const TIMEOUT = 10_000;

/** Python has no connections of its own here. */
globalThis.send = async (url, method, headers, body) => {
  const signal = AbortSignal.timeout(TIMEOUT);
  const answer = await fetch(url, { method, headers: JSON.parse(headers), body, signal });
  return [answer.status, answer.url, JSON.stringify([...answer.headers]), await answer.bytes()];
};

const request = await new Response(Deno.stdin.readable).text();
const log = (line) => console.error(line);
// Only the answer goes to stdout
const python = await loadPyodide({ stdout: log, stderr: log });
python.unpackArchive(await Deno.readFile("yt-dlp.tar.gz"), "gztar", { extractDir: "/yt-dlp" });
python.globals.set("request", request);
try {
  const answer = await python.runPythonAsync(await Deno.readTextFile("main.py"));
  await Deno.stdout.write(new TextEncoder().encode(answer));
} catch (error) {
  // The last line says what went wrong
  console.error(error.message.trim());
  Deno.exit(1);
}
Deno.exit();
