// Customize: everything about the look and sound of the app can be the
// person's own: backgrounds (images, GIFs, videos), colours, fonts, a sound
// for each event, background music, the app's icon and name. Settings live in
// the main process (config.visual); files are copied into the app's folder.

let VIS = {};
const visualAtual = () => VIS;
const PADRAO = {
  cores: { acento: "#d97757", texto: "", vidro: "#110f0e", opacidade: 0.52, desfoque: 10, modo: "auto" },
  fundo: { ajuste: "cover", escurecer: 0.15, desfoque: 0, somVideo: false },
  fontes: { ui: "Inter", mono: "Geist Mono", tamanho: 14, largura: 740 },
  sons: {}, volumeSons: 0.7,
  musica: { ligada: false, substitui: true, aleatoria: false, volume: 0.5 },
  vidros: VIDRO_PADRAO,
  geral: { enviar: "enter", raciocinio: true, titulo: true, reage: true, notificacoes: true, clawd: true, clawdFala: true, novidades: true, cursor: true, desempenho: "auto" },
};
const pega = (k) => k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), VIS) ?? k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), PADRAO);
const poe = (k, v) => { const ps = k.split("."), ult = ps.pop(); let o = VIS; for (const p of ps) o = o[p] ??= {}; o[ult] = v; };
// What a control in the panel reads and writes. "vidros.todas.x" is x in every
// part of the glass at once: "" when the parts differ.
const daParte = (k) => { const [a, parte, x] = k.split("."); return a !== "vidros" || parte !== "todas" ? [k] : Object.keys(VIDRO_PARTES).map((p) => `vidros.${p}.${x}`); };
const lePainel = (k) => { const vs = daParte(k).map(pega); return typeof vs[0] === "number" || vs.every((v) => v === vs[0]) ? vs[0] : ""; };
const gravaPainel = (k, v) => daParte(k).forEach((x) => poe(x, v));
let timerSalva = null;
const salva = () => { clearTimeout(timerSalva); timerSalva = setTimeout(() => vivo.visualSalvar(VIS), 250); };

// ---- applying -------------------------------------------------------------------------
// [name in the menu, CSS font-family]; names are quoted, since one with a
// digit ("Press Start 2P") is invalid bare and drops the whole declaration.
const q = (n) => `"${n}"`;
const FONTES_UI = [["Inter", q("Inter")], ["System", "-apple-system, system-ui"], ...["Poppins", "Nunito", "Space Grotesk", "DM Sans", "Lora", "Playfair Display", "Comic Neue", "VT323", "Press Start 2P", "Silkscreen", "Pixelify Sans", "Tiny5", "Jersey 10"].map((n) => [n, q(n)])];
const FONTES_MONO = ["Geist Mono", "JetBrains Mono", "Fira Code", "IBM Plex Mono", "Space Mono", "Menlo"].map((n) => [n, q(n)]);
const GOOGLE = new Set(["Silkscreen", "Pixelify Sans", "Tiny5", "Jersey 10", "Poppins", "Nunito", "Space Grotesk", "DM Sans", "Lora", "Playfair Display", "Comic Neue", "VT323", "Press Start 2P", "JetBrains Mono", "Fira Code", "IBM Plex Mono", "Space Mono"]);
const carregadas = new Set();
function carregaGoogle(nome) {
  if (!GOOGLE.has(nome) || carregadas.has(nome)) return;
  carregadas.add(nome);
  const pesos = /VT323|Press Start/.test(nome) ? "" : ":wght@400;500;600;700";
  const l = document.createElement("link"); l.rel = "stylesheet";
  l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(nome).replace(/%20/g, "+")}${pesos}&display=swap`;
  document.head.append(l);
}
const fontesArquivo = new Map();
async function carregaArquivo(item) {
  if (fontesArquivo.has(item.id)) return fontesArquivo.get(item.id);
  const familia = "Pessoal " + item.id.replace(/\W/g, "");
  try { const f = new FontFace(familia, `url("${item.url}")`); await f.load(); document.fonts.add(f); } catch { return null; }
  fontesArquivo.set(item.id, familia); return familia;
}
const rgba = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return null; const n = parseInt(m[1], 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a)).toFixed(2)})`; };
const raiz = document.documentElement.style, corpo = document.body.style;

// ---- cursor ---------------------------------------------------------------------------
// The app's own pointer: a pixel arrow in the accent colour (O outline, H light
// edge, F fill), and over anything clickable the same arrow with the Claude
// spark. Drawn as SVG and handed to the stylesheet as --cur-seta / --cur-mao.
const SETA = [
  "O", "OO", "OHO", "OHFO", "OHFFO", "OHFFFO", "OHFFFFO", "OHFFFFFO", "OHFFFFFFO", "OHFFFFFFFO",
  "OHFFFFOOOOO", "OHFOFFO", "OFO.OFFO", "OO..OFFO", "O....OFFO", ".....OOO",
];
const FAISCA = ["S.S.S", ".SSS.", "SSSSS", ".SSS.", "S.S.S"];
const MAO = SETA.map((l, y) => {
  const f = FAISCA[y - 10]; if (!f) return l;
  const linha = [...l.padEnd(16, ".")];
  [...f].forEach((c, x) => { if (c === "S") linha[11 + x] = "S"; });
  return linha.join("");
});
const pixelSvg = (linhas, cores) => {
  const w = Math.max(...linhas.map((l) => l.length)), h = linhas.length;
  let px = "";
  linhas.forEach((l, y) => [...l].forEach((c, x) => { if (cores[c]) px += `<rect x="${x}" y="${y}" width="1" height="1" fill="${cores[c]}"/>`; }));
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${px}</svg>`)}")`;
};
// any CSS colour to #rrggbb (the canvas normalises it), and a lighter mix of it
const hexDe = (cor) => { const c = document.createElement("canvas").getContext("2d"); c.fillStyle = "#d97757"; c.fillStyle = cor; return /^#[0-9a-f]{6}$/i.test(c.fillStyle) ? c.fillStyle : "#d97757"; };
const clareia = (hex, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, "0")).join("");
let cursorFeito = "";
function aplicaCursor(acento) {
  if (!acento) { cursorFeito = ""; raiz.removeProperty("--cur-seta"); raiz.removeProperty("--cur-mao"); return; }
  const f = hexDe(acento);
  if (f === cursorFeito) return;
  cursorFeito = f;
  const cores = { O: "#1a1311", F: f, H: clareia(f, 0.45), S: clareia(f, 0.15) };
  raiz.setProperty("--cur-seta", `${pixelSvg(SETA, cores)} 1 1, default`);
  raiz.setProperty("--cur-mao", `${pixelSvg(MAO, cores)} 1 1, pointer`);
}

async function aplicaVisual() {
  // colours
  const c = { ...PADRAO.cores, ...VIS.cores };
  corpo.setProperty("--accent", c.acento);
  if (c.texto) { corpo.setProperty("--ui", c.texto); corpo.setProperty("--ui-2", `color-mix(in srgb, ${c.texto} 78%, transparent)`); corpo.setProperty("--ui-dim", `color-mix(in srgb, ${c.texto} 56%, transparent)`); }
  else ["--ui", "--ui-2", "--ui-dim"].forEach((v) => corpo.removeProperty(v));
  aplicaCursor(pega("geral.cursor") && c.acento);
  if (VIS.cores && "desfoque" in VIS.cores) corpo.setProperty("--blur", c.desfoque + "px"); else corpo.removeProperty("--blur");
  aplicaDesempenho(pega("geral.desempenho"));
  forcaModo();
  // background layer
  const f = { ...PADRAO.fundo, ...VIS.fundo }, camada = $("midia").style;
  camada.setProperty("--ajuste", f.ajuste); camada.setProperty("--esc", f.escurecer); camada.setProperty("--desf", f.desfoque + "px");
  $("midia").classList.toggle("desfoca", f.desfoque > 0);
  $("midia").querySelectorAll("video").forEach((v) => (v.muted = !f.somVideo));
  // fonts
  const fo = { ...PADRAO.fontes, ...VIS.fontes };
  let ui = FONTES_UI.find(([n]) => n === fo.ui)?.[1], mono = FONTES_MONO.find(([n]) => n === fo.mono)?.[1];
  if (fo.ui?.startsWith("arquivo:") || fo.mono?.startsWith("arquivo:")) {
    const lista = await vivo.pessoalLista("fontes");
    for (const lado of ["ui", "mono"]) if (fo[lado]?.startsWith("arquivo:")) {
      const item = lista.find((x) => x.id === fo[lado].slice(8));
      const fam = item && (await carregaArquivo(item));
      if (lado === "ui") ui = fam ? `"${fam}"` : null; else mono = fam ? `"${fam}"` : null;
    }
  }
  carregaGoogle(fo.ui); carregaGoogle(fo.mono);
  raiz.setProperty("--fonte", `${ui || q("Inter")}, Inter, system-ui, sans-serif`);
  raiz.setProperty("--mono", `${mono || '"Geist Mono"'}, "Geist Mono", ui-monospace, Menlo, monospace`);
  raiz.setProperty("--tam", fo.tamanho + "px"); raiz.setProperty("--largura", fo.largura + "px");
  // name and icon in the sidebar
  const nome = (VIS.nome || "").trim() || "Claudinho";
  document.title = nome; document.querySelector(".side-topo .marca > span").textContent = nome;
  const marca = document.querySelector(".side-topo .marca");
  marca.querySelector("img.marca-img")?.remove(); marca.querySelector(".marca-svg").style.display = "";
  if (VIS.icone && VIS.iconeNaBarra) {
    const item = (await vivo.pessoalLista("icone")).find((x) => x.id === VIS.icone);
    if (item) { const img = document.createElement("img"); img.className = "marca-img"; img.src = item.url; img.alt = ""; marca.prepend(img); marca.querySelector(".marca-svg").style.display = "none"; }
  }
  // music
  musica.atualiza();
}
// Performance profiles. Automatic keeps the look and saves where nobody sees
// (30 fps when the window is not focused, lighter glass over video
// wallpapers); Light trades looks for speed.
const PERFIS = {
  maximo: { fps: 0, fpsFora: 0, dpr: 2 },
  auto: { fps: 60, fpsFora: 30, dpr: 1.5 },
  leve: { fps: 30, fpsFora: 15, dpr: 1 },
};
function aplicaDesempenho(modo) {
  const p = PERFIS[modo] || PERFIS.auto, antes = window.desempenho;
  window.desempenho = { modo, ...p };
  document.body.classList.toggle("leve", modo === "leve"); document.body.classList.toggle("maximo", modo === "maximo");
  if (!antes || antes.modo !== modo) window.mudouDesempenho?.(antes);
}
// Light or dark glass: automatic follows the background, or a light glass
// colour the person picked; they can also fix it. The glass takes that shade
// whatever its colour: the palettes are all dark, so on light glass only
// their hue is left (and a light colour goes dark the same way). Without a
// wallpaper there is nothing to follow: the window is dark unless they ask.
const luz = (hex) => (parseInt(hex.slice(1, 3), 16) * 0.299 + parseInt(hex.slice(3, 5), 16) * 0.587 + parseInt(hex.slice(5, 7), 16) * 0.114) / 255;
const escurece = (hex, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, "0")).join("");
function forcaModo() {
  const c = { ...PADRAO.cores, ...VIS.cores }, claraMesmo = luz(c.vidro) > 0.5;
  const claro = c.modo === "auto" ? document.body.classList.contains("themed") && (document.body.dataset.claro === "1" || claraMesmo) : c.modo === "claro";
  document.body.classList.toggle("light", claro);
  corpo.setProperty("--accent-2", `color-mix(in srgb, ${c.acento} 78%, ${claro ? "black" : "white"})`);
  // the Text swatch shows the colour in use until the person picks one
  const amostra = document.querySelector('[data-k="cores.texto"]');
  if (amostra && !c.texto) amostra.value = hexDe(getComputedStyle(document.body).getPropertyValue("--ui"));
  const tom = claro === claraMesmo ? c.vidro : claro ? clareia(c.vidro, 0.88) : escurece(c.vidro, 0.86);
  if (VIS.cores && ("vidro" in VIS.cores || "opacidade" in VIS.cores)) {
    corpo.setProperty("--vidro", rgba(tom, c.opacidade)); corpo.setProperty("--panel", rgba(tom, c.opacidade + 0.03));
    corpo.setProperty("--card", rgba(tom, c.opacidade + 0.06)); corpo.setProperty("--composer", rgba(tom, c.opacidade + 0.1));
  } else ["--vidro", "--panel", "--card", "--composer"].forEach((v) => corpo.removeProperty(v));
  vidros.aplica(VIS.vidros, { tom, claro, acento: hexDe(c.acento) });
}

// ---- sounds for events ------------------------------------------------------------------
const EVENTOS = [["enviar", "Message sent"], ["terminou", "Claude finished"], ["permissao", "Approval request"], ["erro", "Error"], ["clique", "Click on the wallpaper"], ["abrir", "App opened"]];
let sonsCache = [];
const urlSom = (id) => sonsCache.find((x) => x.id === id)?.url;
function tocaArquivo(url, vol) { if (!url) return false; const a = new Audio(url); a.volume = Math.max(0, Math.min(1, vol)); a.play().catch(() => {}); return true; }
// Plays the person's sound for an event; true when there was one.
function somEvento(nome) { return tocaArquivo(urlSom(VIS.sons?.[nome]), pega("volumeSons")); }
window.somEvento = somEvento;

// ---- background music -----------------------------------------------------------------
// The person's tracks, one after another (or shuffled), on top of or instead
// of the themes' own music.
const musica = (() => {
  const audio = new Audio(); let faixas = [], i = 0;
  audio.addEventListener("ended", () => proxima());
  const original = Som.tema.bind(Som); let temaPedido = null;
  Som.tema = (id, forcar) => { if (!forcar) temaPedido = id; original(substitui() ? null : forcar ? id : temaPedido, forcar); };
  const substitui = () => !!(VIS.musica?.ligada && VIS.musica?.substitui && faixas.length);
  async function carrega() { faixas = await vivo.pessoalLista("musica"); if (i >= faixas.length) i = 0; }
  function toca() {
    if (!faixas.length) return;
    const f = faixas[i]; if (audio.dataset.id !== f.id) { audio.src = f.url; audio.dataset.id = f.id; }
    audio.volume = pega("musica.volume"); audio.play().catch(() => {}); mostraFaixa();
  }
  function proxima() { if (!faixas.length) return; i = VIS.musica?.aleatoria && faixas.length > 1 ? (i + 1 + Math.floor(Math.random() * (faixas.length - 1))) % faixas.length : (i + 1) % faixas.length; toca(); }
  function mostraFaixa() {
    const el = $("somMusica"); if (!el) return;
    el.hidden = !faixas.length;
    el.querySelector("b").textContent = faixas.length ? (VIS.musica?.ligada && !audio.paused ? faixas[i].nome : "My music") : "";
    el.querySelector("small").textContent = !faixas.length ? "" : VIS.musica?.ligada ? (audio.paused ? "Paused" : `${i + 1} of ${faixas.length}`) : `${faixas.length} track${faixas.length > 1 ? "s" : ""} · off`;
    el.querySelector(".mus-tocar").innerHTML = VIS.musica?.ligada && !audio.paused ? svg('<path d="M9 6v12M15 6v12"/>') : svg('<path d="M8 5.5v13l10-6.5z"/>');
  }
  async function atualiza() {
    await carrega();
    audio.volume = pega("musica.volume");
    if (VIS.musica?.ligada && faixas.length) { if (audio.paused) toca(); } else audio.pause();
    original(substitui() ? null : temaPedido, true);
    mostraFaixa();
  }
  const tocaFaixa = (k) => { i = Math.max(0, Math.min(faixas.length - 1, k)); audio.dataset.id = ""; toca(); };
  const anterior = () => { if (faixas.length) tocaFaixa((i - 1 + faixas.length) % faixas.length); };
  audio.addEventListener("play", () => dispatchEvent(new Event("musica"))); audio.addEventListener("pause", () => dispatchEvent(new Event("musica")));
  return { atualiza, proxima, anterior, tocaFaixa, mostraFaixa, audio, get faixas() { return faixas; }, get indice() { return i; }, liga(v) { poe("musica.ligada", v); salva(); atualiza(); } };
})();
$("somMusica").querySelector(".mus-tocar").onclick = () => musica.liga(!(VIS.musica?.ligada && !musica.audio.paused));
$("somMusica").querySelector(".mus-prox").onclick = () => { if (!VIS.musica?.ligada) musica.liga(true); else musica.proxima(); };

// ---- the panel ------------------------------------------------------------------------------
const personal = $("personal"), caixaP = $("personalCaixa");
const ABAS = [["geral", "General"], ["fundo", "Background"], ["cores", "Colors"], ["fontes", "Fonts"], ["sons", "Sounds"], ["musica", "Music"], ["app", "Icon and name"]];
let abaP = "geral";
const PALETAS = [
  ["Claude", { acento: "#d97757", vidro: "#110f0e" }], ["Ocean", { acento: "#3fb6d9", vidro: "#071a24" }], ["Neon", { acento: "#ff3ea5", vidro: "#0d0618" }],
  ["Forest", { acento: "#5fb08a", vidro: "#0b1a12" }], ["Gold", { acento: "#e7b549", vidro: "#17120a" }], ["Lavender", { acento: "#a78bfa", vidro: "#130f1f" }],
  ["Blood", { acento: "#e5484d", vidro: "#1a0a0b" }], ["Mono", { acento: "#e9e6df", vidro: "#101010" }],
];
const pct = (v) => Math.round(v * 100) + "%";
const deslizante = (k, rot, min, max, passo, fmt) => `<label class="pz-linha"><span>${rot}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${passo}" /><output data-fmt="${fmt}"></output></label>`;
const segmentos = (k, rot, ops) => `<div class="pz-linha"><span>${rot}</span><div class="pz-seg" data-k="${k}">${ops.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join("")}</div></div>`;
const chaveT = (k, rot, desc = "") => `<div class="pz-linha"><span>${rot}${desc ? `<small>${desc}</small>` : ""}</span><button class="chave" role="switch" data-k="${k}"><i></i></button></div>`;
const cor = (k, rot) => `<label class="pz-linha"><span>${rot}</span><input type="color" data-k="${k}" /></label>`;
const FMT = { pct, px: (v) => v + "px", n: (v) => v };

// The look of the glass, one part of the window at a time (see vidro.js)
let parteVidro = "todas";
const opcoesDe = (o) => Object.entries(o).map(([v, [n]]) => `<option value="${v}">${n}</option>`).join("");
function painelVidro() {
  const k = `vidros.${parteVidro}.`, estilo = lePainel(k + "estilo"), liquido = !estilo || estilo.startsWith("liquido");
  const falta = !document.body.classList.contains("themed") ? "The glass shows over a wallpaper: choose one in Themes to see it." : pega("geral.desempenho") === "leve" ? "Performance is set to Light, which turns the glass off." : "";
  return `<h3 class="pz-sub">Liquid Glass</h3><p class="pz-desc">Bends the wallpaper at the edges, like real glass. Each part of the window keeps its own look.${falta ? ` <b>${falta}</b>` : ""}</p>
      <label class="pz-linha"><span>Part</span><select data-parte><option value="todas">All parts</option>${Object.entries(VIDRO_PARTES).map(([v, [n]]) => `<option value="${v}"${v === parteVidro ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <div class="vd-previa" aria-hidden="true"><i></i><i></i><i></i><div class="vd-amostra"><b>Preview</b><span>Text over this glass</span></div></div>
      <label class="pz-linha"><span>Style</span><select data-k="${k}estilo">${estilo ? "" : '<option value="" hidden>Mixed</option>'}${opcoesDe(VIDRO_ESTILOS)}</select></label>
      ${estilo === "padrao" ? "" : `${liquido ? deslizante(k + "refracao", "Refraction", 0, 1, 0.05, "pct") : ""}
      ${segmentos(k + "mostra", "Show the glass", [["sempre", "Always"], ["ativa", "In the active window"], ["nunca", "Never"]])}
      <label class="pz-linha"><span>Tint</span><select data-k="${k}tinta">${lePainel(k + "tinta") ? "" : '<option value="" hidden>Mixed</option>'}${opcoesDe(VIDRO_TINTAS)}</select></label>
      ${lePainel(k + "tinta") === "nenhuma" ? "" : `${deslizante(k + "forca", "Tint opacity", 0, 1, 0.01, "pct")}
      ${segmentos(k + "mistura", "Tint blending", [["normal", "Normal"], ["multiplica", "Multiply"]])}`}
      <div class="pz-acoes"><button class="btn" data-acao="resetVidro">${parteVidro === "todas" ? "Reset all parts" : "Reset this part"}</button></div>`}`;
}

async function desenhaAba() {
  const corpoP = caixaP.querySelector(".pz-corpo");
  caixaP.querySelectorAll(".pz-nav button").forEach((b) => b.classList.toggle("on", b.dataset.aba === abaP));
  let h = "";
  if (abaP === "geral") {
    h = `<h3>General</h3><p class="pz-desc">How Claudinho behaves.</p>
      ${segmentos("geral.enviar", "Send messages with", [["enter", "Enter"], ["ctrl", "⌘ Enter"]])}
      ${segmentos("geral.desempenho", "Performance", [["auto", "Automatic"], ["maximo", "Maximum"], ["leve", "Light"]])}
      ${chaveT("geral.raciocinio", "Show Claude's reasoning", "What it thinks before answering, in a collapsible block")}
      ${chaveT("geral.titulo", "Automatic titles", "A short title for each new conversation (uses very little of your plan)")}
      ${chaveT("geral.clawd", "Clawd in the app", "The mascot follows what Claude is doing")}
      ${chaveT("geral.cursor", "Claudinho cursor", "A little pixel arrow in the accent color, with the Claude spark over anything clickable")}
      ${chaveT("geral.clawdFala", "Clawd makes small talk", "Comments on the project, fun facts and tips from time to time")}
      ${chaveT("geral.novidades", "Claude and Anthropic news", "One quick web search a day (uses very little of your plan)")}
      ${chaveT("geral.reage", "Wallpaper reacts to Claude", "Waves and rhythm change while it thinks, works or waits for you")}
      ${chaveT("geral.notificacoes", "Notifications", "When Claude finishes or needs you while the window is in the background")}
      <h3 class="pz-sub">Account</h3>
      <div class="pz-linha"><span>Sign in with<small>Claude Code's login uses your Claude plan. An API key is billed by use on your Anthropic account.</small></span>
        <div class="pz-seg" data-conta><button data-v="login">Claude Code login</button><button data-v="chave">API key</button></div></div>
      <div class="pz-chave" hidden><input type="password" placeholder="Paste your API key (sk-ant-…)" autocomplete="off" spellcheck="false" /><button class="btn forte" data-acao="salvaChave">Save</button><button class="btn" data-acao="apagaChave">Delete</button></div>
      <p class="pz-desc fraco pz-conta-info"></p>`;
  } else if (abaP === "fundo") {
    const fundos = await vivo.pessoalLista("fundos");
    h = `<h3>Background</h3><p class="pz-desc">Use an image, a GIF or a video. The animated themes and the library are still in the theme picker.</p>
      <div class="pz-acoes"><button class="btn forte" data-acao="addFundo">Add image, GIF or video</button><button class="btn" data-acao="temas">Open themes</button></div>
      <div class="pz-grade">${fundos.map((m) => `<button class="pz-mini${exibida === "midia:" + m.id ? " on" : ""}" data-fundo="${esc(m.id)}" title="${esc(m.nome)}">${VIDEO.test(m.ext) ? `<video src="${esc(m.url)}" muted preload="metadata"></video><i>▶</i>` : `<img src="${esc(m.url)}" alt="" />`}</button>`).join("") || '<p class="pz-vazio">No backgrounds yet.</p>'}</div>
      ${segmentos("fundo.ajuste", "Sizing", [["cover", "Fill"], ["contain", "Fit"]])}
      ${deslizante("fundo.escurecer", "Darken", 0, 0.8, 0.05, "pct")}
      ${deslizante("fundo.desfoque", "Blur", 0, 24, 1, "px")}
      ${chaveT("fundo.somVideo", "Video sound", "Plays the audio when the background is a video")}`;
  } else if (abaP === "cores") {
    h = `<h3>Colors</h3><p class="pz-desc">Accent, text and the glass of the panels. Changes show right away.</p>
      <div class="pz-paletas">${PALETAS.map(([n, p]) => `<button data-paleta="${n}" title="${n}"><i style="background:${p.vidro}"><b style="background:${p.acento}"></b></i><span>${n}</span></button>`).join("")}</div>
      ${cor("cores.acento", "Accent")}${cor("cores.texto", "Text")}
      <h3 class="pz-sub">Glass</h3>
      ${cor("cores.vidro", "Glass color")}
      ${deslizante("cores.opacidade", "Glass opacity", 0.1, 0.95, 0.01, "pct")}
      ${deslizante("cores.desfoque", "Glass blur", 0, 30, 1, "px")}
      ${segmentos("cores.modo", "Light or dark glass", [["auto", "Automatic"], ["escuro", "Dark"], ["claro", "Light"]])}
      ${painelVidro()}
      <div class="pz-acoes vd-fim"><button class="btn" data-acao="resetCores">Restore colors and glass</button></div>`;
  } else if (abaP === "fontes") {
    const arquivos = await vivo.pessoalLista("fontes");
    const opcoes = (lista, atual) => lista.map(([n, css]) => `<option value="${esc(n)}" style='font-family: ${css}'${n === atual ? " selected" : ""}>${esc(n)}</option>`).join("") + arquivos.map((a) => `<option value="arquivo:${esc(a.id)}"${"arquivo:" + a.id === atual ? " selected" : ""}>${esc(a.nome)} (yours)</option>`).join("");
    h = `<h3>Fonts</h3><p class="pz-desc">The interface font, the code font, the text size and the conversation width. Web fonts load on the spot; your own (.ttf, .otf, .woff) are kept in the app.</p>
      <label class="pz-linha"><span>Interface</span><select data-k="fontes.ui">${opcoes(FONTES_UI, pega("fontes.ui"))}</select></label>
      <label class="pz-linha"><span>Code</span><select data-k="fontes.mono">${opcoes(FONTES_MONO, pega("fontes.mono"))}</select></label>
      ${deslizante("fontes.tamanho", "Text size", 12, 19, 0.5, "px")}
      ${deslizante("fontes.largura", "Conversation width", 560, 1100, 20, "px")}
      <div class="pz-amostra"><b>Claude Code works on projects.</b> <code>const theme = "yours";</code></div>
      <div class="pz-acoes"><button class="btn" data-acao="addFonte">Add font…</button></div>`;
  } else if (abaP === "sons") {
    sonsCache = await vivo.pessoalLista("sons");
    h = `<h3>Sounds</h3><p class="pz-desc">Your own sound for each thing that happens. Add files (mp3, wav, ogg) and choose where they play.</p>
      <div class="pz-acoes"><button class="btn forte" data-acao="addSom">Add sounds…</button></div>
      ${EVENTOS.map(([k, n]) => `<div class="pz-linha"><span>${n}</span><div class="pz-som"><select data-som="${k}"><option value="">None</option>${sonsCache.map((s) => `<option value="${esc(s.id)}"${VIS.sons?.[k] === s.id ? " selected" : ""}>${esc(s.nome)}</option>`).join("")}</select><button class="icone" data-testa="${k}" title="Listen">${svg('<path d="M8 5.5v13l10-6.5z"/>')}</button></div></div>`).join("")}
      ${deslizante("volumeSons", "Sound volume", 0, 1, 0.05, "pct")}
      ${sonsCache.length ? `<details class="pz-lista"><summary>Your sounds (${sonsCache.length})</summary>${sonsCache.map((s) => `<div><span>${esc(s.nome)}</span><button class="icone" data-apaga-som="${esc(s.id)}" title="Delete">${ICONE.lixo}</button></div>`).join("")}</details>` : ""}`;
  } else if (abaP === "musica") {
    const faixas = await vivo.pessoalLista("musica");
    h = `<h3>Background music</h3><p class="pz-desc">Your music playing while you work, instead of the themes' music or along with it.</p>
      <div class="pz-acoes"><button class="btn forte" data-acao="addMusica">Add music…</button></div>
      ${chaveT("musica.ligada", "Play my music")}
      ${chaveT("musica.substitui", "Replace the themes' music", "When off, both play together")}
      ${chaveT("musica.aleatoria", "Shuffle")}
      ${deslizante("musica.volume", "Volume", 0, 1, 0.05, "pct")}
      <div class="pz-faixas">${faixas.map((f, k) => `<div class="${musica.audio.dataset.id === f.id ? "on" : ""}"><button class="icone" data-faixa="${k}" title="Play">${svg('<path d="M8 5.5v13l10-6.5z"/>')}</button><span>${esc(f.nome)}</span><button class="icone" data-apaga-musica="${esc(f.id)}" title="Delete">${ICONE.lixo}</button></div>`).join("") || '<p class="pz-vazio">No music yet.</p>'}</div>`;
  } else if (abaP === "app") {
    const icones = await vivo.pessoalLista("icone"), atualIcone = icones.find((x) => x.id === VIS.icone);
    h = `<h3>Icon and name</h3><p class="pz-desc">The icon shows in the Dock while the app is open and, if you like, in the sidebar. The name goes at the top of the sidebar and in the window title.</p>
      <div class="pz-icone"><div class="pz-icone-prev"><img src="${atualIcone ? esc(atualIcone.url) : "../icone.png"}" alt="" /></div>
        <div class="pz-acoes"><button class="btn forte" data-acao="addIcone">Choose icon…</button>${VIS.icone ? '<button class="btn" data-acao="iconePadrao">Use the default</button>' : ""}</div></div>
      ${chaveT("iconeNaBarra", "Show the icon in the sidebar")}
      <label class="pz-linha"><span>App name</span><input type="text" data-k="nome" maxlength="28" placeholder="Claudinho" /></label>`;
  }
  corpoP.innerHTML = h;
  ligaControles(corpoP);
  if (abaP === "cores") { vidros.mostraPrevia(parteVidro); forcaModo(); }
  if (abaP === "geral") ligaConta(corpoP);
}
// Sign-in: Claude Code's own login, or an API key kept encrypted by the macOS Keychain
// (it never comes back to the window, only whether there is one).
async function ligaConta(r) {
  const seg = r.querySelector("[data-conta]"), caixa = r.querySelector(".pz-chave"), info = r.querySelector(".pz-conta-info"), campo = caixa.querySelector("input");
  let c = await vivo.conta();
  const mostra = () => {
    seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === c.entrar));
    caixa.hidden = c.entrar !== "chave";
    campo.placeholder = c.temChave ? "Key saved. Paste another to replace it" : "Paste your API key (sk-ant-…)";
    info.innerHTML = (c.claude ? `Claude Code found at <code>${esc(c.claude)}</code>.` : "Claude Code not found. Install it from code.claude.com and open Claudinho again.")
      + (c.entrar === "chave" && !c.temChave ? " You still need to save a key." : "");
  };
  seg.querySelectorAll("button").forEach((b) => (b.onclick = async () => { c = { ...c, ...(await vivo.contaSalvar({ entrar: b.dataset.v })) }; mostra(); }));
  ACOES.salvaChave = async () => { const v = campo.value.trim(); if (!v) return; const res = await vivo.contaSalvar({ chave: v }); campo.value = ""; if (res.erro) nota(res.erro, true); else { c = { ...c, ...res }; nota("Key saved"); } mostra(); };
  ACOES.apagaChave = async () => { c = { ...c, ...(await vivo.contaSalvar({ chave: "" })) }; campo.value = ""; mostra(); };
  r.querySelectorAll("[data-acao='salvaChave'], [data-acao='apagaChave']").forEach((b) => (b.onclick = () => ACOES[b.dataset.acao]()));
  mostra();
}

function ligaControles(r) {
  r.querySelectorAll("input[type=range][data-k]").forEach((el) => {
    const out = el.parentElement.querySelector("output"), mostra = () => (out.textContent = FMT[out.dataset.fmt](+el.value));
    el.value = lePainel(el.dataset.k); mostra();
    el.oninput = () => { gravaPainel(el.dataset.k, +el.value); mostra(); aplicaVisual(); salva(); };
  });
  r.querySelectorAll("input[type=color][data-k]").forEach((el) => {
    el.value = lePainel(el.dataset.k) || (el.dataset.k === "cores.texto" ? "#ecebe7" : "#000000");
    el.oninput = () => { gravaPainel(el.dataset.k, el.value); aplicaVisual(); salva(); };
  });
  r.querySelectorAll("input[type=text][data-k]").forEach((el) => { el.value = lePainel(el.dataset.k) || ""; el.oninput = () => { gravaPainel(el.dataset.k, el.value); aplicaVisual(); salva(); }; });
  r.querySelectorAll("select[data-k]").forEach((el) => {
    el.value = lePainel(el.dataset.k); el.onchange = () => { gravaPainel(el.dataset.k, el.value); aplicaVisual(); salva(); if (el.dataset.k.startsWith("vidros.")) desenhaAba(); };
    // the font menus show each option in its own face: fetch them the first time the menu opens
    if (el.dataset.k.startsWith("fontes.")) el.addEventListener("pointerdown", () => [...FONTES_UI, ...FONTES_MONO].forEach(([n]) => carregaGoogle(n)), { once: true });
  });
  r.querySelectorAll(".pz-seg[data-k]").forEach((el) => {
    const marca = () => el.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === String(lePainel(el.dataset.k))));
    marca(); el.querySelectorAll("button").forEach((b) => (b.onclick = () => { gravaPainel(el.dataset.k, b.dataset.v); marca(); aplicaVisual(); salva(); }));
  });
  r.querySelectorAll(".chave[data-k]").forEach((el) => {
    const marca = () => el.setAttribute("aria-checked", lePainel(el.dataset.k) ? "true" : "false");
    marca(); el.onclick = () => { gravaPainel(el.dataset.k, !lePainel(el.dataset.k)); marca(); aplicaVisual(); salva(); };
  });
  r.querySelectorAll("[data-parte]").forEach((s) => (s.onchange = () => { parteVidro = s.value; desenhaAba(); }));
  r.querySelectorAll("[data-paleta]").forEach((b) => (b.onclick = () => { const p = PALETAS.find(([n]) => n === b.dataset.paleta)[1]; VIS.cores = { ...VIS.cores, ...p }; aplicaVisual(); salva(); desenhaAba(); }));
  r.querySelectorAll("[data-fundo]").forEach((b) => (b.onclick = async () => { await aplicaChave("midia:" + b.dataset.fundo); desenhaAba(); }));
  r.querySelectorAll("[data-som]").forEach((s) => (s.onchange = () => { VIS.sons = { ...VIS.sons, [s.dataset.som]: s.value || undefined }; salva(); somEvento(s.dataset.som); }));
  r.querySelectorAll("[data-testa]").forEach((b) => (b.onclick = () => { if (!somEvento(b.dataset.testa)) nota("Choose a sound for this event first."); }));
  r.querySelectorAll("[data-apaga-som]").forEach((b) => (b.onclick = async () => { await vivo.pessoalApagar("sons", b.dataset.apagaSom); for (const k in VIS.sons) if (VIS.sons[k] === b.dataset.apagaSom) delete VIS.sons[k]; salva(); desenhaAba(); }));
  r.querySelectorAll("[data-faixa]").forEach((b) => (b.onclick = async () => { poe("musica.ligada", true); salva(); await musica.atualiza(); musica.tocaFaixa(+b.dataset.faixa); desenhaAba(); }));
  r.querySelectorAll("[data-apaga-musica]").forEach((b) => (b.onclick = async () => { if (musica.audio.dataset.id === b.dataset.apagaMusica) { musica.audio.pause(); musica.audio.removeAttribute("src"); musica.audio.dataset.id = ""; } await vivo.pessoalApagar("musica", b.dataset.apagaMusica); await musica.atualiza(); desenhaAba(); }));
  r.querySelectorAll("[data-acao]").forEach((b) => (b.onclick = () => ACOES[b.dataset.acao]()));
}
const importa = async (tipo) => { const r = await vivo.pessoalImportar(tipo); if (r.erro) nota(r.erro, true); return r.itens || []; };
const ACOES = {
  addFundo: async () => { await adicionaFundos(); desenhaAba(); },
  temas: () => { fechaPersonal(); abrePicker(); },
  resetVidro: () => { if (parteVidro === "todas") delete VIS.vidros; else delete VIS.vidros?.[parteVidro]; aplicaVisual(); salva(); desenhaAba(); },
  resetCores: () => { delete VIS.cores; delete VIS.vidros; aplicaVisual(); salva(); desenhaAba(); },
  addFonte: async () => { const it = await importa("fontes"); if (it.length) { poe("fontes.ui", "arquivo:" + it[0].id); aplicaVisual(); salva(); } desenhaAba(); },
  addSom: async () => { await importa("sons"); desenhaAba(); },
  addMusica: async () => { const it = await importa("musica"); if (it.length && !VIS.musica?.ligada) poe("musica.ligada", true); salva(); await musica.atualiza(); desenhaAba(); },
  addIcone: async () => { const it = await importa("icone"); if (it.length) { VIS.icone = it[0].id; aplicaVisual(); salva(); } desenhaAba(); },
  iconePadrao: () => { delete VIS.icone; aplicaVisual(); salva(); desenhaAba(); },
};

function abrePersonal(aba) {
  if (aba) abaP = aba;
  if (!caixaP.childElementCount) {
    caixaP.innerHTML = `<div class="pz-topo"><b>Customize</b><button class="icone" data-fecha title="Close (Esc)">${ICONE.erro}</button></div>
      <div class="pz-meio"><nav class="pz-nav">${ABAS.map(([k, n]) => `<button data-aba="${k}">${n}</button>`).join("")}<div class="pz-rodape"><button class="pz-reset">Restore everything</button></div></nav><div class="pz-corpo"></div></div>`;
    caixaP.querySelector("[data-fecha]").onclick = fechaPersonal;
    caixaP.querySelectorAll(".pz-nav [data-aba]").forEach((b) => (b.onclick = () => { abaP = b.dataset.aba; desenhaAba(); }));
    const reset = caixaP.querySelector(".pz-reset");
    reset.onclick = () => {
      if (!reset.dataset.certeza) { reset.dataset.certeza = "1"; reset.textContent = "Confirm restore"; return; }
      delete reset.dataset.certeza; reset.textContent = "Restore everything";
      VIS = {}; aplicaVisual(); salva(); desenhaAba();
    };
  }
  personal.classList.add("on"); desenhaAba();
}
function fechaPersonal() { personal.classList.remove("on"); }
personal.addEventListener("click", (e) => { if (e.target === personal) fechaPersonal(); });
$("personalBtn").onclick = () => abrePersonal();

// ---- start --------------------------------------------------------------------------------------
(async () => {
  VIS = (await vivo.visual()) || {};
  sonsCache = await vivo.pessoalLista("sons");
  await aplicaVisual();
  setTimeout(() => somEvento("abrir"), 400);
})();
