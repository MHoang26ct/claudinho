// Side questions, like Claude Code's /btw: a small window beside the
// conversation. Claude sees everything said so far and can answer while it is
// still working on something else; neither the question nor the answer goes
// into the conversation. The thread lasts until another conversation opens.

let btwFio = [], btwEsperando = false;
ABRE_JANELINHA.btw = () => abreBtw("", false);   // pinned, it comes back without taking the cursor
function abreBtw(pergunta = "", foca = true) {
  const j = janelinha("btw", "Side question", { largura: 400, altura: 400, aoFechar: paraBtw });
  if (!j.corpo.querySelector(".btw-caixa")) {
    j.corpo.innerHTML = `<div class="btw-fio"></div><form class="btw-caixa"><textarea rows="1" placeholder="Ask on the side" aria-label="Side question"></textarea><button class="btn forte">Ask</button></form>`;
    const campo = j.corpo.querySelector("textarea"), form = j.corpo.querySelector("form");
    form.onsubmit = (e) => { e.preventDefault(); if (perguntaBtw(campo.value)) campo.value = ""; };
    campo.onkeydown = (e) => { if (!e.isComposing && e.key === "Enter" && !e.shiftKey && (geral().enviar !== "ctrl" || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } };
    j.corpo.addEventListener("click", (e) => { const a = e.target.closest("a[href]"); if (a) { e.preventDefault(); vivo.link(a.href); } });
  }
  const campo = j.corpo.querySelector("textarea");
  desenhaBtw(); if (foca) campo.focus();
  // one question at a time: the next one waits in the field
  if (pergunta && !perguntaBtw(pergunta)) campo.value = [campo.value, pergunta].filter(Boolean).join("\n");
}
function perguntaBtw(texto) {
  const question = texto.trim();
  if (!question) return false;
  if (btwEsperando) { nota("Wait for the answer to the last side question."); return false; }
  const fio = btwFio, antes = fio.filter((x) => x.response).map(({ question, response }) => ({ question, response })), item = { question };
  fio.push(item); btwEsperando = true; desenhaBtw();
  vivo.btw(question, antes).catch((e) => ({ erro: String(e?.message || e) })).then((r) => {
    if (fio !== btwFio) return;   // another conversation is open now
    btwEsperando = false;
    if (r.parou) fio.splice(fio.indexOf(item), 1); else { item.response = r.texto; item.erro = r.erro; }
    desenhaBtw();
  });
  return true;
}
function desenhaBtw() {
  const el = janelinhas.get("btw")?.corpo.querySelector(".btw-fio"); if (!el) return;
  const resposta = (x) => {
    if (x.response) return `<div class="msg claude"><div class="corpo">${md(x.response)}</div></div>`;
    if (x.erro) return `<p class="btw-erro">${esc(x.erro)}</p>`;
    return `<div class="pensando">${mosaicoMini()}<b>Thinking…</b></div>`;
  };
  el.innerHTML = btwFio.map((x) => `<div class="btw-p">${esc(x.question)}</div>${resposta(x)}`).join("")
    || '<p class="jl-vazio">Claude sees this conversation and can answer while it works. It can’t use tools here, and nothing is added to the conversation.</p>';
  decora(el); el.scrollTop = el.scrollHeight;
}
function paraBtw() { if (btwEsperando) vivo.btwParar(); }
function limpaBtw() { paraBtw(); btwFio = []; btwEsperando = false; desenhaBtw(); }
addEventListener("keydown", (e) => { if (e.metaKey && !e.shiftKey && e.key === ";") { e.preventDefault(); abreBtw(); } });
