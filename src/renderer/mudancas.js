// What changed. The Changes tab shows it in two ways: what differs from the
// last commit, with the branch's pull request, and what Claude edited in this
// conversation. A click on a file opens its diff under it, and a click on a
// line of an uncommitted diff leaves a comment to send to Claude. The details
// column lists the first files and opens the tab.

let mud = null, prAtual = null, mudLida = false, lendoMud = false, mudDeNovo = 0, comentarios = [], mudModo = "git";
const mudVisivel = () => document.body.classList.contains("info-aberta") || guiaVisivel("mudancas");
const redesenhaMud = () => { if (document.body.classList.contains("info-aberta")) desenhaInfo(); desenhaMudancas(); };
async function atualizaMudancas(comPr = true, escondida = false) {
  if (!escondida && !mudVisivel()) return;
  // one at a time: what is asked for meanwhile becomes a single run after this one (2: with the pull request)
  if (lendoMud) { mudDeNovo = Math.max(mudDeNovo, comPr ? 2 : 1); return; }
  lendoMud = true;
  const pasta = $("pasta").title, r = await vivo.mudancas().catch(() => null), outra = mudDeNovo;
  lendoMud = false; mudDeNovo = 0;
  const mesma = pasta === $("pasta").title;
  if (mesma) {
    if (mud && mud.raiz !== r?.raiz) { prAtual = null; limpaDif(); }
    mud = r; mudLida = true; redesenhaMud();
  }
  if (outra || !mesma) { atualizaMudancas(comPr || outra === 2, escondida); return; }
  if (!comPr || !mud || mud !== r) return;
  const p = await vivo.pr().catch(() => null);
  if (mud?.raiz === r.raiz) { prAtual = p; redesenhaMud(); }
}
// comments belong to the project and the conversation they were written in
function limpaDif() { comentarios = []; guias.get("mudancas")?.corpo.querySelector('[data-ver="git"] .mud-lista')?.replaceChildren(); desenhaMudancas(); }
addEventListener("pasta", () => { mud = prAtual = null; mudLida = false; limpaDif(); atualizaMudancas(); });
const contaLinhas = (mais, menos) => (mais == null ? '<em class="contagem">binary</em>' : `<em class="contagem"><b>+${mais}</b><s>−${menos}</s></em>`);
const somaLinhas = (l) => (l.length ? contaLinhas(l.reduce((t, a) => t + (a.mais || 0), 0), l.reduce((t, a) => t + (a.menos || 0), 0)) : "");
const contaMud = () => somaLinhas(mud?.arquivos || []);
const linhaArq = (a) => { const partes = a.caminho.split("/"), nome = partes.pop() || a.caminho; return `<span>${esc(nome)}</span><small>${esc(a.estado || partes.join("/"))}</small>${contaLinhas(a.mais, a.menos)}`; };
const dicaArq = (a) => (a.antigo ? `${a.antigo} → ${a.caminho}` : a.caminho);
const avisoMud = () => (!mudLida ? "Reading…" : !mud ? "Not a Git repository." : mud.erro || (mud.arquivos.length ? "" : "Nothing changed since the last commit."));
function linhaPr() {
  const p = prAtual, c = p?.checks; if (!p) return "";
  const checks = [c.falhou && `${c.falhou} failed`, c.espera && `${c.espera} running`, c.ok && `${c.ok} passed`].filter(Boolean).join(", ");
  return `<button class="info-linha clicavel pr" data-pr title="${esc(p.titulo)}"><i class="${c.falhou ? "falhou" : c.espera ? "espera" : p.estado === "open" ? "ok" : ""}"></i><span>#${esc(p.numero)} ${esc(p.titulo)}</span></button><p class="pr-estado">${esc([p.estado, checks].filter(Boolean).join(" · "))}</p>`;
}

// ---- in the details column ----------------------------------------------------------------
const MUD_INFO = 12;
function secaoMudancas() {
  const arqs = mud?.arquivos || [], aviso = avisoMud(), resto = (mud?.total || 0) - MUD_INFO;
  return secao("mudancas", "Changes", contaMud(), linhaPr() + (aviso ? `<p class="info-vazio">${esc(aviso)}</p>`
    : arqs.slice(0, MUD_INFO).map((a, i) => `<button class="mud-arq clicavel" data-dif="${i}" title="${esc(dicaArq(a))}">${linhaArq(a)}</button>`).join("")
      + (resto > 0 ? `<button class="mud-arq clicavel" data-dif-todos><span>And ${resto} more file${resto > 1 ? "s" : ""}</span></button>` : "")));
}
function ligaMudancas() {
  info.querySelector("[data-pr]")?.addEventListener("click", () => vivo.link(prAtual.url));
  info.querySelector("[data-dif-todos]")?.addEventListener("click", () => { abreMudancas({ modo: "git" }); focaGuia("mudancas"); });
  info.querySelectorAll("[data-dif]").forEach((b) => (b.onclick = () => abreDif(mud.arquivos[+b.dataset.dif])));
}

// ---- the tab ------------------------------------------------------------------------------
ABRE_GUIA.mudancas = () => abreMudancas();
const abreDif = (arq) => abreMudancas({ modo: "git", arquivo: arq.caminho });
const abreAlteracoes = () => { abreMudancas({ modo: "conversa" }); focaGuia("mudancas"); };
function abreMudancas({ modo = mudModo, arquivo } = {}) {
  const j = guia("mudancas");
  if (!j.corpo.firstChild) {
    j.corpo.innerHTML = `<div class="mud-barra"><div class="mud-modos" role="group" aria-label="Which changes">${[["git", "Uncommitted"], ["conversa", "This conversation"]].map(([m, nome]) => `<button data-modo="${m}">${nome}</button>`).join("")}</div><span class="mud-conta"></span></div>
      <div class="mud-ver" data-ver="git"><div class="mud-pr"></div><div class="mud-lista"></div><p class="jl-vazio"></p></div>
      <div class="mud-ver" data-ver="conversa"><div class="mud-lista"></div><p class="jl-vazio">No files changed in this conversation yet.</p></div>
      <div class="dif-base"></div>`;
    j.espera = esperaSoltar(j.corpo, desenhaMudancas);
    j.corpo.addEventListener("click", (e) => {
      const b = e.target.closest("button"), f = e.target.closest(".mud-f");
      if (b?.dataset.modo) { mudModo = b.dataset.modo; desenhaMudancas(); } else if (b && "pr" in b.dataset) vivo.link(prAtual.url);
      else if (b?.dataset.a === "envia") enviaComentarios();
      else if (b && b === f?.firstChild) abreArqMud(f, !f.classList.contains("aberta"));
    });
  }
  mudModo = modo; desenhaMudancas(); atualizaMudancas();
  const f = arquivo && [...j.corpo.querySelectorAll('[data-ver="git"] .mud-f')].find((x) => x.dataset.c === arquivo);
  if (f) { abreArqMud(f, true); f.scrollIntoView({ block: "start" }); f.firstChild.focus({ preventScroll: true }); }
}
function desenhaMudancas() {
  const j = guias.get("mudancas"); if (!j?.corpo.firstChild || !guiaVisivel("mudancas") || j.espera()) return;
  const ver = (v) => j.corpo.querySelector(`[data-ver="${v}"]`), git = mudModo === "git";
  j.corpo.querySelectorAll("[data-modo]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.modo === mudModo));
  ver("git").hidden = !git; ver("conversa").hidden = git;
  poeHtml(j.corpo.querySelector(".mud-conta"), git ? contaMud() : desenhaConversa(ver("conversa")));
  if (git) desenhaGit(ver("git"));
  desenhaBaseDif();
}
function criaArqMud() {
  const f = document.createElement("div");
  f.className = "mud-f"; f.innerHTML = `<button class="mud-arq" aria-expanded="false"></button><div class="mud-d"></div>`;
  return f;
}
const cabecaArq = (f, dica, html) => { f.firstChild.title = dica; poeHtml(f.firstChild, svg('<path d="m10 8 4 4-4 4"/>') + html); };
function abreArqMud(f, v) {
  f.classList.toggle("aberta", v); f.firstChild.setAttribute("aria-expanded", v);
  if (!v || !f.closest('[data-ver="git"]')) return;
  if (!f._versao) f.lastChild.innerHTML = '<p class="jl-vazio">Reading…</p>';
  leDif(f);
}

// ---- uncommitted --------------------------------------------------------------------------
function desenhaGit(v) {
  const lista = v.querySelector(".mud-lista"), arqs = new Map((mud?.arquivos || []).map((a) => [a.caminho, a]));
  // a file with comments stays, also when it no longer differs: Claude may commit while they are being written
  const presos = [...[...lista.children].filter((f) => f.querySelector(".dif-escreve")).map((f) => f.dataset.c), ...comentarios.map((c) => c.caminho)];
  porChave(lista, [...new Set([...arqs.keys(), ...presos])], criaArqMud);
  for (const f of lista.children) {
    f._arq = arqs.get(f.dataset.c) || { caminho: f.dataset.c, antigo: null, mais: 0, menos: 0, estado: "no longer changed" };
    cabecaArq(f, dicaArq(f._arq), linhaArq(f._arq));
    if (f.classList.contains("aberta")) leDif(f);
  }
  poeHtml(v.querySelector(".mud-pr"), linhaPr());
  const resto = mud ? mud.total - mud.arquivos.length : 0, aviso = avisoMud() || (resto > 0 ? `And ${resto} more file${resto > 1 ? "s" : ""}.` : "");
  v.querySelector(".jl-vazio").textContent = aviso;
}
async function leDif(f) {
  if (f._lendo) { f._deNovo = true; return; }
  f._lendo = true;
  const r = await vivo.diff(f._arq.caminho, f._arq.antigo).catch((e) => ({ erro: String(e?.message || e) }));
  f._lendo = false;
  if (!f.isConnected) return;
  if (f._deNovo) { f._deNovo = false; leDif(f); return; }
  const versao = JSON.stringify(r);
  // a comment being written keeps the lines under it as they are: the new version comes when it is added or dropped
  if (f._versao === versao || f.querySelector(".dif-escreve") || guias.get("mudancas")?.espera()) return;
  const d = f.lastChild, lado = d.firstChild?.scrollLeft || 0;
  f._versao = versao; f._linhas = r.linhas || [];
  d.innerHTML = r.erro ? `<p class="jl-vazio">${esc(r.erro)}</p>` : r.binario ? '<p class="jl-vazio">This file can’t be shown as text.</p>' : !r.linhas.length ? '<p class="jl-vazio">No lines changed.</p>'
    : `<div class="diff dif-git">${r.linhas.map((l, i) => (l.s === "@" ? `<div class="l corte"><i>⋯</i><code>${esc(l.t)}</code></div>`
      : `<div class="l ${l.s === "+" ? "mais" : l.s === "-" ? "menos" : ""}" data-l="${i}"><u>${l.para ?? l.de}</u><i>${l.s === " " ? "" : l.s === "-" ? "−" : "+"}</i><code>${esc(l.t) || " "}</code></div>`)).join("")}${r.cortado ? '<div class="l corte"><i>⋯</i><code>(long diff, cut here)</code></div>' : ""}</div>`;
  d.firstChild.scrollLeft = lado;
  d.onclick = (e) => { const el = e.target.closest("[data-l]"); if (el && !String(getSelection())) comentaLinha(f, f._linhas[+el.dataset.l], el); };
  // the line of a comment may have moved since: it goes to the closest one that says the same
  const numero = (x) => { const l = f._linhas[+x.dataset.l]; return l.para ?? l.de; };
  for (const c of comentarios) if (c.caminho === f.dataset.c) {
    const el = [...d.querySelectorAll("[data-l]")].filter((x) => { const l = f._linhas[+x.dataset.l]; return l.s === c.s && l.t === c.codigo; }).sort((a, b) => Math.abs(numero(a) - c.linha) - Math.abs(numero(b) - c.linha))[0];
    if (el) { c.linha = numero(el); el.after(notaDif(c)); } else d.append(notaDif(c));
  }
}
function notaDif(c) {
  const el = document.createElement("div");
  el.className = "dif-nota"; el.innerHTML = `<span>${esc(c.texto)}</span><button class="icone" title="Remove">${ICONE.erro}</button>`;
  el.querySelector("button").onclick = () => { comentarios = comentarios.filter((x) => x !== c); el.remove(); desenhaMudancas(); };
  return el;
}
function comentaLinha(f, l, el) {
  if (el.nextElementSibling?.classList.contains("dif-escreve")) { el.nextElementSibling.querySelector("textarea").focus(); return; }
  const form = document.createElement("form");
  form.className = "dif-escreve"; form.innerHTML = '<textarea rows="2" placeholder="Comment for Claude" aria-label="Comment for Claude"></textarea><div><button type="button" class="btn" data-a="larga">Cancel</button><button class="btn forte" data-a="junta">Add comment</button></div>';
  const campo = form.querySelector("textarea");
  form.querySelector('[data-a="larga"]').onclick = () => { form.remove(); desenhaMudancas(); };
  campo.onkeydown = (e) => { if (!e.isComposing && e.key === "Enter" && e.metaKey) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = (e) => {
    e.preventDefault(); const texto = campo.value.trim(); if (!texto) return;
    const c = { caminho: f.dataset.c, s: l.s, linha: l.para ?? l.de, codigo: l.t, texto };
    comentarios.push(c); form.replaceWith(notaDif(c)); desenhaMudancas();
  };
  el.after(form); campo.focus();
}
function desenhaBaseDif() {
  const base = guias.get("mudancas")?.corpo.querySelector(":scope > .dif-base"); if (!base) return;
  const n = comentarios.length;
  base.hidden = !n && (mudModo !== "git" || !mud?.arquivos?.length);
  poeHtml(base, n ? `<span>${n} comment${n > 1 ? "s" : ""}</span><button class="btn forte" data-a="envia">Send to Claude</button>` : "<span>Open a file and click a line to comment on it.</span>");
}
function enviaComentarios() {
  const rascunho = entrada.value, texto = "Comments on the uncommitted changes:\n\n" + comentarios.map((c) => `- ${c.caminho}, ${c.s === "-" ? "removed line" : "line"} ${c.linha}: ${JSON.stringify(c.codigo.trim().slice(0, 200))}\n  ${c.texto.replace(/\n/g, "\n  ")}`).join("\n");
  comentarios = []; encolhe(); envia(texto);
  // sending clears the message box: what was being typed there comes back
  entrada.value = rascunho; ajustaAltura(); atualizaEnviar();
  guias.get("mudancas")?.corpo.querySelectorAll(".dif-nota").forEach((x) => x.remove()); desenhaMudancas();
}

// ---- this conversation ----------------------------------------------------------------------
// Each file with the edits Claude made to it, one after the other. An edit
// never changes once made, so what is already there stays as it is.
const difsAlt = new WeakMap();   // what the edit was given -> its diff
const difAlt = (card) => { if (!difsAlt.has(card._entrada)) difsAlt.set(card._entrada, diffDe(card._nome, card._entrada)); return difsAlt.get(card._entrada); };
let altN = 0;
function desenhaConversa(v) {
  const mapa = alteracoes(), lista = v.querySelector(".mud-lista"), somas = [];
  porChave(lista, [...mapa.keys()], () => { const f = criaArqMud(); if (mapa.size < 4) abreArqMud(f, true); return f; });
  for (const f of lista.children) {
    const caminho = f.dataset.c, edicoes = new Map(mapa.get(caminho).map((x) => [(x.card._alt ??= String(++altN)), x]));
    const soma = { mais: 0, menos: 0 };
    for (const { card } of edicoes.values()) { const m = difAlt(card)?.contagem.match(/\+(\d+).*?−(\d+)/); if (m) { soma.mais += +m[1]; soma.menos += +m[2]; } }
    somas.push(soma);
    cabecaArq(f, caminho, `<span>${esc(caminho.split(/[\\/]/).pop())}</span><small>${esc(caminho.split(/[\\/]/).slice(-3, -1).join("/"))}</small>${contaLinhas(soma.mais, soma.menos)}`);
    porChave(f.lastChild, [...edicoes.keys()], (c) => {
      const { card, dono } = edicoes.get(c), el = document.createElement("div");
      el.className = "mud"; el.innerHTML = `${difAlt(card)?.html || ""}<div class="mud-b"><button class="btn" data-ir>Show in conversation</button><button class="btn" data-desfaz hidden>Undo from here</button></div>`;
      el.querySelector("[data-ir]").onclick = () => { encolhe(); card.scrollIntoView({ behavior: "smooth", block: "center" }); card.classList.remove("piscando"); void card.offsetWidth; card.classList.add("piscando"); };
      el.querySelector("[data-desfaz]").onclick = () => { encolhe(); dono.scrollIntoView({ behavior: "smooth", block: "center" }); desfazDaqui(dono); };
      return el;
    });
    // the message gets what it takes to go back to it only after it is sent
    for (const el of f.lastChild.children) el.querySelector("[data-desfaz]").hidden = !edicoes.get(el.dataset.c).dono?.dataset.uuid;
  }
  v.querySelector(".jl-vazio").hidden = mapa.size > 0;
  return somaLinhas(somas);
}
vivo.aoEvento((ev) => { if (ev.tipo === "ferramenta_fim") { clearTimeout(atualizaMudancas.t); atualizaMudancas.t = setTimeout(() => atualizaMudancas(false), 700); } });
addEventListener("focus", () => atualizaMudancas(false));
