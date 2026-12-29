// The project's files: a tab with the tree and a search by name, and a tab for
// each file opened. The editor is also the one the Memory section opens.

// Drafts not saved yet, by full path, with the version each one started from.
// They last until the app quits, also with the tab closed.
const rascunhos = new Map();
const erroDe = (e) => ({ erro: String(e?.message || e) });
// A text field only holds LF. Back in the file each line keeps the ending it had, and
// new ones get the most common: a file that mixes them changes only where it was edited.
function comQuebras(cru, texto) {
  const partes = cru.split(/(\r\n?|\n)/), velhas = partes.filter((_, i) => i % 2 === 0), fins = partes.filter((_, i) => i % 2), novas = texto.split("\n");
  const conta = (f) => fins.filter((x) => x === f).length, padrao = ["\n", "\r\n", "\r"].reduce((a, b) => (conta(b) > conta(a) ? b : a));
  if (conta(padrao) === fins.length) return novas.join(padrao);
  const max = Math.min(velhas.length, novas.length); let ini = 0, fim = 0;
  while (ini < max && velhas[ini] === novas[ini]) ini++;
  while (fim < max - ini && velhas.at(-1 - fim) === novas.at(-1 - fim)) fim++;
  // between the two equal ends: a line still there keeps its ending, an edited one takes that of the line it replaces
  const ateV = velhas.length - fim, ateN = novas.length - fim, resta = new Map();
  for (const l of novas.slice(ini, ateN)) resta.set(l, (resta.get(l) || 0) + 1);
  let v = ini;
  const meio = (l) => {
    resta.set(l, resta.get(l) - 1);
    let k = v; while (k < ateV && velhas[k] !== l && k < v + 500) k++;
    if (k < ateV && velhas[k] === l) { v = k + 1; return fins[k]; }
    return v < ateV && !resta.get(velhas[v]) ? fins[v++] : null;
  };
  return novas.map((l, i) => { const f = i < ini ? fins[i] : i < ateN ? meio(l) : fins[i - ateN + ateV]; return i === novas.length - 1 ? l : l + (f ?? padrao); }).join("");
}
function montaEditor(el, { caminho, r, rodape = "", ler, salvar, aoMudar }) {
  const nome = caminho.split("/").pop(), soLF = (t) => t.replace(/\r\n?/g, "\n");
  let cru = r.texto, quando = r.quando, noDisco = soLF(cru);
  const rasc = rascunhos.get(caminho);
  let base = rasc?.base ?? noDisco;
  el.classList.add("mem"); el.innerHTML = `<small title="${esc(caminho)}">${esc(caminho)}</small><p class="mem-aviso" hidden>This file changed on disk after you started this draft. Saving replaces the new version. <button class="btn" data-a="disco">Use the version on disk</button></p><textarea class="mem-texto" spellcheck="false" aria-label="${esc(nome)}"></textarea><div class="dif-base"><span>${esc(rodape)}</span><button class="btn" data-a="anexa">Attach</button><button class="btn" data-a="mostra">Show in Finder</button><button class="btn forte" data-a="salva">Save</button></div>`;
  const campo = el.querySelector("textarea"), aviso = el.querySelector(".mem-aviso"), acao = (a, faz) => (el.querySelector(`[data-a="${a}"]`).onclick = faz);
  const atualiza = () => {
    const tinha = rascunhos.has(caminho);
    if (campo.value === noDisco) { base = noDisco; rascunhos.delete(caminho); } else rascunhos.set(caminho, { texto: campo.value, base });
    aviso.hidden = base === noDisco;
    if (tinha !== rascunhos.has(caminho)) aoMudar?.();
  };
  const poe = (t) => { const { scrollTop, selectionStart } = campo; campo.value = t; campo.setSelectionRange(selectionStart, selectionStart); campo.scrollTop = scrollTop; };
  // the file may change while it is open here, mostly by Claude: with nothing typed the new version shows, with a draft it is only announced
  const confere = async (lido) => {
    const n = lido || (await ler().catch(erroDe));
    if (n.texto == null || n.quando === quando || !campo.isConnected) return;
    const limpo = campo.value === noDisco;
    cru = n.texto; quando = n.quando; noDisco = soLF(cru);
    if (limpo) poe(noDisco);
    atualiza();
  };
  const salva = async () => {
    const texto = campo.value, novo = texto === noDisco ? cru : comQuebras(cru, texto), s = await salvar(novo, quando).catch(erroDe);
    if (s.erro) { nota(`Not saved: ${s.erro}`, true); if (s.mudou) confere(); return; }
    cru = novo; quando = s.quando; base = noDisco = texto; atualiza();
    nota(`Saved ${nome}.`); atualizaInfo();
  };
  campo.value = rasc?.texto ?? noDisco; campo.setSelectionRange(0, 0); atualiza();
  campo.oninput = atualiza;
  campo.onkeydown = (e) => {
    if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === "s") { e.preventDefault(); salva(); }
    // Tab indents the way the file does; ⌃Tab and ⇧Tab still leave the field
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.isComposing) { e.preventDefault(); document.execCommand("insertText", false, /^\t/m.test(noDisco) ? "\t" : /^( {2}|( {4}))\S/m.exec(noDisco)?.[1] || "  "); }
  };
  acao("disco", () => { poe(noDisco); atualiza(); });
  acao("anexa", () => { anexaCaminho(caminho); desenhaAnexos(); entrada.focus(); });
  acao("mostra", () => vivo.abrirArquivo(caminho, true));
  acao("salva", salva);
  el._confere = confere;
}

const arqAbertas = new Set([""]), arqPastas = new Map();   // folders open in the tree, and what each one holds
const arqReal = new Map();   // path in the tree -> full path on disk, for the files opened
let arqBusca = "", arqAchados = null, arqPedido = 0;
ABRE_GUIA.arquivos = (foca) => abreArquivos(foca);
const guiaArq = () => { const j = guias.get("arquivos"); return j?.corpo.firstChild ? j : null; };   // only once it has been opened
function abreArquivos(foca = true) {
  const j = guia("arquivos");
  if (!j.corpo.firstChild) {
    j.corpo.innerHTML = '<input placeholder="Find a file by name" aria-label="Find a file by name" spellcheck="false" /><div class="arq-arvore"></div>';
    const busca = j.corpo.querySelector("input");
    busca.value = arqBusca;
    busca.oninput = () => { arqBusca = busca.value.trim(); clearTimeout(busca.t); busca.t = setTimeout(buscaArq, 150); };
    busca.onkeydown = (e) => { if (e.isComposing) return; if (e.key === "Enter" && arqAchados?.length) abreArq(arqAchados[0]); if (e.key === "Escape" && busca.value) { e.stopPropagation(); busca.value = arqBusca = ""; buscaArq(); } };
    j.corpo.querySelector(".arq-arvore").onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.arq != null) { abreArq(b.dataset.arq); return; }
      const d = b.dataset.dir;
      if (arqAbertas.delete(d)) desenhaArvore(); else { arqAbertas.add(d); lePasta(d).then(desenhaArvore); }
    };
  }
  releArquivos(); if (foca) j.corpo.querySelector("input").focus();
}
async function lePasta(d) { const pasta = $("pasta").title, r = await vivo.pastaLista(d).catch(erroDe); if (pasta === $("pasta").title) arqPastas.set(d, r); }
async function buscaArq() {
  const n = ++arqPedido, achados = arqBusca ? await vivo.arquivoBusca(arqBusca).catch(() => []) : null;
  if (n === arqPedido) { arqAchados = achados; desenhaArvore(); }
}
async function releArquivos() {
  if (!guiaVisivel("arquivos")) return;   // read again when it comes to the front
  await Promise.all([...arqAbertas].map(lePasta)); if (arqBusca) await buscaArq();
  desenhaArvore();
}
function desenhaArvore() {
  const el = guiaArq()?.corpo.querySelector(".arq-arvore"); if (!el) return;
  const raiz = $("pasta").title.replace(/\/$/, ""), seta = svg('<path d="m10 8 4 4-4 4"/>');
  const linha = (c, nome, n, extra = "") => { const real = arqReal.get(c) || raiz + "/" + c; return `<button data-arq="${esc(c)}" style="--n:${n}" class="${[guias.has("arq:" + real) && "on", rascunhos.has(real) && "rasc"].filter(Boolean).join(" ")}" title="${esc(c)}">${ICONE.arquivo}<span>${esc(nome)}</span>${extra}</button>`; };
  const pasta = (d, n) => {
    const r = arqPastas.get(d); if (!r) return "";
    if (r.erro) return `<p class="jl-vazio">Couldn’t read this folder: ${esc(r.erro)}</p>`;
    if (!r.itens.length) return d ? "" : '<p class="jl-vazio">This folder is empty.</p>';
    return r.itens.map((x) => { const c = d ? `${d}/${x.nome}` : x.nome; return x.pasta ? `<button data-dir="${esc(c)}" style="--n:${n}" class="${arqAbertas.has(c) ? "aberta" : ""}" aria-expanded="${arqAbertas.has(c)}" title="${esc(c)}">${seta}<span>${esc(x.nome)}</span></button>${arqAbertas.has(c) ? pasta(c, n + 1) : ""}` : linha(c, x.nome, n); }).join("")
      + (r.total > r.itens.length ? `<p class="jl-vazio">And ${r.total - r.itens.length} more. Search to find them.</p>` : "");
  };
  const { scrollTop } = el;
  el.innerHTML = arqAchados ? arqAchados.map((c) => linha(c, c.split("/").pop(), 0, `<small>${esc(c.split("/").slice(0, -1).join("/"))}</small>`)).join("") || '<p class="jl-vazio">No file with that name.</p>' : pasta("", 0);
  el.scrollTop = scrollTop;
}

// ---- one tab for each file ----------------------------------------------------------------
// Its id is "arq:" and the full path on disk, so a file never has two.
let arqPasta = null;   // the folder the tabs belong to; null until the ones of last time are back
const caminhosArq = () => [...guias.keys()].filter((id) => id.startsWith("arq:")).map((id) => id.slice(4));
const fechouArq = (g) => { g.corpo.querySelectorAll("video, audio").forEach((m) => m.pause()); marcaArqs(); };   // out of the page they would go on playing
const opcoesArq = (caminho) => ({ titulo: caminho.split("/").pop(), temporaria: true, aoFechar: fechouArq });
ABRE_GUIA["arq:"] = (_foca, id) => { const j = guia(id, opcoesArq(id.slice(4))); if (!j.corpo._feito) montaArq(j); };
// Opens a file of the project, by its path in it or the full one. `foraAbre`: one outside the project opens in its own app.
async function abreArq(rel, foraAbre = false) {
  const pasta = arqPasta, n = ++abreArq.vez, r = await vivo.arquivoLer(rel).catch(erroDe);
  if (pasta !== arqPasta || n !== abreArq.vez) return;   // the project changed meanwhile, or another file was asked for
  if (!r.caminho) { if (r.fora && foraAbre) vivo.abrirArquivo(rel); else nota(`Couldn’t open ${rel.split("/").pop()}: ${r.erro}`, true); return; }
  arqReal.set(rel, r.caminho);
  const id = "arq:" + r.caminho, j = guia(id, opcoesArq(r.caminho));
  if (!j.corpo._feito) montaArq(j, r);
  marcaArqs(); focaGuia(id);
}
abreArq.vez = 0;
// Names that repeat get as much of the folder as tells them apart; a dot marks a draft.
function marcaArqs() {
  const l = caminhosArq(), fim = (c, n) => c.split("/").slice(-n).join("/");
  for (const c of l) {
    const { aba } = guias.get("arq:" + c), b = aba.firstChild;
    let n = 1; while (l.some((o) => o !== c && fim(o, n) === fim(c, n))) n++;
    b.title = c; b.lastElementChild.textContent = fim(c, n); aba.classList.toggle("rasc", rascunhos.has(c));
  }
  desenhaArvore();
}
const soVer = (caminho, texto) => /\.(rtf|pdf)$/i.test(caminho) || RTF_VER.test(texto) && /\.do[ct]$/i.test(caminho);   // text inside, but not for a person to edit
async function montaArq(j, r) {
  const caminho = j.id.slice(4), c = j.corpo;
  r ??= await vivo.arquivoLer(caminho).catch(erroDe);
  if (guias.get(j.id) !== j || c._feito) return;
  if (!r.caminho) { c.innerHTML = `<p class="jl-vazio">Couldn’t open it: ${esc(r.erro)}</p>`; return; }   // tried again when the tab comes back to the front
  c._feito = true;
  c.innerHTML = `<div class="arq-cab"><small title="${esc(caminho)}">${esc(caminho.slice(r.raiz.length + 1))}</small><div class="mud-modos" role="group" aria-label="How to show the file"><button data-modo="ver">Preview</button><button data-modo="edita">Edit</button></div></div>
    <div class="arq-edita" hidden></div><div class="arq-visao" hidden><p class="mem-aviso ver-aviso" hidden></p><div class="mud-modos ver-folhas" role="group" aria-label="Sheets" hidden></div><div class="ver-tela" tabindex="-1"></div>
    <div class="dif-base"><span></span><button class="btn" data-a="anexa">Attach</button><button class="btn" data-a="mostra">Show in Finder</button><button class="btn" data-a="abre">Open</button></div></div>`;
  const edita = c.querySelector(".arq-edita"), visao = c.querySelector(".arq-visao"), tela = c.querySelector(".ver-tela"), acao = (a, faz) => (visao.querySelector(`[data-a="${a}"]`).onclick = faz);
  const editavel = () => r.texto != null && !soVer(caminho, r.texto), tipo = () => tipoVer(caminho, r);
  let modo = editavel() && (!tipo() || rascunhos.has(caminho)) ? "edita" : "ver", desenhado = null, vez = 0, lendo = 0;
  const desenha = () => {
    const t = tipo(), texto = r.texto == null ? null : rascunhos.get(caminho)?.texto ?? r.texto, chave = `${t} ${texto ?? r.quando}`;
    if (chave === desenhado) return;
    desenhado = chave; const n = ++vez;
    desenhaVer(visao, { tipo: t, r, texto, caminho, raiz: r.raiz }, () => n === vez && guias.get(j.id) === j);
  };
  const mostra = () => {
    if (editavel() && !tipo()) modo = "edita";   // it may have become text since it was opened
    c.querySelector(".arq-cab .mud-modos").hidden = !(editavel() && tipo());
    c.querySelectorAll("[data-modo]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.modo === modo));
    edita.hidden = modo !== "edita"; visao.hidden = modo !== "ver";
    // saved by its full path: if the project changes meanwhile, the main process refuses it
    if (modo === "ver") desenha(); else if (!edita.firstChild) montaEditor(edita, { caminho, r, ler: () => vivo.arquivoLer(caminho), salvar: (t, q) => vivo.arquivoSalvar(caminho, t, q), aoMudar: marcaArqs });
  };
  c._confere = async () => {
    const n = ++lendo, novo = await vivo.arquivoLer(caminho).catch(erroDe);
    if (n !== lendo || guias.get(j.id) !== j) return;
    if (novo.caminho) { r = novo; edita._confere?.(novo); }
    mostra();
  };
  c.querySelectorAll("[data-modo]").forEach((b) => (b.onclick = () => { modo = b.dataset.modo; if (modo === "ver") c._confere(); else mostra(); }));   // what was just saved is read again
  acao("anexa", () => { anexaCaminho(caminho); desenhaAnexos(); entrada.focus(); });
  acao("mostra", () => vivo.abrirArquivo(caminho, true));
  acao("abre", () => vivo.abrirArquivo(caminho));
  mostra();
  if (document.activeElement === c) tela.focus({ preventScroll: true });
}
// The files open in each project come back with it, also after a restart.
function guardaArqs() {
  if (arqPasta == null) return;
  const t = le("arquivosAbertos", {}), l = caminhosArq(); delete t[arqPasta];
  if (l.length) t[arqPasta] = l;
  guarda("arquivosAbertos", Object.fromEntries(Object.entries(t).slice(-20)));
}
function voltaArqs() {
  arqPasta = $("pasta").title;
  for (const c of le("arquivosAbertos", {})[arqPasta] || []) if (!guias.has("arq:" + c)) criaGuia("arq:" + c, opcoesArq(c)).aoFechar = fechouArq;
  marcaArqs();
}
// another project: the tree starts again, and no file of the old one is left open to be saved
addEventListener("pasta", () => {
  arqAbertas.clear(); arqAbertas.add(""); arqPastas.clear(); arqReal.clear(); arqAchados = null; arqBusca = "";
  const j = guiaArq(); if (j) { j.corpo.querySelector("input").value = ""; desenhaArvore(); releArquivos(); }
  if (arqPasta == null) return;
  arqPasta = null;
  for (const c of caminhosArq().sort((a, b) => (guiaAtiva === "arq:" + a) - (guiaAtiva === "arq:" + b))) fechaGuia("arq:" + c, false);   // the one in front last: each close brings a neighbour forward
  voltaArqs(); guiaAtiva ??= [...guias.keys()][0] || null; desenhaGuias(); salvaLateral();
});
// what is in front follows its file on disk, mostly changed by Claude
const confereFrente = () => { releArquivos(); if (lateralAberta()) guias.get(guiaAtiva)?.corpo._confere?.(); };
vivo.aoEvento((ev) => { if (ev.tipo === "ferramenta_fim" || ev.tipo === "parado") { clearTimeout(confereFrente.t); confereFrente.t = setTimeout(confereFrente, 500); } });
addEventListener("focus", confereFrente);
