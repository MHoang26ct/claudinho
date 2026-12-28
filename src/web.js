// The Browser window's pages. They run in a <webview>: a process of their own,
// a profile apart from the app's, no preload and no Node. This file decides
// what may be loaded there; the page of the app only asks.
import { session, webContents } from "electron";

const PARTICAO = "persist:web";
const podeAbrir = (url) => /^https?:\/\//i.test(url) || url === "about:blank";
let pronta = false;
function preparaSessao() {
  if (pronta) return; pronta = true;
  const s = session.fromPartition(PARTICAO), livres = new Set(["clipboard-sanitized-write"]);
  // camera, microphone, location, notifications and the rest: never
  s.setPermissionRequestHandler((_wc, permissao, responde) => responde(livres.has(permissao)));
  s.setPermissionCheckHandler((_wc, permissao) => livres.has(permissao));
}

export function protegeWeb(win) {
  win.webContents.on("will-attach-webview", (e, prefs, params) => {
    if (params.partition !== PARTICAO || !podeAbrir(params.src || "about:blank")) { e.preventDefault(); return; }
    preparaSessao();
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, allowRunningInsecureContent: false, webviewTag: false, plugins: false, experimentalFeatures: false });
  });
  win.webContents.on("did-attach-webview", (_e, wc) => {
    for (const quando of ["will-navigate", "will-redirect"]) wc.on(quando, (e) => { if (e.isMainFrame !== false && !podeAbrir(e.url)) e.preventDefault(); });
    // a link to a new window opens in this one
    wc.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) wc.loadURL(url).catch(() => {}); return { action: "deny" }; });
    wc.on("will-prevent-unload", (e) => e.preventDefault());
    // the keys of a browser, which the app's page doesn't get while this one has the focus
    wc.on("before-input-event", (e, t) => {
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
