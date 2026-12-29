// The Browser tab: a page beside the conversation, for what is being built
// (localhost) or any site. A picture of it, or the errors in its console, can
// go to Claude. What the page may do is decided in the main process (web.js).

let webErros = [], webFalha = null;
// What was typed, as an address: 3000 and localhost:3000 are this Mac, the rest is https.
function enderecoWeb(t) {
  t = t.trim();
  let u = null;
  if (/^\d{2,5}$/.test(t)) u = `http://localhost:${t}`;
  else if (/^https?:\/\//i.test(t)) u = t;
  else if (/^(localhost|[\w-]+\.localhost|\[::1\]|0\.0\.0\.0|127\.[\d.]+|10\.[\d.]+|192\.168\.[\d.]+)(:\d+)?([/?#]|$)/i.test(t)) u = "http://" + t;
  else if (/^[^\s/:?#@]+\.[^\s/:?#@]+(:\d+)?([/?#]\S*)?$/.test(t)) u = "https://" + t;
  try { return u && new URL(u).href; } catch { return null; }
}
const ehLocal = (url) => { try { return /^(localhost|.+\.localhost|127\..+|\[::1\]|0\.0\.0\.0)$/.test(new URL(url).hostname); } catch { return false; } };
ABRE_GUIA.web = (foca) => abreWeb("", foca);
const webAtual = () => guias.get("web")?.corpo.querySelector("webview");
// `atras`: without bringing the tab to the front
function abreWeb(url = "", foca = true, atras = false) {
  const nova = atras && !guias.has("web"), j = atras ? guias.get("web") || criaGuia("web") : guia("web");
  if (nova) { desenhaGuias(); salvaLateral(); }
  if (!j.corpo.querySelector(".web-barra")) {
    const seta = (d) => svg(`<path d="${d}"/>`);
    j.corpo.innerHTML = `<form class="web-barra"><button type="button" class="icone" data-a="volta" title="Back (⌘ [)">${seta("m14.5 6-6 6 6 6")}</button><button type="button" class="icone" data-a="vai" title="Forward (⌘ ])">${seta("m9.5 6 6 6-6 6")}</button><button type="button" class="icone" data-a="recarrega" title="Reload (⌘ R)">${seta("M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4")}</button><input aria-label="Address" placeholder="localhost:3000 or a site" spellcheck="false" autocapitalize="off" /><button type="button" class="btn" data-a="erros" hidden></button><button type="button" class="btn" data-a="foto" title="Attaches a picture of this page to your message">Picture</button><button type="button" class="icone" data-a="fora" title="Open in your browser">${seta("M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5")}</button></form><div class="web-pagina"><p class="jl-vazio">Type an address to see a page here, like the app you are building.</p></div>`;
    const barra = j.corpo.querySelector(".web-barra"), campo = barra.querySelector("input");
    barra.onsubmit = (e) => { e.preventDefault(); const u = enderecoWeb(campo.value); if (u) { vaiWeb(u); webAtual()?.focus(); } else if (campo.value.trim()) nota("That isn't a web address. Try localhost:3000 or example.com."); };
    campo.onfocus = () => campo.select();
    barra.onclick = (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (a) ACOES_WEB[a](webAtual()); };
  }
  const alvo = url || (webAtual() ? "" : le("webUrl", ""));
  if (alvo) vaiWeb(alvo);
  if (foca && !alvo) j.corpo.querySelector("input").focus();
}
const ACOES_WEB = {
  volta: (w) => w?._pronta && w.canGoBack() && w.goBack(),
  vai: (w) => w?._pronta && w.canGoForward() && w.goForward(),
  recarrega: (w) => { if (!w?._pronta) return; if (webFalha) vaiWeb(webFalha.url); else if (w.isLoading()) w.stop(); else w.reload(); },
  fora: (w) => { const u = webFalha?.url || (w?._pronta && w.getURL()); if (u) vivo.link(u); },
  foto: async (w) => {
    const f = w?._pronta && !webFalha && (await vivo.webFoto(w.getWebContentsId()).catch(() => null));
    if (!f) { nota("There is no page to take a picture of."); return; }
    let nome = "page"; try { nome = new URL(w.getURL()).host.replace(/[^\w.-]/g, "-"); } catch {}
    anexos.push({ nome: `${nome}.${f.mime === "image/png" ? "png" : "jpg"}`, dados: f.dados, mime: f.mime, url: `data:${f.mime};base64,${f.dados}` });
    desenhaAnexos(); entrada.focus();
  },
  erros: (w) => {
    const texto = webErros.join("\n"), cerca = "`".repeat(Math.max(3, ...(texto.match(/`+/g) || []).map((x) => x.length + 1)));
    poeNaMensagem(`Errors in the console of ${w?.getURL() || "the page"}:\n${cerca}\n${texto}\n${cerca}\n`);
  },
};
function vaiWeb(url) {
  const j = guias.get("web"), pagina = j.corpo.querySelector(".web-pagina");
  let w = webAtual();
  webFalha = null; j.corpo.querySelector("input").value = url; guarda("webUrl", url);
  if (w) {
    mostraFalhaWeb();
    if (w._pronta) w.loadURL(url).catch(() => {}); else w._depois = url;   // a failure comes as did-fail-load
    return;
  }
  w = document.createElement("webview");
  w.setAttribute("partition", "persist:web"); w.setAttribute("allowpopups", "");   // popups open in this same page
  const campo = j.corpo.querySelector("input");
  w.addEventListener("did-start-navigation", (e) => { if (e.isMainFrame && !e.isInPlace) { webErros = []; webFalha = null; desenhaWeb(); mostraFalhaWeb(); } });
  for (const quando of ["did-navigate", "did-navigate-in-page"]) w.addEventListener(quando, (e) => { if (e.isMainFrame === false || webFalha) return; if (document.activeElement !== campo) campo.value = e.url; guarda("webUrl", e.url); desenhaWeb(); });
  for (const quando of ["did-start-loading", "did-stop-loading"]) w.addEventListener(quando, desenhaWeb);
  w.addEventListener("did-fail-load", (e) => { if (!e.isMainFrame || e.errorCode === -3) return; webFalha = { url: e.validatedURL || url, motivo: e.errorDescription }; mostraFalhaWeb(); desenhaWeb(); });
  w.addEventListener("render-process-gone", () => { webFalha = { url: campo.value, motivo: "the page stopped working" }; mostraFalhaWeb(); });
  w.addEventListener("console-message", (e) => { if (e.level !== 3 && e.level !== "error") return; if (webErros.length < 50) webErros.push(`${e.message.slice(0, 1500)}${e.sourceId ? ` (${e.sourceId}:${e.line})` : ""}`); desenhaWeb(); });
  // until this event a webview throws whatever it is asked: an address given before it waits here
  w.addEventListener("dom-ready", () => { w._pronta = true; const u = w._depois; w._depois = null; if (u) w.loadURL(u).catch(() => {}); });
  w.src = url;
  pagina.innerHTML = '<div class="web-falha" hidden></div>'; pagina.prepend(w);
}
function mostraFalhaWeb() {
  const el = guias.get("web")?.corpo.querySelector(".web-falha"); if (!el) return;
  el.hidden = !webFalha; if (!webFalha) return;
  let onde = webFalha.url; try { onde = new URL(webFalha.url).host; } catch {}
  el.innerHTML = `<b>${esc(onde)} didn’t open</b><p>${ehLocal(webFalha.url) && /REFUSED/.test(webFalha.motivo) ? "Nothing answers there. Is the server running?" : esc(webFalha.motivo)}</p><button class="btn">Try again</button>`;
  el.querySelector("button").onclick = () => vaiWeb(webFalha.url);
}
function desenhaWeb() {
  const j = guias.get("web"), w = webAtual(); if (!w) return;
  const b = (a) => j.corpo.querySelector(`[data-a="${a}"]`);
  let voltar = false, ir = false, lendo = false; try { voltar = w.canGoBack(); ir = w.canGoForward(); lendo = w.isLoading(); } catch {}   // not ready yet
  b("volta").disabled = !voltar; b("vai").disabled = !ir; j.corpo.querySelector(".web-barra").classList.toggle("lendo", lendo);
  b("erros").hidden = !webErros.length; b("erros").textContent = `${webErros.length} error${webErros.length > 1 ? "s" : ""}`; b("erros").title = "Adds the errors in the page's console to your message";
}
// Claude using the page (claude-web.js): the tab shows it, and the spot it
// clicked blinks. The tab comes to the front when Claude opens an address, but
// not over another tab the person is working in, nor in a panel they closed.
function claudeNaWeb(sim) {
  document.body.classList.toggle("claude-web", sim);
  const el = guias.get("web")?.corpo.querySelector(".web-pagina"); if (!el) return;
  if (sim && !el.querySelector(".web-claude")) el.insertAdjacentHTML("beforeend", '<div class="web-claude" role="status"><span>Claude is using this page</span></div>');
  if (!sim) el.querySelectorAll(".web-claude, .web-toque").forEach((x) => x.remove());
}
vivo.aoEvento((ev) => {
  if (ev.tipo === "web_abre") {
    const ocupada = lateralAberta() && guiaAtiva !== "web" && lateral.contains(document.activeElement);
    abreWeb(ev.url, false, ocupada || (!lateralAberta() && !!webAtual())); claudeNaWeb(true);
  }
  if (ev.tipo === "web_uso") {
    claudeNaWeb(true);
    const el = ev.x != null && guias.get("web")?.corpo.querySelector(".web-claude"); if (!el) return;
    const t = document.createElement("i"); t.className = "web-toque"; t.style.left = ev.x + "px"; t.style.top = ev.y + "px";
    t.onanimationend = () => t.remove(); el.after(t);
  }
  if (ev.tipo === "parado") claudeNaWeb(false);
});
// A button held down in the app's page belongs to it: the web page would take the
// mouse as it passes over and leave the panel being resized stuck.
const soltaWeb = () => { const w = webAtual(); if (w) w.style.pointerEvents = ""; };
addEventListener("pointerdown", () => { const w = webAtual(); if (w) w.style.pointerEvents = "none"; }, true);
for (const quando of ["pointerup", "pointercancel"]) addEventListener(quando, soltaWeb, true);
addEventListener("pointermove", (e) => { if (!e.buttons) soltaWeb(); }, true);
const focaEndereco = () => guias.get("web")?.corpo.querySelector("input")?.focus();
vivo.aoWeb((o) => { if (o === "endereco") focaEndereco(); else dispatchEvent(new KeyboardEvent("keydown", { ...o, cancelable: true })); });
addEventListener("keydown", (e) => {
  if (e.metaKey && !e.shiftKey && guias.get("web")?.el.contains(document.activeElement)) {
    if (e.key.toLowerCase() === "r") { e.preventDefault(); ACOES_WEB.recarrega(webAtual()); }
    if (e.key.toLowerCase() === "l") { e.preventDefault(); focaEndereco(); }
  }
});
