// The Browser window's pages. They run in a <webview>: a process of their own,
// a profile apart from the app's, no preload and no Node. This file decides
// what may be loaded there; the page of the app only asks.
import { dialog, session, shell, webContents } from "electron";
import { acompanhaPagina, barraDownload } from "./claude-web.js";

const PARTICAO = "persist:web";
const podeAbrir = (url) => /^https?:\/\//i.test(url) || url === "about:blank";
let pronta = false;
function preparaSessao() {
  if (pronta) return; pronta = true;
  const s = session.fromPartition(PARTICAO), livres = new Set(["clipboard-sanitized-write"]);
  // camera, microphone, location, notifications and the rest: never
  s.setPermissionRequestHandler((_wc, permissao, responde) => responde(livres.has(permissao)));
  s.setPermissionCheckHandler((_wc, permissao) => livres.has(permissao));
  s.on("will-download", (e, _item, wc) => barraDownload(e, wc));
}

// The app's own shortcuts for its side panel (guias.js), which work from a page too.
// By character, as there, so they follow the keyboard layout; with ⌥ the character is another one.
const TECLAS_APP = new Set(["alt+KeyB", "shift+j", "shift+d", "shift+f", "shift+e", "shift+p", "j", ";"]);
const teclaApp = (t) => (t.alt ? `alt+${t.code}` : (t.shift ? "shift+" : "") + t.key.toLowerCase());
function passaTecla(win, e, t) {
  if (t.type !== "keyDown" || !t.meta || t.control || !TECLAS_APP.has(teclaApp(t))) return false;
  e.preventDefault(); win.webContents.focus(); win.webContents.send("web", { key: t.key, code: t.code, shiftKey: t.shift, altKey: t.alt, metaKey: true });
  return true;
}

// The app's window stays on the app, and the frames that show the project's
// files (ver.js) on the file. A link in a PDF would otherwise take the whole
// window, preload included; it opens in the person's own browser, asking first,
// as a PDF can follow one by itself. Chromium draws the PDF, and there the
// app's page sees no keys: its shortcuts are passed on.
export function protegeQuadros(win) {
  const wc = win.webContents; let perguntando = false;
  wc.on("will-frame-navigate", (e) => {
    if (e.isMainFrame ? new URL(e.url).pathname === new URL(wc.getURL()).pathname && /^file:/.test(e.url) : /^(blob|chrome-extension|about):/i.test(e.url) || /^file:[^?#]*\.pdf([?#]|$)/i.test(e.url)) return;
    e.preventDefault(); if (perguntando || !/^https?:/i.test(e.url)) return;
    const { url } = e; perguntando = true; console.log("[link]", url);
    dialog.showMessageBox(win, { message: "Open this link in your browser?", detail: url.length > 300 ? url.slice(0, 300) + "…" : url, buttons: ["Open", "Cancel"], defaultId: 1, cancelId: 1 })
      .then(({ response }) => { if (response === 0) shell.openExternal(url); }).finally(() => { perguntando = false; });
  });
  wc.on("before-input-event", (e, t) => { if (/^chrome-extension:|\.pdf([?#]|$)/i.test(wc.focusedFrame?.url || "")) passaTecla(win, e, t); });
}

export function protegeWeb(win) {
  win.webContents.on("will-attach-webview", (e, prefs, params) => {
    if (params.partition !== PARTICAO || !podeAbrir(params.src || "about:blank")) { e.preventDefault(); return; }
    preparaSessao();
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, allowRunningInsecureContent: false, webviewTag: false, plugins: false, experimentalFeatures: false });
  });
  win.webContents.on("did-attach-webview", (_e, wc) => {
    acompanhaPagina(wc);
    for (const quando of ["will-navigate", "will-redirect"]) wc.on(quando, (e) => { if (e.isMainFrame !== false && !podeAbrir(e.url)) e.preventDefault(); });
    // a link to a new window opens in this one
    wc.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) wc.loadURL(url).catch(() => {}); return { action: "deny" }; });
    wc.on("will-prevent-unload", (e) => e.preventDefault());
    // the keys of a browser, which the app's page doesn't get while this one has the focus
    wc.on("before-input-event", (e, t) => {
      if (passaTecla(win, e, t)) return;
      if (t.type !== "keyDown" || !t.meta || t.shift || t.alt || t.control) return;
      const h = wc.navigationHistory, faz = { r: () => wc.reload(), l: () => { win.webContents.focus(); win.webContents.send("web", "endereco"); }, "[": () => h.canGoBack() && h.goBack(), "]": () => h.canGoForward() && h.goForward() }[t.key.toLowerCase()];
      if (faz) { e.preventDefault(); faz(); }
    });
  });
}

// A picture of the page, only for a <webview> of the window that asks.
export async function fotoWeb(dona, id) {
  const wc = webContents.fromId(Number(id));
  if (!wc || wc.hostWebContents !== dona) return null;
  const img = await wc.capturePage();
  if (img.isEmpty()) return null;
  const png = img.toPNG();
  return png.length < 4_500_000 ? { mime: "image/png", dados: png.toString("base64") } : { mime: "image/jpeg", dados: img.toJPEG(80).toString("base64") };
}
