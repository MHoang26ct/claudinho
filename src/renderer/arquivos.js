// The project's files, in a window: a tree, a search by name, and the file to
// read or edit. The editor is also the one the Memory section opens.

// Drafts not saved yet, by full path, with the version each one started from.
// They last until the app quits, also with the window closed.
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
  // the file may change under the window, mostly by Claude: with nothing typed the new version shows, with a draft it is only announced
  const confere = async () => {
    const n = await ler().catch(erroDe);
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
let arqAtual = null, arqBusca = "", arqAchados = null, arqPedido = 0;
ABRE_JANELINHA.arquivos = () => abreArquivos(false);   // pinned, it comes back without taking the cursor
const janelaArq = () => { const j = janelinhas.get("arquivos"); return j?.el.classList.contains("on") ? j : null; };
function abreArquivos(foca = true) {
  const j = janelinha("arquivos", "Files", { largura: 760, altura: 520 });
  if (!j.corpo.querySelector(".arq-lado")) {
    j.corpo.innerHTML = '<div class="arq-lado"><input placeholder="Find a file by name" aria-label="Find a file by name" spellcheck="false" /><div class="arq-arvore"></div></div><div class="arq-ver"></div>';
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
    if (arqAtual) abreArq(arqAtual); else semArquivo();
  }
  releArquivos(); if (foca) j.corpo.querySelector("input").focus();
}
const semArquivo = () => { const v = janelaArq()?.corpo.querySelector(".arq-ver"); if (v) { v.className = "arq-ver"; v.innerHTML = '<p class="jl-vazio">Choose a file to read or edit it.</p>'; v._confere = null; } };
async function lePasta(d) { const pasta = $("pasta").title, r = await vivo.pastaLista(d).catch(erroDe); if (pasta === $("pasta").title) arqPastas.set(d, r); }
async function buscaArq() {
  const n = ++arqPedido, achados = arqBusca ? await vivo.arquivoBusca(arqBusca).catch(() => []) : null;
  if (n === arqPedido) { arqAchados = achados; desenhaArvore(); }
}
async function releArquivos() {
  if (!janelaArq()) return;
  await Promise.all([...arqAbertas].map(lePasta)); if (arqBusca) await buscaArq();
  desenhaArvore(); janelaArq()?.corpo.querySelector(".arq-ver")._confere?.();
}
function desenhaArvore() {
  const el = janelaArq()?.corpo.querySelector(".arq-arvore"); if (!el) return;
  const raiz = $("pasta").title.replace(/\/$/, ""), seta = svg('<path d="m10 8 4 4-4 4"/>');
  const linha = (c, nome, n, extra = "") => `<button data-arq="${esc(c)}" style="--n:${n}" class="${[c === arqAtual && "on", rascunhos.has(arqReal.get(c) || raiz + "/" + c) && "rasc"].filter(Boolean).join(" ")}" title="${esc(c)}">${ICONE.arquivo}<span>${esc(nome)}</span>${extra}</button>`;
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
const arqReal = new Map();   // path in the tree -> full path on disk, for the files opened
async function abreArq(rel) {
  arqAtual = rel; desenhaArvore();
  const r = await vivo.arquivoLer(rel).catch(erroDe), v = janelaArq()?.corpo.querySelector(".arq-ver");
  if (arqAtual !== rel || !v) return;
  v.className = "arq-ver"; v._confere = null;
  if (r.caminho) arqReal.set(rel, r.caminho);
  // saved by its full path: if the project changes meanwhile, the main process refuses it
  if (r.texto != null) { montaEditor(v, { caminho: r.caminho, r, ler: () => vivo.arquivoLer(r.caminho), salvar: (t, q) => vivo.arquivoSalvar(r.caminho, t, q), aoMudar: desenhaArvore }); return; }
  const motivo = r.erro ? `Couldn’t open it: ${r.erro}` : r.grande ? `This file is too large to show here (${(r.grande / 1048576).toFixed(1)} MB).` : r.imagem ? "" : "This file isn’t text.";
  v.innerHTML = `${r.imagem && !r.erro ? `<img src="${esc(urlArquivo(r.caminho))}" alt="${esc(rel)}" />` : `<p class="jl-vazio">${esc(motivo)}</p>`}${r.caminho ? '<div class="dif-base"><span></span><button class="btn" data-a="abre">Open</button><button class="btn" data-a="mostra">Show in Finder</button></div>' : ""}`;
  v.querySelector('[data-a="abre"]')?.addEventListener("click", () => vivo.abrirArquivo(r.caminho));
  v.querySelector('[data-a="mostra"]')?.addEventListener("click", () => vivo.abrirArquivo(r.caminho, true));
}
// another project: the tree starts again, and a file of the old one is not left open to be saved
addEventListener("pasta", () => { arqAbertas.clear(); arqAbertas.add(""); arqPastas.clear(); arqReal.clear(); arqAtual = arqAchados = null; arqBusca = ""; const j = janelaArq(); if (j) { j.corpo.querySelector("input").value = ""; semArquivo(); releArquivos(); } });
vivo.aoEvento((ev) => { if (ev.tipo === "ferramenta_fim" || ev.tipo === "parado") { clearTimeout(releArquivos.t); releArquivos.t = setTimeout(() => { releArquivos(); janelinhas.forEach((j) => j.corpo._confere?.()); }, 500); } });
addEventListener("focus", () => { releArquivos(); janelinhas.forEach((j) => j.corpo._confere?.()); });
addEventListener("keydown", (e) => { if (e.metaKey && e.shiftKey && e.key.toLowerCase() === "e") { e.preventDefault(); abreArquivos(); } });
