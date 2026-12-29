// What a file looks like, for its tab: Markdown laid out, tables, Word, Excel
// and PowerPoint documents, PDF, pictures, sound and video. arquivos.js opens
// the tabs. Whatever is drawn here was written by someone else: nothing of it
// may run or reach the network.

const TIPOS_VER = [
  ["md", /\.(md|markdown)$/i], ["tabela", /\.(csv|tsv)$/i], ["imagem", /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i], ["foto", /\.(heic|heif|tiff?|psd)$/i],
  ["pdf", /\.pdf$/i], ["video", /\.(mp4|m4v|mov|webm)$/i], ["audio", /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i],
  ["texto", /\.(do[ct][xm]?|rtf|odt)$/i], ["planilha", /\.xl[st][xm]?$/i], ["slides", /\.(ppt|pps|pot)[xm]?$/i], ["capa", /\.(ods|odp|pages|numbers|key)$/i],
];
// Text under one of Office's extensions: a web page, as sites export, or rich text. Any other is only text, as Graphviz's .dot.
const HTML_VER = /^\uFEFF?\s*<(!doctype html|html|head|body|meta|table|style)\b/i, RTF_VER = /^\s*\{\\rtf/;
// How to show this file, or null for plain text and for what nobody here knows.
function tipoVer(caminho, r) {
  const t = TIPOS_VER.find(([, re]) => re.test(caminho))?.[0];
  if (t === "md" && r.texto == null || t === "capa" && r.texto != null) return null;   // a .key may be Keynote's or a private key
  if (/^(texto|planilha|slides)$/.test(t) && r.texto && !HTML_VER.test(r.texto) && !RTF_VER.test(r.texto)) return null;
  return t || null;
}
const milhares = (n) => n.toLocaleString("en-US");

// ---- Markdown ---------------------------------------------------------------------------
// Files bring HTML of their own. It is read in a document apart, and only the
// tags and attributes listed here are made again in this one.
const mdArquivo = new marked.Marked({ gfm: true });
const MD_TAGS = new Set("a abbr b blockquote br code dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img input ins kbd li mark ol p pre q s samp small span strong sub summary sup table tbody td tfoot th thead tr u ul var".split(" "));
const MD_FORA = new Set("script style iframe frame object embed svg math template noscript title textarea select button audio video".split(" "));
const MD_ATRS = ["href", "alt", "title", "width", "height", "align", "colspan", "rowspan", "start", "open"];
const semCodigo = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
// A link in the file: { url } on the web, { caminho } on the disk, { ancora } in the same page.
function destinoMd(href, caminho, raiz) {
  if (href.startsWith("#")) return { ancora: semCodigo(href.slice(1)) };
  const daRaiz = href.startsWith("/") && !href.startsWith("//");
  let u; try { u = new URL(daRaiz ? "." + href : href, daRaiz ? urlArquivo(raiz) + "/" : urlArquivo(caminho)); } catch { return {}; }
  return /^https?:$/.test(u.protocol) ? { url: u.href } : u.protocol === "file:" && !u.host ? { caminho: semCodigo(u.pathname) } : {};
}
function desenhaMd(texto, caminho, raiz) {
  const sai = document.createElement("div"), slugs = new Map();
  sai.className = "corpo";
  // the properties at the top of a note or a skill
  const cabeca = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(texto);
  const html = (cabeca ? `<pre><code class="language-yaml">${esc(cabeca[1])}</code></pre>` : "") + mdArquivo.parse(cabeca ? texto.slice(cabeca[0].length) : texto);
  const refaz = (de, para) => {
    for (const n of de.childNodes) {
      if (n.nodeType === 3) { para.append(n.data); continue; }
      if (n.nodeType !== 1 || MD_FORA.has(n.localName)) continue;
      if (!MD_TAGS.has(n.localName)) { refaz(n, para); continue; }
      if (n.localName === "input" && n.type !== "checkbox") continue;
      let e = document.createElement(n.localName);
      if (n.localName === "img") {
        const src = n.getAttribute("src") || "", d = destinoMd(src, caminho, raiz);
        if (/^data:image\//i.test(src)) e.src = src;
        else if (d.caminho?.startsWith(raiz + "/")) e.src = urlArquivo(d.caminho);
        else { e = document.createElement("a"); if (d.url) e.setAttribute("href", d.url); e.textContent = n.getAttribute("alt") || "picture"; }   // on the web: not fetched just for opening the file
      } else if (n.localName === "input") { e.type = "checkbox"; e.checked = n.checked; e.disabled = true; }
      else if (n.localName === "code") { const l = /language-[\w+#.-]+/.exec(n.className); if (l) e.className = l[0]; }
      for (const a of MD_ATRS) if (n.hasAttribute(a) && !e.hasAttribute(a) && (a !== "href" || n.localName === "a")) e.setAttribute(a, n.getAttribute(a));
      // never as an id: it would answer for one of the app's own
      if (n.id || n.getAttribute("name")) e.dataset.ancora = n.id || n.getAttribute("name");
      para.append(e); refaz(n, e);
      if (/^h[1-6]$/.test(n.localName) && !e.dataset.ancora) {
        const s = n.textContent.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").replace(/\s/g, "-"), v = slugs.get(s) || 0;
        slugs.set(s, v + 1); e.dataset.ancora = v ? `${s}-${v}` : s;
      }
    }
  };
  refaz(new DOMParser().parseFromString(html, "text/html").body, sai);
  decora(sai);
  return sai;
}

// ---- tables -----------------------------------------------------------------------------
function textoDe(bytes) {
  const b = new Uint8Array(bytes), cod = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : null;
  if (cod) return new TextDecoder(cod).decode(b);
  // cut in the middle of a letter, the last one doesn't count against UTF-8
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b, { stream: true }); } catch { return new TextDecoder("windows-1252").decode(b); }
}
function lePlanilha(t, tsv) {
  t = t.replace(/^\uFEFF/, "");
  const dito = /^sep=(.)\r?\n/i.exec(t); if (dito) t = t.slice(dito[0].length);
  // the mark found as many times on each of the first lines; with ; between the columns, commas are decimals
  const topo = t.slice(0, 20000).replace(/"[^"]*"/g, "").split(/\r\n?|\n/), marcas = ["\t", ";", "|", ","];
  if (t.length > 20000 && topo.length > 1) topo.pop();
  // (a line without it is a title above the table)
  const amostra = topo.slice(0, 10).filter(Boolean), vezes = (s) => amostra.map((l) => l.split(s).length - 1).filter(Boolean), soma = (s) => vezes(s).reduce((a, b) => a + b, 0);
  const sep = dito?.[1] || (tsv ? "\t" : marcas.find((s) => { const v = vezes(s); return v.length * 2 >= amostra.length && v.length && v.every((n) => n === v[0]); }) || marcas.reduce((a, b) => (soma(b) > soma(a) ? b : a), ","));
  const linhas = []; let linha = [], campo = "", aspas = false, total = 0, celulas = 0;
  const fimLinha = () => {
    linha.push(campo); campo = "";
    // 5,000 rows or 100,000 cells: more would hold up the window
    if (linha.length > 1 || linha[0]) { total++; celulas += linha.length; if (total <= 5000 && (celulas <= 1e5 || total <= 50)) linhas.push(linha); }
    linha = [];
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) { if (c !== '"') campo += c; else if (t[i + 1] === '"') { campo += c; i++; } else aspas = false; }
    else if (c === '"' && !campo) aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; fimLinha(); }
    else campo += c;
  }
  if (campo || linha.length) fimLinha();
  return { linhas, total };
}

// ---- pages made by macOS ------------------------------------------------------------------
const LINHAS_QL = 4096;   // Quick Look stops here on each sheet, and doesn't say so
// Office's own fonts, when the Mac doesn't have them: the nearest one it has, not Times
const FONTES_VER = [["Calibri", "Carlito", "Helvetica Neue"], ["Aptos", "Helvetica Neue"], ["Segoe UI", "Helvetica Neue"], ["Cambria", "Caladea", "Georgia"]].map((l) => `@font-face{font-family:"${l[0]}";src:${l.map((f) => `local("${f}")`).join()}}`).join("");
const ESTILO_VER = {
  // it writes sizes in points without a unit, read as pixels: 4/3 gives them back
  texto: "html{background:#fff}body{margin:0;zoom:1.3333;font-family:\"Helvetica Neue\",sans-serif}td{border:1px solid #ddd}body>div{width:auto!important;max-width:560px;min-height:0!important;margin:0 auto!important;padding:20px 22px!important;box-sizing:border-box}img{max-width:100%;height:auto}",
  rico: "html{background:#fff}body{margin:0 auto;padding:26px 30px;max-width:740px;zoom:1.2}",
  planilha: "html{background:#fff}body{margin:8px;zoom:1.2}",
  slides: "body{margin:0 auto}div.slide{background-color:#fff}",
};
// The page in a frame without scripts, put in place only when it is ready.
async function quadroVer(tela, pagina, anexos, estilo, vale) {
  const f = document.createElement("iframe"), urls = new Map(), url = (chave, partes, type) => { if (!urls.has(chave)) urls.set(chave, URL.createObjectURL(new Blob(partes, { type }))); return urls.get(chave); };
  const html = pagina.replace(/<link\b[^<>]*href="(Attachment\d+\.css)"[^<>]*>/g, (_, n) => (anexos[n] ? `<style>${new TextDecoder().decode(anexos[n])}</style>` : ""))
    .replace(/(\ssrc=["']|url\(["']?)(Attachment\d+(?:\.\w+)?)/g, (tudo, antes, n) => (anexos[n] ? antes + url(n, [anexos[n]], /\.svg$/i.test(n) ? "image/svg+xml" : "") : tudo));
  f.className = "ver-quadro chegando"; f.setAttribute("sandbox", "allow-same-origin"); f.title = "Document";
  await new Promise((ok) => { f.onload = ok; f.src = url("", [html, `<style>${FONTES_VER}${ESTILO_VER[estilo]}</style>`], "text/html;charset=utf-8"); tela.append(f); });
  for (const u of urls.values()) URL.revokeObjectURL(u);
  const d = f.contentDocument, natural = estilo === "slides" && +/<meta name="viewport" content="width=(\d+)/.exec(html)?.[1];
  if (!d || !vale()) { f.remove(); return null; }
  if (natural) new ResizeObserver(() => { d.body.style.zoom = Math.min(1.5, d.documentElement.clientWidth / natural); }).observe(f);
  for (const t of ["click", "auxclick"]) d.addEventListener(t, (e) => {
    const a = e.target.closest?.("a[href], area[href]"); if (!a) return;
    e.preventDefault(); const h = a.getAttribute("href");
    if (h.startsWith("#")) (d.getElementById(semCodigo(h.slice(1))) || d.getElementsByName(semCodigo(h.slice(1)))[0])?.scrollIntoView(); else vivo.link(a.href);
  });
  d.addEventListener("submit", (e) => e.preventDefault());
  // the app's shortcuts also with the focus in here
  d.addEventListener("keydown", (e) => { if (!f.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, repeat: e.repeat, bubbles: true, cancelable: true }))) e.preventDefault(); });
  return f;
}
function trocaQuadro(tela, f) {
  const velho = tela.querySelector(".ver-quadro:not(.chegando)")?.contentWindow, x = velho?.scrollX || 0, y = velho?.scrollY || 0;
  for (const el of [...tela.children]) if (el !== f) el.remove();
  f.classList.remove("chegando"); f.contentWindow.scrollTo(x, y);
}

// ---- each kind ----------------------------------------------------------------------------
// Each one draws in `tela` and gives back { nota, aviso }: a word on how good
// the view is, and what the person must know not to be misled by it.
const poeTela = (tela, el) => { const { scrollTop, scrollLeft } = tela; tela.replaceChildren(el); tela.scrollTop = scrollTop; tela.scrollLeft = scrollLeft; };
const midiaVer = (tag, src, falha) => { const el = document.createElement(tag); if (tag !== "img") el.controls = true; el.onerror = () => { const p = document.createElement("p"); p.className = "jl-vazio"; p.textContent = falha; el.replaceWith(p); }; el.src = src; return el; };
const versaoUrl = (caminho, r) => `${urlArquivo(caminho)}?v=${r.quando}`;
async function convertido(caminho, texto) { if (HTML_VER.test(texto || "")) return { html: texto, anexos: {} }; const v = await vivo.arquivoVer(caminho).catch(erroDe); if (v.erro) throw new Error(v.erro); return v; }
const DESENHA_VER = {
  md({ tela, caminho, raiz, texto }) {
    const el = document.createElement("div"); el.className = "msg claude ver-md"; el.append(desenhaMd(texto, caminho, raiz));
    el.onclick = el.onauxclick = (e) => {
      const a = e.target.closest("a"); if (!a) return;
      e.preventDefault(); const d = destinoMd(a.getAttribute("href") || "", caminho, raiz);
      if (d.url) vivo.link(d.url); else if (d.caminho) abreArq(d.caminho);
      else if (d.ancora) [...el.querySelectorAll("[data-ancora]")].find((x) => x.dataset.ancora === d.ancora)?.scrollIntoView();
    };
    poeTela(tela, el); return {};
  },
  async tabela({ tela, caminho, texto, vale }) {
    const v = texto == null ? await convertido(caminho) : null; if (!vale()) return null;
    const { linhas, total } = lePlanilha(texto ?? textoDe(v.bytes), /\.tsv$/i.test(caminho)), el = document.createElement("table");
    const fila = (l, t) => `<tr>${l.map((c) => `<${t}>${esc(c)}</${t}>`).join("")}</tr>`;
    el.className = "ver-tabela"; el.innerHTML = linhas.length ? `<thead>${fila(linhas[0], "th")}</thead><tbody>${linhas.slice(1).map((l) => fila(l, "td")).join("")}</tbody>` : "<tbody><tr><td>This table is empty.</td></tr></tbody>";
    poeTela(tela, el);
    return { aviso: v?.parte ? `This file is large: only its first ${milhares(linhas.length)} rows are shown.` : total > linhas.length ? `Only the first ${milhares(linhas.length)} of ${milhares(total)} rows are shown.` : "" };
  },
  imagem({ tela, caminho, r, texto }) {
    const svgAberto = texto != null && /\.svg$/i.test(caminho), src = svgAberto ? URL.createObjectURL(new Blob([texto], { type: "image/svg+xml" })) : versaoUrl(caminho, r);
    const el = midiaVer("img", src, "This picture can’t be shown. It may be damaged."); el.alt = caminho.split("/").pop(); if (svgAberto) el.onload = () => URL.revokeObjectURL(src);
    poeTela(tela, el); return {};
  },
  async foto({ tela, caminho, vale }) {
    const v = await convertido(caminho); if (!vale()) return null;
    const src = URL.createObjectURL(new Blob([v.imagem])), el = midiaVer("img", src, "This picture can’t be shown."); el.alt = caminho.split("/").pop(); el.onload = () => URL.revokeObjectURL(src);
    poeTela(tela, el); return {};
  },
  async capa(o) { return (await DESENHA_VER.foto(o)) && { aviso: "This is only the small picture of the first page saved with the file. Open it to see everything." }; },
  pdf({ tela, caminho, r }) {
    // Chromium's own viewer, in a process of its own
    const f = document.createElement("iframe"); f.className = "ver-quadro"; f.title = "PDF"; f.src = versaoUrl(caminho, r) + "#navpanes=0"; tela.replaceChildren(f); return {};
  },
  video({ tela, caminho, r }) { tela.replaceChildren(midiaVer("video", versaoUrl(caminho, r), "This kind of video can’t be played here.")); return {}; },
  audio({ tela, caminho, r }) { tela.replaceChildren(midiaVer("audio", versaoUrl(caminho, r), "This kind of sound can’t be played here.")); return {}; },
  async texto({ tela, caminho, texto, vale }) {
    const v = await convertido(caminho, texto), rico = texto != null || /\.(rtf|odt)$/i.test(caminho), f = vale() && (await quadroVer(tela, v.html, v.anexos, rico ? "rico" : "texto", vale)); if (!f) return null;
    trocaQuadro(tela, f); return { nota: rico ? "Simplified view, without pictures." : "Simplified view: the layout can differ." };
  },
  async slides({ tela, caminho, texto, vale }) {
    const v = await convertido(caminho, texto), f = vale() && (await quadroVer(tela, v.html, v.anexos, "slides", vale)); if (!f) return null;
    trocaQuadro(tela, f); return { nota: "Simplified view: the layout can differ." };
  },
  async planilha({ el, tela, caminho, texto, vale }) {
    const v = await convertido(caminho, texto), barra = el.querySelector(".ver-folhas"); if (!vale()) return null;
    // with more than one sheet the page is only their tabs, moved by a script that doesn't run here
    const folhas = [...new DOMParser().parseFromString(v.html.replace(/ onload="[^"]*"/, ""), "text/html").querySelectorAll(".TabViewItem")].map((t) => ({ nome: t.textContent.trim(), html: v.anexos[t.querySelector("a")?.getAttribute("href")] })).filter((x) => x.html);
    const mostra = async (i, vale2) => {
      const f = await quadroVer(tela, folhas.length ? new TextDecoder().decode(folhas[i].html) : v.html, v.anexos, "planilha", vale2); if (!f) return null;
      if (el._folha !== folhas[i]?.nome) tela.querySelector(".ver-quadro:not(.chegando)")?.remove();   // another sheet starts at its top
      trocaQuadro(tela, f); el._folha = folhas[i]?.nome;
      barra.querySelectorAll("button").forEach((b, n) => b.setAttribute("aria-pressed", n === i));
      return { nota: "Simplified view, without charts.", aviso: [f.contentDocument.querySelectorAll("tr").length >= LINHAS_QL && `Only the first ${milhares(LINHAS_QL)} rows of this sheet are shown. Open the file to see the rest.`,
        v.semValor && "Some formulas here were never calculated and show as 0. Open the file to get their results."].filter(Boolean).join(" ") };
    };
    const antes = Math.max(0, folhas.findIndex((x) => x.nome === el._folha));
    barra.hidden = folhas.length < 2; barra.innerHTML = folhas.map((x) => `<button>${esc(x.nome)}</button>`).join("");
    let pedida = 0;
    barra.querySelectorAll("button").forEach((b, i) => (b.onclick = async () => { const n = ++pedida, r = await mostra(i, () => vale() && n === pedida); if (r) poeNota(el, r); }));
    return mostra(antes, () => vale() && !pedida);
  },
};
function poeNota(el, { nota = "", aviso = "" }) {
  const a = el.querySelector(".ver-aviso"); a.textContent = aviso; a.hidden = !aviso;
  el.querySelector(".dif-base span").textContent = nota;
}
// Draws the file in `el`, over what was there, which stays until the new one is
// ready. `vale` says whether this is still the version asked for.
async function desenhaVer(el, { tipo, r, ...o }, vale) {
  const tela = el.querySelector(".ver-tela"), diz = (t) => { const p = document.createElement("p"); p.className = "jl-vazio"; p.textContent = t; tela.replaceChildren(p); poeNota(el, {}); };
  tela.dataset.tipo = tipo || "";
  if (!tipo) { diz(r.grande ? `This file is too large to show here (${(r.grande / 1048576).toFixed(1)} MB).` : "This file isn’t text."); return; }
  if (!tela.firstChild) tela.innerHTML = '<p class="jl-vazio">Opening…</p>';
  try { const n = await DESENHA_VER[tipo]({ el, tela, r, vale, ...o }); if (n && vale()) poeNota(el, n); }
  catch (e) { if (vale()) { el.querySelector(".ver-folhas").hidden = true; diz(`Couldn’t show it: ${e.message}`); } }
}
