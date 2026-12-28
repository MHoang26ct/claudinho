// More sections of the details panel: what Claude left running in the
// background, its last plan, and the instruction files it reads (editable).

const tarefas = new Map();
const ESTADOS_TAREFA = { pending: "running", running: "running", paused: "paused", completed: "done", failed: "failed", killed: "stopped", stopped: "stopped" };
vivo.aoEvento((ev) => {
  if (ev.tipo === "tarefa") {
    const t = tarefas.get(ev.id) || { id: ev.id, estado: "running", inicio: Date.now() };
    for (const [c, v] of Object.entries(ev)) if (v != null && c !== "tipo") t[c] = v;
    tarefas.set(ev.id, t);
  } else if (ev.tipo === "parado") {
    // the turn's Claude Code has quit, and what it was running with it
    for (const t of tarefas.values()) if (ESTADOS_TAREFA[t.estado] === "running") t.estado = "stopped";
  } else return;
  clearTimeout(desenhaInfo.t); desenhaInfo.t = setTimeout(() => { if (document.body.classList.contains("info-aberta")) desenhaInfo(); }, 120);
});
function limpaTarefas() { tarefas.clear(); janelinhas.get("tarefa")?.fecha(); janelinhas.get("planoTexto")?.fecha(); }
// commands Claude waits for are part of the conversation: only agents and what runs in the background are listed
const tarefasVisiveis = () => [...tarefas.values()].filter((t) => t.fundo || (t.tarefaTipo && t.tarefaTipo !== "local_bash"));
const estadoTarefa = (t) => ESTADOS_TAREFA[t.estado] || "running";
const duracaoTarefa = (ms) => { const s = Math.round((ms || 0) / 1000); return !s ? "" : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
function secaoTarefas() {
  const l = tarefasVisiveis().reverse(), rodam = l.filter((t) => estadoTarefa(t) === "running").length;
  return secao("tarefas", "Background tasks", rodam ? `${rodam} running` : "", l.length ? l.map((t) => `<div class="tarefa"><button class="clicavel" data-tarefa="${esc(t.id)}" title="${esc(t.descricao || "")}"><i class="${estadoTarefa(t)}"></i><span>${esc(t.descricao || t.agente || "Task")}</span><em>${esc([estadoTarefa(t), duracaoTarefa(t.ms)].filter(Boolean).join(" · "))}</em></button>${estadoTarefa(t) === "running" ? `<button class="btn" data-para="${esc(t.id)}">Stop</button>` : ""}</div>`).join("")
    : '<p class="info-vazio">Nothing running in the background.</p>');
}
async function abreTarefa(t) {
  const j = janelinha("tarefa", "Background task", { largura: 520, altura: 380 });
  j.corpo.innerHTML = `<div class="jl-resumo"><b>${esc(t.descricao || "Task")}</b><em>${esc([t.agente, estadoTarefa(t), t.ferramentas && `${t.ferramentas} tools`, t.tokens && `${k(t.tokens)} tokens`, duracaoTarefa(t.ms)].filter(Boolean).join(" · "))}</em></div>${t.resumo ? `<div class="msg claude"><div class="corpo">${md(t.resumo)}</div></div>` : ""}${t.instrucao ? `<details class="tarefa-det"><summary>What Claude asked</summary><pre>${esc(t.instrucao)}</pre></details>` : ""}<pre class="tarefa-saida" hidden></pre>`;
  decora(j.corpo.querySelector(".msg") || j.corpo); ligaLinks(j.corpo);
  const alvo = j.corpo.querySelector(".tarefa-saida"), saida = await vivo.tarefaSaida(t.id).catch(() => null);
  if (saida) { alvo.textContent = saida; alvo.hidden = false; }
}
const ligaLinks = (el) => { el.onclick = (e) => { const a = e.target.closest("a[href]"); if (a) { e.preventDefault(); vivo.link(a.href); } }; };

// The plan Claude showed for approval, from this conversation's messages.
const ultimoPlano = () => [...col.querySelectorAll(".ferr")].filter((c) => c._nome === "ExitPlanMode" && c._entrada?.plan).pop()?._entrada;
function secaoPlano() {
  const p = ultimoPlano(); if (!p) return "";
  const titulo = (String(p.plan).match(/^#+\s+(.+)$/m) || [])[1] || "The plan";
  return secao("plano", "Plan", "", `<button class="info-linha clicavel" data-plano>${ICONE.arquivo}<span>${esc(titulo)}</span><em>read</em></button>`);
}
function abrePlano() {
  const p = ultimoPlano(); if (!p) return;
  const j = janelinha("planoTexto", "Plan", { largura: 560, altura: 520 });
  j.corpo.innerHTML = `<div class="msg claude"><div class="corpo">${md(String(p.plan))}</div></div>`;
  decora(j.corpo); ligaLinks(j.corpo);
}

// Instructions and memory: the files Claude Code loads into every conversation here.
const rascunhosMem = new Map();
function secaoMemoria() {
  const l = dados?.contexto?.memoria || [];
  return secao("memoria", "Memory", l.length ? String(l.length) : "", l.length ? l.map((m, i) => `<button class="mud-arq clicavel" data-memoria="${i}" title="${esc(m.caminho)}"><span>${esc(m.caminho.split("/").pop())}</span><small>${esc(m.caminho.split("/").slice(-3, -1).join("/"))}</small><em class="contagem">${k(m.tokens)}</em></button>`).join("")
    : `<p class="info-vazio">${dados?.contexto ? "No CLAUDE.md or memory files are loaded here." : "Reading…"}</p>`);
}
async function abreMemoria(caminho) {
  const r = await vivo.memoriaLer(caminho).catch((e) => ({ erro: String(e?.message || e) }));
  if (r.erro) { nota(`Couldn't open it: ${r.erro}`, true); return; }
  const nome = caminho.split("/").pop(), j = janelinha("mem:" + caminho, nome, { largura: 560, altura: 460 });
  // a text field only holds LF: the file gets its own line endings back when saved
  const soLF = (t) => t.replace(/\r\n?/g, "\n"), conta = (re) => (r.texto.match(re) || []).length, crlf = conta(/\r\n/g) * 2 > conta(/\n/g);
  let quando = r.quando, noDisco = soLF(r.texto), rasc = rascunhosMem.get(caminho);
  if (rasc?.texto === noDisco) { rascunhosMem.delete(caminho); rasc = null; }
  j.corpo.classList.add("mem"); j.corpo.innerHTML = `<small title="${esc(caminho)}">${esc(caminho)}</small><p class="mem-aviso" hidden>This file changed on disk after you started this draft. Saving replaces the new version. <button class="btn" data-a="disco">Use the version on disk</button></p><textarea class="mem-texto" spellcheck="false" aria-label="${esc(nome)}"></textarea><div class="dif-base"><span>Claude Code loads this file in this folder.</span><button class="btn" data-a="mostra">Show in Finder</button><button class="btn forte" data-a="salva">Save</button></div>`;
  const campo = j.corpo.querySelector("textarea");
  // closing the window without saving keeps what was typed until the app quits, with the version it started from
  const aviso = j.corpo.querySelector(".mem-aviso");
  let base = rasc?.base ?? noDisco;
  campo.value = rasc?.texto ?? noDisco; aviso.hidden = base === noDisco;
  campo.oninput = () => (campo.value === noDisco ? rascunhosMem.delete(caminho) : rascunhosMem.set(caminho, { texto: campo.value, base }));
  const emDia = () => { base = noDisco; aviso.hidden = true; campo.oninput(); };
  j.corpo.querySelector('[data-a="disco"]').onclick = () => { campo.value = noDisco; emDia(); };
  j.corpo.querySelector('[data-a="mostra"]').onclick = () => vivo.abrirArquivo(caminho, true);
  j.corpo.querySelector('[data-a="salva"]').onclick = async () => {
    const texto = campo.value, cru = texto === noDisco ? r.texto : crlf ? texto.replace(/\n/g, "\r\n") : texto, s = await vivo.memoriaSalvar(caminho, cru, quando).catch((e) => ({ erro: String(e?.message || e) }));
    if (s.erro) { nota(`Not saved: ${s.erro}`, true); return; }
    quando = s.quando; r.texto = cru; noDisco = texto; emDia();
    nota(`Saved ${nome}.`); atualizaInfo();
  };
}
function ligaSecoes() {
  ligaMudancas();
  info.querySelectorAll("[data-tarefa]").forEach((b) => (b.onclick = () => abreTarefa(tarefas.get(b.dataset.tarefa))));
  info.querySelectorAll("[data-para]").forEach((b) => (b.onclick = async () => { b.disabled = true; if (!(await vivo.tarefaParar(b.dataset.para))) { b.disabled = false; nota("Couldn't stop it.", true); } }));
  info.querySelector("[data-plano]")?.addEventListener("click", abrePlano);
  info.querySelectorAll("[data-memoria]").forEach((b) => (b.onclick = () => abreMemoria(dados.contexto.memoria[+b.dataset.memoria].caminho)));
}
// /tasks, /memory and /status: the panel, open on that section
function mostraSecao(id) {
  abertas.add(id); guarda("infoAbertas", [...abertas]); alternaInfo(true);
  info.querySelector(`[data-sec="${id}"]`)?.scrollIntoView({ block: "nearest" });
}
