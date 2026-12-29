// The side panel: tabs on the right, like a browser's, for what used to float
// over the conversation. The + button lists what can be opened, one tab each;
// a plan or a file opens a tab that lasts until it is closed.
// The panel and the details column share the same place: one hides the other.
// A tab out of sight stays in the page, only invisible: taking a <webview>
// out would reload it, and a terminal would lose its size.

const ABRE_GUIA = {};         // id, or its beginning up to ":" -> opens the tab, building what is in it the first time; false: without taking the cursor
const abridor = (id) => ABRE_GUIA[id] || ABRE_GUIA[id.slice(0, id.indexOf(":") + 1)];
const guias = new Map();      // id -> { id, el, corpo, aba, temporaria, aoFechar }
let guiaAtiva = null;
const GUIAS = [
  ["mudancas", "Changes", svg('<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 7.5v6M9 10.5h6M9 16.5h6"/>'), "⇧ ⌘ D"],
  ["web", "Browser", svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>'), "⇧ ⌘ P"],
  ["arquivos", "Files", ICONE.pasta, "⇧ ⌘ F"],
  ["terminal", "Terminal", svg('<path d="m5 7.5 4.5 4.5L5 16.5M12.5 17H19"/>'), "⌘ J"],
  ["uso", "Usage", svg('<rect x="3" y="7" width="4" height="10" rx="1"/><rect x="10" y="7" width="4" height="10" rx="1"/><rect x="17" y="7" width="4" height="10" rx="1"/>'), ""],
  ["btw", "Side chat", svg('<path d="M4 17.5V7a2.5 2.5 0 0 1 2.5-2.5h11A2.5 2.5 0 0 1 20 7v6a2.5 2.5 0 0 1-2.5 2.5H8z"/>'), "⌘ ;"],
  ["tarefas", "Background tasks", svg('<path d="m9 6.5-5.5 5.5L9 17.5 14.5 12zM13 6.5l5.5 5.5-5.5 5.5"/>'), ""],
];
const MAIS_GUIAS = 5;         // the ones after this are apart in the menu

const LAT_MIN = 360, LAT_PADRAO = 560, CHAT_MIN = 420, LADO = 272;
const latSalva = le("lateral", null) || (() => {
  // the first time: the windows pinned by an earlier version come back as tabs
  const ids = [...fixasJ].map((id) => (id === "alteracoes" ? "mudancas" : id)).filter((id) => GUIAS.some((g) => g[0] === id));
  return { guias: ids, ativa: ids.at(-1), aberta: ids.length > 0 };
})();
for (const id of [...fixasJ]) if (id !== "player") fixasJ.delete(id);
guardaFixas();
let latLargura = +latSalva.largura || LAT_PADRAO;

const lateral = document.createElement("section");
lateral.className = "lateral"; lateral.id = "lateral"; lateral.setAttribute("aria-label", "Side panel");
lateral.innerHTML = `<div class="lat-dentro">
    <div class="lat-topo"><div class="lat-guias" role="tablist" aria-label="Open tabs"></div>
      <button class="icone" data-a="lista" title="Open tabs" hidden>${svg('<path d="m7 10 5 5 5-5"/>')}</button><button class="icone" data-a="mais" title="Open a tab">${svg('<path d="M12 5v14M5 12h14"/>')}</button><i></i>
      <button class="icone" data-a="cheia" title="Expand" aria-pressed="false">${svg('<path d="M14 4.5h5.5V10M19.5 4.5l-6 6M10 19.5H4.5V14M4.5 19.5l6-6"/>')}</button><button class="icone on" data-a="fecha" title="Hide the side panel (⌥ ⌘ B)">${svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M15 4.5v15"/>')}</button></div>
    <div class="lat-corpos"><div class="lat-vazio">${GUIAS.map(([id, nome, icone, tecla]) => `<button data-abre-guia="${id}">${icone}<span>${nome}</span>${tecla ? `<kbd>${tecla}</kbd>` : ""}</button>`).join("")}</div></div>
  </div><div class="lat-puxa" role="separator" aria-orientation="vertical" aria-label="Resize the side panel" title="Drag to resize, double-click to reset" tabindex="0"></div>`;
$("app").append(lateral);
const latGuias = lateral.querySelector(".lat-guias"), latCorpos = lateral.querySelector(".lat-corpos"), latBotao = (a) => lateral.querySelector(`.lat-topo [data-a="${a}"]`);
const botaoLateral = document.createElement("button");
botaoLateral.className = "icone"; botaoLateral.id = "lateralBtn"; botaoLateral.title = "Side panel (⌥ ⌘ B)"; botaoLateral.innerHTML = latBotao("fecha").innerHTML;
$("som").after(botaoLateral);

const lateralAberta = () => document.body.classList.contains("lat-aberta");
const guiaVisivel = (id) => lateralAberta() && guiaAtiva === id;
const salvaLateral = () => { guarda("lateral", { guias: [...guias.values()].filter((g) => !g.temporaria).map((g) => g.id), ativa: guiaAtiva, aberta: lateralAberta(), largura: latLargura }); guardaArqs(); };

// ---- tabs -------------------------------------------------------------------------------
function criaGuia(id, { titulo, icone, temporaria = false } = {}) {
  const [, nome = titulo, desenho = icone || ICONE.arquivo] = GUIAS.find((g) => g[0] === id) || [];
  const aba = document.createElement("div"), corpo = document.createElement("section");
  aba.className = "lat-guia"; aba.dataset.guia = id;
  aba.innerHTML = `<button role="tab" title="${esc(nome)}">${desenho}<span>${esc(nome)}</span></button><button class="icone fechar" title="Close tab" tabindex="-1">${ICONE.erro}</button>`;
  corpo.className = "lat-corpo"; corpo.dataset.id = id; corpo.tabIndex = -1; corpo.setAttribute("role", "tabpanel"); corpo.setAttribute("aria-label", nome);
  latGuias.append(aba); latCorpos.append(corpo);
  const g = { id, el: corpo, corpo, aba, temporaria, aoFechar: null };
  guias.set(id, g); return g;
}
// The tab with this id, in front. Whoever asks fills its body.
function guia(id, { aoFechar, ...opcoes } = {}) {
  const g = guias.get(id) || criaGuia(id, opcoes);
  if (aoFechar) g.aoFechar = aoFechar;
  guiaAtiva = id; abreLateral(); desenhaGuias(); salvaLateral();
  g.corpo._confere?.();   // its file may have changed while it was behind
  return g;
}
function abreGuia(id, foca = true) {
  const abre = abridor(id); if (abre) abre(foca, id); else guia(id);
  if (foca) focaGuia(id);
}
// The tab is the one in use, also when nothing in it takes the cursor: ⌘W closes it and not the app's window.
function focaGuia(id) { const c = guias.get(id)?.corpo; if (!c || c.contains(document.activeElement)) return; c.focus({ preventScroll: true }); c.querySelector(".ver-tela")?.focus({ preventScroll: true }); }
function desenhaGuias() {
  for (const g of guias.values()) {
    const on = g.id === guiaAtiva, b = g.aba.firstChild;
    g.aba.classList.toggle("on", on); g.corpo.classList.toggle("on", on);
    b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
  }
  lateral.classList.toggle("vazia", !guias.size);
  guias.get(guiaAtiva)?.aba.scrollIntoView({ inline: "nearest", block: "nearest" });
  latBotao("lista").hidden = latGuias.scrollWidth <= latGuias.clientWidth + 1;
}
function fechaGuia(id, foca = lateral.contains(document.activeElement)) {
  const g = guias.get(id); if (!g) return;
  const ids = [...guias.keys()], i = ids.indexOf(id);
  guias.delete(id); g.aoFechar?.(g); g.corpo.remove(); g.aba.remove();
  if (guiaAtiva === id) {
    guiaAtiva = ids[i + 1] || ids[i - 1] || null;
    if (!guiaAtiva) fechaLateral(); else if (lateralAberta()) abreGuia(guiaAtiva, false);   // with the panel closed, the next one waits to be seen
  }
  desenhaGuias(); salvaLateral();
  // the focus stays in the panel, or a second ⌘W would close the app's window
  if (foca) (lateralAberta() ? guias.get(guiaAtiva).aba.firstChild : entrada).focus();
}
latGuias.onclick = (e) => { const id = e.target.closest(".lat-guia")?.dataset.guia; if (id) e.target.closest(".fechar") ? fechaGuia(id) : abreGuia(id); };
latGuias.onauxclick = (e) => { const id = e.target.closest(".lat-guia")?.dataset.guia; if (id && e.button === 1) fechaGuia(id); };
latGuias.onkeydown = (e) => {
  const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!passo || e.metaKey || e.altKey) return;
  const ids = [...guias.keys()], id = ids[(ids.indexOf(guiaAtiva) + passo + ids.length) % ids.length];
  e.preventDefault(); abreGuia(id, false); guias.get(id).aba.firstChild.focus();
};
lateral.querySelector(".lat-vazio").onclick = (e) => { const b = e.target.closest("button"); if (b) abreGuia(b.dataset.abreGuia); };
new ResizeObserver(() => desenhaGuias()).observe(latGuias);

function menuGuias(botao, itens) {
  menu.innerHTML = itens; menu.classList.add("on");
  const r = botao.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(r.left - 40, innerWidth - menu.offsetWidth - 10)) + "px"; menu.style.top = r.bottom + 6 + "px";
  menu.querySelectorAll("[data-guia]").forEach((b) => (b.onclick = () => { fechaMenu(); abreGuia(b.dataset.guia); }));
}
latBotao("mais").onclick = (e) => {
  atualizaMudancas(false, true).then(() => { const c = menu.querySelector(".lat-conta"); if (c) c.innerHTML = contaMud(); });
  menuGuias(e.currentTarget, GUIAS.map(([id, nome, icone, tecla], i) => `${i === MAIS_GUIAS ? '<div class="menu-sep"></div>' : ""}<button class="lat-item" data-guia="${id}">${icone}<span>${nome}</span>${id === "mudancas" ? `<b class="lat-conta">${contaMud()}</b>` : ""}${tecla ? `<kbd>${tecla}</kbd>` : ""}</button>`).join(""));
};
latBotao("lista").onclick = (e) => menuGuias(e.currentTarget, [...guias.values()].map((g) => `<button class="lat-item${g.id === guiaAtiva ? " on" : ""}" data-guia="${esc(g.id)}">${g.aba.firstChild.innerHTML}</button>`).join(""));
addEventListener("blur", () => fechaMenu());   // a click inside a web page is not seen here

// ---- the panel --------------------------------------------------------------------------
function abreLateral() {
  if (lateralAberta()) return;
  document.body.classList.add("lat-aberta");
  mostraInfo(false); medeLateral();
}
function fechaLateral() {
  if (!lateralAberta()) return;
  const foca = lateral.contains(document.activeElement);
  encolhe(); document.body.classList.remove("lat-aberta"); ladoPedido = false;
  medeLateral(); mostraInfo(infoQuer); salvaLateral();
  if (foca) entrada.focus();
}
function alternaLateral() {
  if (lateralAberta()) { fechaLateral(); return; }
  abreLateral(); if (guiaAtiva) abreGuia(guiaAtiva, false); else { desenhaGuias(); salvaLateral(); }
}
botaoLateral.onclick = latBotao("fecha").onclick = alternaLateral;
// Expanded, it covers the conversation. It steps back when Claude asks for
// something or the message box gets the cursor: neither can be seen under it.
function poeCheia(v) {
  document.body.classList.toggle("lat-cheia", v);
  const b = latBotao("cheia"); b.title = v ? "Shrink" : "Expand"; b.setAttribute("aria-pressed", v); b.classList.toggle("on", v);
}
const encolhe = () => poeCheia(false);
latBotao("cheia").onclick = () => poeCheia(!document.body.classList.contains("lat-cheia"));
entrada.addEventListener("focus", encolhe);
vivo.aoEvento((ev) => { if (ev.tipo === "permissao" || ev.tipo === "pergunta") encolhe(); });

// The conversation keeps room to be read: when the three don't fit, the list
// on the left hides while the panel is open (what the person chose for it is
// kept), and then the panel narrows.
let ladoFechado = document.body.classList.contains("recolhido"), ladoPedido = false;
const cabeLateral = (comLado) => innerWidth - (comLado ? LADO : 0) - CHAT_MIN;
function medeLateral() {
  let lado = !ladoFechado;
  if (lateralAberta()) {
    if (lado && cabeLateral(true) < (ladoPedido ? LAT_MIN : latLargura)) { lado = false; ladoPedido = false; }
    document.body.style.setProperty("--lat", Math.max(LAT_MIN, Math.min(latLargura, cabeLateral(lado))) + "px");
  }
  document.body.classList.toggle("recolhido", !lado);
}
// the person opens or closes the list: opened with no room for both, the panel gives way
addEventListener("lado", (e) => {
  ladoFechado = e.detail; ladoPedido = !ladoFechado && lateralAberta();
  if (ladoPedido && cabeLateral(true) < LAT_MIN) fechaLateral(); else medeLateral();
});
const semAnimar = (faz) => { document.body.classList.add("lat-ja"); faz(); requestAnimationFrame(() => requestAnimationFrame(() => { if (!puxando) document.body.classList.remove("lat-ja"); })); };
addEventListener("resize", () => semAnimar(medeLateral));
let puxando = false;
{
  const puxa = lateral.querySelector(".lat-puxa");
  const poe = (l) => { latLargura = Math.round(Math.max(LAT_MIN, Math.min(l, cabeLateral(!document.body.classList.contains("recolhido"))))); medeLateral(); };
  puxa.onpointerdown = (e) => {
    if (e.button) return;
    puxando = true; puxa.setPointerCapture(e.pointerId); document.body.classList.add("lat-ja");
    puxa.onpointermove = (m) => poe(innerWidth - m.clientX);
  };
  puxa.onlostpointercapture = () => { puxando = false; puxa.onpointermove = null; document.body.classList.remove("lat-ja"); salvaLateral(); };
  puxa.ondblclick = () => { latLargura = LAT_PADRAO; medeLateral(); salvaLateral(); };
  puxa.onkeydown = (e) => { const d = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (d) { e.preventDefault(); poe(lateral.offsetWidth + d); salvaLateral(); } };
}

// ---- keys -------------------------------------------------------------------------------
addEventListener("keydown", (e) => {
  if (!e.metaKey || e.ctrlKey || e.isComposing) return;
  const t = e.key.toLowerCase();
  const faz = e.altKey ? e.code === "KeyB" && alternaLateral
    : e.shiftKey ? { d: () => abreGuia("mudancas"), f: () => abreGuia("arquivos"), e: () => abreGuia("arquivos"), p: () => abreGuia("web"), j: () => alternaInfo() }[t]
    : { j: alternaTerminal, ";": () => abreGuia("btw") }[t];
  if (faz) { e.preventDefault(); e.stopPropagation(); faz(); }
}, true);
// What was used last. A button that goes away when pressed leaves nothing with
// the focus, and ⌘W must still mean the tab it was in.
let usandoLateral = false;
for (const t of ["focusin", "pointerdown"]) addEventListener(t, (e) => { usandoLateral = lateral.contains(e.target); }, true);
// ⌘W: the shell or the tab being used, a floating window, otherwise the app's window
function fechaDaFrente() {
  const a = document.activeElement;   // (:focus-within misses a web page that has the focus)
  if (lateralAberta() && (a === document.body ? usandoLateral : lateral.contains(a))) {
    if (!guiaAtiva) fechaLateral(); else if (guiaAtiva === "terminal" && termAtual) fechaTerm(termAtual); else fechaGuia(guiaAtiva);
    return;
  }
  const j = [...janelinhas.values()].find((x) => x.el.classList.contains("on") && x.el.contains(a));
  if (j) j.fecha(); else window.close();
}
vivo.aoFecharFrente(fechaDaFrente);

// ---- drawing without losing anything ------------------------------------------------------
// Puts in `pai` one element for each key, in order. The ones already there
// stay as they are: open, scrolled, with what is being typed in them.
function porChave(pai, chaves, cria) {
  const ficam = new Set(chaves), velhos = new Map();
  for (const el of [...pai.children]) if (ficam.has(el.dataset.c)) velhos.set(el.dataset.c, el); else el.remove();
  chaves.forEach((c, i) => {
    const velho = velhos.get(c), el = velho || cria(c), aqui = pai.children[i] || null;
    el.dataset.c = c;
    // moveBefore: taken out and put back, it would lose the cursor and the scroll
    if (aqui !== el) velho ? pai.moveBefore(el, aqui) : pai.insertBefore(el, aqui);
  });
}
const poeHtml = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
// A redraw between pressing and releasing the mouse would replace the button
// and lose the click. The function returned says whether to wait; if it does,
// `desenha` runs after the release.
function esperaSoltar(el, desenha) {
  let apertando = false, deve = false;
  el.addEventListener("pointerdown", (e) => { apertando = e.button === 0 && !e.ctrlKey; });
  for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => { if (!apertando) return; apertando = false; if (deve) { deve = false; setTimeout(desenha); } });
  return () => { if (apertando) deve = true; return apertando; };
}

// The tabs of last time come back once every kind has said how to open itself
// and the window knows its folder: a shell started before that would be in the wrong one.
function voltaGuias() {
  for (const id of latSalva.guias || []) if (abridor(id) && !guias.has(id)) criaGuia(id);
  voltaArqs();
  guiaAtiva ??= guias.has(latSalva.ativa) ? latSalva.ativa : [...guias.keys()][0] || null;
  desenhaGuias();
  if (latSalva.aberta && !lateralAberta()) semAnimar(alternaLateral);
}
addEventListener("DOMContentLoaded", () => iniciou.then(voltaGuias, voltaGuias));
