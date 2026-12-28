// The Changes section of the details panel: what differs from the last commit,
// the branch's pull request with its checks, and a window with each file's
// diff, where a click on a line leaves a comment to send to Claude.

let mud = null, prAtual = null, mudLida = false, lendoMud = false, mudDeNovo = 0, comentarios = [], difAberto = null;
async function atualizaMudancas(comPr = true) {
  if (!document.body.classList.contains("info-aberta")) return;
  // one at a time: what is asked for meanwhile becomes a single run after this one (2: with the pull request)
  if (lendoMud) { mudDeNovo = Math.max(mudDeNovo, comPr ? 2 : 1); return; }
  lendoMud = true;
  const pasta = $("pasta").title, r = await vivo.mudancas().catch(() => null), outra = mudDeNovo;
  lendoMud = false; mudDeNovo = 0;
  const mesma = pasta === $("pasta").title;
  if (mesma) {
    if (mud && mud.raiz !== r?.raiz) { prAtual = null; limpaDif(); }
    mud = r; mudLida = true; desenhaInfo();
  }
  if (outra || !mesma) { atualizaMudancas(comPr || outra === 2); return; }
  if (!comPr || !mud || mud !== r) return;
  const p = await vivo.pr().catch(() => null);
  if (mud?.raiz === r.raiz) { prAtual = p; desenhaInfo(); }
}
// comments belong to the project and the conversation they were written in
function limpaDif() { comentarios = []; janelinhas.get("dif")?.fecha(); }
addEventListener("pasta", limpaDif);
const contaLinhas = (mais, menos) => (mais == null ? '<em class="contagem">binary</em>' : `<em class="contagem"><b>+${mais}</b><s>−${menos}</s></em>`);
function secaoMudancas() {
  const arqs = mud?.arquivos || [], mais = arqs.reduce((t, a) => t + (a.mais || 0), 0), menos = arqs.reduce((t, a) => t + (a.menos || 0), 0);
  const p = prAtual, c = p?.checks, checks = c && [c.falhou && `${c.falhou} failed`, c.espera && `${c.espera} running`, c.ok && `${c.ok} passed`].filter(Boolean).join(", ");
  let h = p ? `<button class="info-linha clicavel pr" data-pr title="${esc(p.titulo)}"><i class="${c.falhou ? "falhou" : c.espera ? "espera" : p.estado === "open" ? "ok" : ""}"></i><span>#${esc(p.numero)} ${esc(p.titulo)}</span></button><p class="pr-estado">${esc([p.estado, checks].filter(Boolean).join(" · "))}</p>` : "";
  if (!mudLida) h += '<p class="info-vazio">Reading…</p>';
  else if (!mud) h += '<p class="info-vazio">Not a Git repository.</p>';
  else if (mud.erro) h += `<p class="info-vazio">${esc(mud.erro)}</p>`;
  else if (!arqs.length) h += '<p class="info-vazio">Nothing changed since the last commit.</p>';
  else {
    h += arqs.slice(0, 60).map((a, i) => { const partes = a.caminho.split("/"), nome = partes.pop() || a.caminho; return `<button class="mud-arq clicavel" data-dif="${i}" title="${esc(a.antigo ? `${a.antigo} → ${a.caminho}` : a.caminho)}"><span>${esc(nome)}</span><small>${esc(a.estado || partes.join("/"))}</small>${contaLinhas(a.mais, a.menos)}</button>`; }).join("");
    if (mud.total > 60) h += `<p class="info-vazio">And ${mud.total - 60} more files.</p>`;
  }
  return secao("mudancas", "Changes", arqs.length ? contaLinhas(mais, menos) : "", h);
}
function ligaMudancas() {
  info.querySelector("[data-pr]")?.addEventListener("click", () => vivo.link(prAtual.url));
  info.querySelectorAll("[data-dif]").forEach((b) => (b.onclick = () => abreDif(mud.arquivos[+b.dataset.dif])));
}

async function abreDif(arq) {
  const j = janelinha("dif", "Changes", { largura: 640, altura: 520, aoFechar: () => { difAberto = null; } });
  difAberto = arq; j.corpo.innerHTML = '<p class="jl-vazio">Reading…</p>';
  const r = await vivo.diff(arq.caminho, arq.antigo).catch((e) => ({ erro: String(e?.message || e) }));
  if (difAberto !== arq) return;
  let corpo;
  if (r.erro) corpo = `<p class="jl-vazio">${esc(r.erro)}</p>`;
  else if (r.binario) corpo = '<p class="jl-vazio">This file can’t be shown as text.</p>';
  else if (!r.linhas.length) corpo = '<p class="jl-vazio">No lines changed.</p>';
  else corpo = `<div class="diff dif-git">${r.linhas.map((l, i) => (l.s === "@" ? `<div class="l corte"><i>⋯</i><code>${esc(l.t)}</code></div>`
    : `<div class="l ${l.s === "+" ? "mais" : l.s === "-" ? "menos" : ""}" data-l="${i}"><u>${l.para ?? l.de}</u><i>${l.s === " " ? "" : l.s === "-" ? "−" : "+"}</i><code>${esc(l.t) || " "}</code></div>`)).join("")}${r.cortado ? '<div class="l corte"><i>⋯</i><code>(long diff, cut here)</code></div>' : ""}</div>`;
  j.corpo.innerHTML = `<div class="jl-resumo"><b title="${esc(arq.caminho)}">${esc(arq.caminho)}</b>${contaLinhas(arq.mais, arq.menos)}</div><div class="dif-rolo">${corpo}</div><div class="dif-base"></div>`;
  j.corpo.querySelectorAll("[data-l]").forEach((el) => (el.onclick = () => { if (!String(getSelection())) comentaLinha(arq, r.linhas[+el.dataset.l], el); }));
  for (const c of comentarios) if (c.caminho === arq.caminho) { const el = [...j.corpo.querySelectorAll("[data-l]")].find((x) => { const l = r.linhas[+x.dataset.l]; return l.s === c.s && (l.para ?? l.de) === c.linha; }); if (el) el.after(notaDif(c)); }
  desenhaBaseDif();
}
function notaDif(c) {
  const el = document.createElement("div");
  el.className = "dif-nota"; el.innerHTML = `<span>${esc(c.texto)}</span><button class="icone" title="Remove">${ICONE.erro}</button>`;
  el.querySelector("button").onclick = () => { comentarios = comentarios.filter((x) => x !== c); el.remove(); desenhaBaseDif(); };
  return el;
}
function comentaLinha(arq, l, el) {
  if (el.nextElementSibling?.classList.contains("dif-escreve")) { el.nextElementSibling.querySelector("textarea").focus(); return; }
  const f = document.createElement("form");
  f.className = "dif-escreve"; f.innerHTML = '<textarea rows="2" placeholder="Comment for Claude" aria-label="Comment for Claude"></textarea><div><button type="button" class="btn" data-a="larga">Cancel</button><button class="btn forte" data-a="junta">Add comment</button></div>';
  const campo = f.querySelector("textarea");
  f.querySelector('[data-a="larga"]').onclick = () => f.remove();
  campo.onkeydown = (e) => { if (!e.isComposing && e.key === "Enter" && e.metaKey) { e.preventDefault(); f.requestSubmit(); } };
  f.onsubmit = (e) => {
    e.preventDefault(); const texto = campo.value.trim(); if (!texto) return;
    const c = { caminho: arq.caminho, s: l.s, linha: l.para ?? l.de, codigo: l.t, texto };
    comentarios.push(c); f.replaceWith(notaDif(c)); desenhaBaseDif();
  };
  el.after(f); campo.focus();
}
function desenhaBaseDif() {
  const base = janelinhas.get("dif")?.corpo.querySelector(".dif-base"); if (!base) return;
  const n = comentarios.length;
  base.innerHTML = n ? `<span>${n} comment${n > 1 ? "s" : ""}</span><button class="btn forte" data-a="envia">Send to Claude</button>` : "<span>Click a line to comment on it.</span>";
  if (n) base.querySelector("button").onclick = enviaComentarios;
}
function enviaComentarios() {
  const rascunho = entrada.value, texto = "Comments on the uncommitted changes:\n\n" + comentarios.map((c) => `- ${c.caminho}, ${c.s === "-" ? "removed line" : "line"} ${c.linha}: ${JSON.stringify(c.codigo.trim().slice(0, 200))}\n  ${c.texto.replace(/\n/g, "\n  ")}`).join("\n");
  comentarios = []; envia(texto);
  // sending clears the message box: what was being typed there comes back
  entrada.value = rascunho; ajustaAltura(); atualizaEnviar();
  janelinhas.get("dif")?.corpo.querySelectorAll(".dif-nota").forEach((x) => x.remove()); desenhaBaseDif();
}
vivo.aoEvento((ev) => { if (ev.tipo === "ferramenta_fim") { clearTimeout(atualizaMudancas.t); atualizaMudancas.t = setTimeout(() => atualizaMudancas(false), 700); } });
addEventListener("focus", () => atualizaMudancas(false));
