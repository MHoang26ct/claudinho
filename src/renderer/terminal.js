// The Terminal window: the person's own shell in the project folder, in tabs.
// Closing the window leaves the shells running; closing a tab ends its shell.

const terms = new Map();   // id -> { id, el, x, fit, nome, saiu }
let termAtual = null, termN = 0, termCaixa = null;
const CORES_TERM = {
  escuro: { background: "#1a1918", foreground: "#ecebe7", cursor: "#ecebe7", cursorAccent: "#1a1918", selectionBackground: "#5b5a5680", black: "#3a3937", red: "#e5786d", green: "#8fbf7f", yellow: "#e0b25c", blue: "#7ba7e0", magenta: "#c79be0", cyan: "#74c0c0", white: "#d6d3cc", brightBlack: "#8b8880", brightRed: "#f2958b", brightGreen: "#a9d69a", brightYellow: "#f0c97c", brightBlue: "#9cc0f0", brightMagenta: "#d9b6ee", brightCyan: "#95d6d6", brightWhite: "#ffffff" },
  claro: { background: "#fbfaf8", foreground: "#0f2730", cursor: "#0f2730", cursorAccent: "#fbfaf8", selectionBackground: "#9db4bd80", black: "#0f2730", red: "#b3372b", green: "#3c7a2c", yellow: "#8a6100", blue: "#2461a8", magenta: "#80409e", cyan: "#1f7373", white: "#6b7a80", brightBlack: "#566c74", brightRed: "#c94a3d", brightGreen: "#4a8f38", brightYellow: "#9c7000", brightBlue: "#3273bd", brightMagenta: "#9450b3", brightCyan: "#2a8585", brightWhite: "#0f2730" },
};
const coresTerm = () => CORES_TERM[document.body.classList.contains("light") ? "claro" : "escuro"];
new MutationObserver(() => { const c = coresTerm(); for (const t of terms.values()) if (t.x.options.theme !== c) t.x.options.theme = c; }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
const abreLinkTerm = (_e, uri) => { if (/^https?:/i.test(uri)) ehLocal(uri) ? abreWeb(uri) : vivo.link(uri); };

ABRE_JANELINHA.terminal = () => abreTerminal(false);   // pinned, it comes back without taking the cursor
function abreTerminal(foca = true) {
  const j = janelinha("terminal", "Terminal", { largura: 700, altura: 360 });
  if (!j.corpo.querySelector(".term-caixa")) {
    j.corpo.innerHTML = '<div class="term-abas" role="tablist"></div><div class="term-caixa"></div>';
    termCaixa = j.corpo.querySelector(".term-caixa");
    for (const t of terms.values()) termCaixa.append(t.el);
    new ResizeObserver(() => { cancelAnimationFrame(termCaixa.r); termCaixa.r = requestAnimationFrame(cabeTerm); }).observe(termCaixa);
    j.corpo.querySelector(".term-abas").onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.a === "novo") novoTerm(); else if (b.dataset.a === "manda") mandaTerm(); else if (b.dataset.fecha) fechaTerm(b.dataset.fecha); else mostraTerm(b.dataset.term);
    };
  }
  if (terms.size) mostraTerm(termAtual, foca); else novoTerm(foca);
}
async function novoTerm(foca = true) {
  const id = crypto.randomUUID(), el = document.createElement("div"); el.className = "term-um";
  const x = new Terminal({ theme: coresTerm(), fontFamily: '"Geist Mono", ui-monospace, Menlo, monospace', fontSize: 12.5, lineHeight: 1.25, scrollback: 5000, cursorBlink: true, minimumContrastRatio: 4.5, macOptionClickForcesSelection: true, linkHandler: { activate: abreLinkTerm } });
  const t = { id, el, x, fit: new FitAddon.FitAddon(), nome: `Shell ${++termN}`, saiu: false };
  terms.set(id, t); termCaixa.append(el);
  x.loadAddon(t.fit); x.loadAddon(new WebLinksAddon.WebLinksAddon(abreLinkTerm));
  x.open(el);
  x.attachCustomKeyEventHandler((e) => {
    // ⌘K clears, as in every Mac terminal, instead of searching the conversations
    if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); e.stopPropagation(); if (e.type === "keydown") x.clear(); return false; }
    // ⌘R would load the whole app again and end every shell
    if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === "r") { e.preventDefault(); return false; }
    return true;
  });
  x.onData((d) => vivo.termEscreve(id, d));
  x.onResize(({ cols, rows }) => vivo.termMede(id, cols, rows));
  x.onTitleChange((n) => { t.nome = n.trim().slice(0, 60) || t.nome; desenhaTerms(); });
  mostraTerm(id, foca);
  const r = await vivo.termAbre(id, x.cols, x.rows).catch((e) => ({ erro: String(e?.message || e) }));
  if (r.erro) { t.saiu = true; x.write(`\x1b[31mCouldn't open a terminal: ${r.erro}\x1b[0m\r\n`); } else if (t.nome.startsWith("Shell ")) t.nome = t.nome.replace("Shell", r.shell);
  desenhaTerms();
}
function mostraTerm(id, foca = true) {
  const t = terms.get(id); if (!t) return;
  termAtual = id;
  for (const o of terms.values()) o.el.hidden = o !== t;
  cabeTerm(); desenhaTerms(); if (foca) t.x.focus();
}
function cabeTerm() { const t = terms.get(termAtual); if (t && termCaixa?.isConnected && termCaixa.offsetWidth > 60 && termCaixa.offsetHeight > 30) t.fit.fit(); }
function desenhaTerms() {
  const el = janelinhas.get("terminal")?.corpo.querySelector(".term-abas"); if (!el) return;
  el.innerHTML = [...terms.values()].map((t) => `<span class="term-aba${t.id === termAtual ? " on" : ""}"><button data-term="${t.id}" role="tab" aria-selected="${t.id === termAtual}" title="${esc(t.nome)}">${esc(t.nome)}</button><button class="icone" data-fecha="${t.id}" title="End this shell">${ICONE.erro}</button></span>`).join("")
    + `<button class="icone" data-a="novo" title="New shell">${svg('<path d="M12 5v14M5 12h14"/>')}</button><button class="btn" data-a="manda" title="Adds the selected text, or what is on screen, to your message">Add to message</button>`;
}
// Asks once more when a program is running in it.
async function fechaTerm(id) {
  const t = terms.get(id); if (!t) return;
  const rodando = t.saiu || t.avisado ? null : await vivo.termOcupado(id).catch(() => null);
  if (rodando) { t.avisado = true; setTimeout(() => (t.avisado = false), 4000); nota(`${rodando} is running. Click again to end it.`); return; }
  vivo.termFecha(id); tiraTerm(id);
}
function tiraTerm(id) {
  const t = terms.get(id); if (!t) return;
  const ids = [...terms.keys()], i = ids.indexOf(id);
  terms.delete(id); t.x.dispose(); t.el.remove();
  if (!terms.size) { termAtual = null; termN = 0; janelinhas.get("terminal")?.fecha(); return; }
  if (termAtual === id) mostraTerm(ids[i + 1] || ids[i - 1], t.el.contains(document.activeElement)); else desenhaTerms();
}
function mandaTerm() {
  const t = terms.get(termAtual); if (!t) return;
  let texto = t.x.getSelection();
  if (!texto) { const b = t.x.buffer.active; texto = Array.from({ length: t.x.rows }, (_, i) => b.getLine(b.viewportY + i)?.translateToString(true) ?? "").join("\n"); }
  texto = texto.replace(/\s+$/, "").replace(/^\n+/, "");
  if (!texto) { nota("There is nothing in this terminal yet."); return; }
  const cerca = "`".repeat(Math.max(3, ...(texto.match(/`+/g) || []).map((x) => x.length + 1)));
  poeNaMensagem(`From the terminal:\n${cerca}\n${texto}\n${cerca}\n`);
}
// Adds to what is being typed, without sending.
function poeNaMensagem(texto) {
  entrada.value = [entrada.value.trimEnd(), texto].filter(Boolean).join("\n\n"); ajustaAltura(); atualizaEnviar(); entrada.focus(); entrada.setSelectionRange(entrada.value.length, entrada.value.length); entrada.scrollTop = entrada.scrollHeight;
}
vivo.aoTerminal(({ id, dados, fim }) => {
  const t = terms.get(id); if (!t) return;
  if (dados) t.x.write(dados, () => vivo.termLido(id, dados.length));
  // a shell that ended well closes its tab; after an error it stays, to be read
  if (fim === 0) tiraTerm(id); else if (fim != null) { t.saiu = true; t.x.write(`\r\n\x1b[2m[The shell ended with code ${fim}]\x1b[0m\r\n`); }
});
addEventListener("keydown", (e) => { if (e.ctrlKey && !e.metaKey && e.code === "Backquote") { e.preventDefault(); e.stopPropagation(); const j = janelinhas.get("terminal"); if (j?.el.matches(":focus-within")) { j.fecha(); entrada.focus(); } else abreTerminal(); } }, true);
