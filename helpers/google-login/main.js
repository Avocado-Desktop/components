// Shows Google's own sign-in, and hands over the cookies that YouTube Music gets from it. See the README.
// It gets a folder for itself, which Avocado deletes afterwards. Nothing else is written to the disk.
const { app, BaseWindow, Menu, WebContentsView, session } = require("electron");

const folder = process.argv.at(-1);
const BAR = 40;
const START = "https://accounts.google.com/ServiceLogin?" + new URLSearchParams({
  service: "youtube",
  passive: "true",
  continue: "https://www.youtube.com/signin?" + new URLSearchParams({
    action_handle_signin: "true",
    app: "desktop",
    next: "https://music.youtube.com/",
  }),
});
const HOSTS = ["google.com", "youtube.com", "gstatic.com", "googleusercontent.com", "googleapis.com", "ggpht.com", "ytimg.com"];

/** Google's hosts, and those of its countries, where it also signs people in. */
function isGoogles(address) {
  const { protocol, hostname } = new URL(address);
  if (["data:", "blob:"].includes(protocol)) return true;
  const known = HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  return protocol === "https:" && (known || /^accounts\.google\.(com?\.)?[a-z]{2,3}$/.test(hostname));
}

function finish(answer) {
  process.stdout.write(`${JSON.stringify(answer)}\n`, () => app.exit());
}

/** The cookies of YouTube, once all of them are there. Those of the rest of Google stay behind. */
async function cookiesOf(browser) {
  const all = await browser.cookies.get({ domain: "youtube.com" });
  const has = (name) => all.some((cookie) => cookie.name === name);
  if (!has("LOGIN_INFO") || !has("__Secure-3PAPISID")) return null;
  return all.map(({ name, value, domain, path, expirationDate }) => ({
    name,
    value,
    domain: domain.replace(/^\./, ""),
    path,
    expires: expirationDate ? Math.floor(expirationDate) : null,
  }));
}

app.setPath("userData", folder);
app.setPath("sessionData", folder);
app.on("window-all-closed", () => finish({ cancelled: true }));
app.whenReady().then(() => {
  // On a Mac, copying and pasting depend on it
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  // Without `persist:` it is only in memory
  const browser = session.fromPartition("sign-in");
  browser.setSpellCheckerEnabled(false);
  browser.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  browser.setPermissionCheckHandler(() => false);
  browser.on("will-download", (event) => event.preventDefault());
  browser.webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: !isGoogles(url) }));

  const window = new BaseWindow({ width: 520, height: 760, title: "Sign in with Google", backgroundColor: "#030303" });
  const locked = { sandbox: true, spellcheck: false, contextIsolation: true, nodeIntegration: false, devTools: false };
  const bar = new WebContentsView({ webPreferences: { ...locked, session: session.fromPartition("bar") } });
  const page = new WebContentsView({ webPreferences: { ...locked, session: browser } });
  window.contentView.addChildView(page);
  window.contentView.addChildView(bar);
  const arrange = () => {
    const { width, height } = window.getContentBounds();
    bar.setBounds({ x: 0, y: 0, width, height: BAR });
    page.setBounds({ x: 0, y: BAR, width, height: height - BAR });
  };
  window.on("resize", arrange);
  arrange();

  // So that everybody can see that this is Google's page, and not one that looks like it
  const show = () => {
    const { host } = new URL(page.webContents.getURL() || START);
    const html = `<!doctype html><meta charset="utf-8"><style>
      body { margin: 0; height: ${BAR}px; display: flex; align-items: center; padding: 0 16px; background: #212121; color: #fff;
        font: 14px system-ui, sans-serif } span { color: #aaa }</style><span>https://</span>${host.replace(/[^\w.:-]/g, "")}`;
    bar.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  };
  const { webContents } = page;
  webContents.on("did-navigate", show);
  for (const event of ["will-navigate", "will-redirect"]) {
    webContents.on(event, (details) => {
      if (!isGoogles(details.url)) details.preventDefault();
    });
  }
  // Help pages and the like. They stay in here
  webContents.setWindowOpenHandler(({ url }) => {
    if (isGoogles(url)) webContents.loadURL(url);
    return { action: "deny" };
  });
  let done = false;
  webContents.on("did-finish-load", async () => {
    if (new URL(webContents.getURL()).host !== "music.youtube.com") return;
    // The last ones come a moment after the page
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const cookies = await cookiesOf(browser);
    if (!cookies || done) return;
    done = true;
    finish({ cookies, agent: webContents.getUserAgent() });
  });
  webContents.on("did-fail-load", (_event, code, reason, _url, isMain) => {
    // -3: another page was asked for meanwhile
    if (!isMain || code === -3) return;
    console.error(`avocado: Google’s page did not load (${reason})`);
    app.exit(1);
  });
  show();
  webContents.loadURL(START);
});
