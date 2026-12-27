// Finds where a song on YouTube is. A request comes in on stdin, and an answer goes out on stdout: see the README.
// There are two ways. Each runs in a worker that may do only what it needs, so neither gets in the way of the other.

const YOUTUBE = ["www.youtube.com", "music.youtube.com", "*.googlevideo.com"];
const [data, shared] = Deno.args;
const WAYS = [
  {
    name: "YouTube.js",
    script: "./youtubejs.js",
    // Leaves time for the other
    until: 16_000,
    permissions: { env: true, net: [...YOUTUBE, "www.google.com"], read: [data, shared], write: [shared] },
  },
  {
    name: "yt-dlp",
    script: "./yt-dlp.js",
    // Avocado waits for 30 s in all
    until: 28_000,
    permissions: { net: YOUTUBE, read: [data, "yt-dlp.py", "yt-dlp.tar.gz"] },
  },
];

/** What a way answers, or an error that says why it doesn't. */
function ask({ script, until, permissions }, request) {
  const { promise, resolve, reject } = Promise.withResolvers();
  const worker = new Worker(new URL(script, import.meta.url), { type: "module", deno: { permissions } });
  const timer = setTimeout(() => reject(new Error("it took too long")), until - performance.now());
  worker.onmessage = ({ data: { answer, error } }) => answer ? resolve(answer) : reject(new Error(error));
  worker.onerror = (event) => {
    event.preventDefault();
    reject(new Error(event.message));
  };
  worker.postMessage({ request, shared });
  return promise.finally(() => {
    clearTimeout(timer);
    worker.terminate();
  });
}

// `only` is for trying out one of them
const { only, ...request } = await new Response(Deno.stdin.readable).json();
const problems = [];
for (const way of WAYS) {
  if (only && only !== way.name) continue;
  // yt-dlp can't act for whoever is signed in. Avocado asks again without them
  if (request.session && way.name === "yt-dlp") continue;
  try {
    const answer = await ask(way, request);
    await Deno.stdout.write(new TextEncoder().encode(JSON.stringify(answer)));
    Deno.exit();
  } catch (error) {
    problems.push(`${way.name}: ${error.message}`);
    console.error(problems.at(-1));
  }
}
// The last line is what Avocado shows
console.error(problems.join(". "));
Deno.exit(1);
