// What Claude left running in the background (a tab, and a section of the
// details column), its last plan, and the instruction files it reads.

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
  clearTimeout(desenhaInfo.t); desenhaInfo.t = setTimeout(() => { if (document.body.classList.contains("info-aberta")) desenhaInfo(); desenhaTarefas(); }, 120);
});
function limpaTarefas() { tarefas.clear(); fechaGuia("planoTexto"); fechaGuia("plano"); desenhaTarefas(); }
// commands Claude waits for are part of the conversation: only agents and what runs in the background are listed
const tarefasVisiveis = () => [...tarefas.values()].filter((t) => t.fundo || (t.tarefaTipo && t.tarefaTipo !== "local_bash"));
const estadoTarefa = (t) => ESTADOS_TAREFA[t.estado] || "running";
const duracaoTarefa = (ms) => { const s = Math.round((ms || 0) / 1000); return !s ? "" : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
const linhaTarefa = (t) => `<button class="clicavel" data-tarefa="${esc(t.id)}" title="${esc(t.descricao || "")}"><i class="${estadoTarefa(t)}"></i><span>${esc(t.descricao || t.agente || "Task")}</span><em>${esc([estadoTarefa(t), duracaoTarefa(t.ms)].filter(Boolean).join(" · "))}</em></button>${estadoTarefa(t) === "running" ? `<button class="btn" data-para="${esc(t.id)}">Stop</button>` : ""}`;
const paraTarefa = async (b) => { b.disabled = true; if (!(await vivo.tarefaParar(b.dataset.para))) { b.disabled = false; nota("Couldn't stop it.", true); } };
function secaoTarefas() {
  const l = tarefasVisiveis().reverse(), rodam = l.filter((t) => estadoTarefa(t) === "running").length;
  return l.length ? secao("tarefas", "Background tasks", rodam ? `${rodam} running` : "", l.map((t) => `<div class="tarefa">${linhaTarefa(t)}</div>`).join("")) : "";
}
// The tab: each task opens what it was asked and what came out of it below its line.
ABRE_GUIA.tarefas = () => abreTarefas();
function abreTarefas(id) {
  const j = guia("tarefas");
  if (!j.corpo.firstChild) {
    j.corpo.innerHTML = '<div class="tar-lista"></div><p class="jl-vazio">Nothing running in the background. The agents and commands Claude leaves running show up here.</p>';
    j.espera = esperaSoltar(j.corpo, desenhaTarefas);
    ligaLinks(j.corpo);
    j.corpo.addEventListener("click", (e) => {
      const b = e.target.closest("button"), f = b?.closest(".tar-f"); if (!f) return;
      if (b.dataset.para) paraTarefa(b); else if (b.dataset.tarefa) abreTarefa(f, !f.classList.contains("aberta"));
    });
  }
  desenhaTarefas();
  const f = id && [...j.corpo.querySelectorAll(".tar-f")].find((x) => x.dataset.c === id);
  if (f) { abreTarefa(f, true); f.scrollIntoView({ block: "nearest" }); focaGuia("tarefas"); }
}
function abreTarefa(f, v) { f.classList.toggle("aberta", v); f.lastChild.hidden = !v; if (v) detalhaTarefa(f); }
function desenhaTarefas() {
  const j = guias.get("tarefas"); if (!j?.corpo.firstChild || !guiaVisivel("tarefas") || j.espera()) return;
  const l = tarefasVisiveis().reverse(), lista = j.corpo.querySelector(".tar-lista");
  porChave(lista, l.map((t) => t.id), () => {
    const f = document.createElement("div");
    f.className = "tar-f"; f.innerHTML = '<div class="tarefa"></div><div class="tar-d" hidden><small></small><div class="msg claude"><div class="corpo"></div></div><details class="tarefa-det"><summary>What Claude asked</summary><pre></pre></details><pre class="tarefa-saida" hidden></pre></div>';
    return f;
  });
  for (const f of lista.children) { poeHtml(f.firstChild, linhaTarefa(tarefas.get(f.dataset.c))); if (f.classList.contains("aberta")) detalhaTarefa(f); }
  j.corpo.querySelector(":scope > .jl-vazio").hidden = l.length > 0;
}
async function detalhaTarefa(f) {
  const t = tarefas.get(f.dataset.c), q = (s) => f.lastChild.querySelector(s); if (!t) return;
  q("small").textContent = [t.agente, t.ferramentas && `${t.ferramentas} tools`, t.tokens && `${k(t.tokens)} tokens`].filter(Boolean).join(" · ") || "";
  const resumo = q(".corpo"), antes = resumo._html;
  poeHtml(resumo, t.resumo ? md(t.resumo) : ""); if (resumo._html !== antes) decora(resumo);
  q(".tarefa-det").hidden = !t.instrucao; q(".tarefa-det pre").textContent = t.instrucao || "";
  const saida = await vivo.tarefaSaida(t.id).catch(() => null), alvo = q(".tarefa-saida");
  if (saida && alvo.textContent !== saida) {
    const noFim = alvo.scrollHeight - alvo.scrollTop - alvo.clientHeight < 20;
    alvo.textContent = saida; alvo.hidden = false; if (noFim) alvo.scrollTop = alvo.scrollHeight;
  }
  if (alvo.hidden && !t.resumo && !q("small").textContent) q("small").textContent = estadoTarefa(t) === "running" ? "No output yet." : "No output.";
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
  const j = guia("planoTexto", { titulo: "Plan", temporaria: true });
  j.corpo.innerHTML = `<div class="msg claude"><div class="corpo">${md(String(p.plan))}</div></div>`;
  decora(j.corpo); ligaLinks(j.corpo); focaGuia("planoTexto");
}

// Instructions and memory: the files Claude Code loads into every conversation here.
function secaoMemoria() {
  const l = dados?.contexto?.memoria || [];
  return secao("memoria", "Memory", l.length ? String(l.length) : "", l.length ? l.map((m, i) => `<button class="mud-arq clicavel" data-memoria="${i}" title="${esc(m.caminho)}"><span>${esc(m.caminho.split("/").pop())}</span><small>${esc(m.caminho.split("/").slice(-3, -1).join("/"))}</small><em class="contagem">${k(m.tokens)}</em></button>`).join("")
    : `<p class="info-vazio">${dados?.contexto ? "No CLAUDE.md or memory files are loaded here." : "Reading…"}</p>`, ICONE.arquivo);
}
async function abreMemoria(caminho) {
  if (guias.has("mem:" + caminho)) { abreGuia("mem:" + caminho); return; }   // as it was left, with what was being typed
  const r = await vivo.memoriaLer(caminho).catch((e) => ({ erro: String(e?.message || e) }));
  if (r.texto == null) { nota(`Couldn't open it: ${r.erro || "it isn't text this app can edit."}`, true); return; }
  const nome = caminho.split("/").pop(), j = guia("mem:" + caminho, { titulo: nome, temporaria: true });
  montaEditor(j.corpo, { caminho, r, rodape: "Claude Code loads this file in this folder.", ler: () => vivo.memoriaLer(caminho), salvar: (t, q) => vivo.memoriaSalvar(caminho, t, q) });
  focaGuia("mem:" + caminho);
}
function ligaSecoes() {
  ligaMudancas();
  info.querySelectorAll("[data-tarefa]").forEach((b) => (b.onclick = () => abreTarefas(b.dataset.tarefa)));
  info.querySelectorAll("[data-para]").forEach((b) => (b.onclick = () => paraTarefa(b)));
  info.querySelector("[data-plano]")?.addEventListener("click", abrePlano);
  info.querySelectorAll("[data-memoria]").forEach((b) => (b.onclick = () => abreMemoria(dados.contexto.memoria[+b.dataset.memoria].caminho)));
}
// /memory and /status: the details column, open on that section
function mostraSecao(id) {
  abertas.add("ambiente"); abertas.add(id); guarda("infoAbertas", [...abertas]); alternaInfo(true);
  info.querySelector(`[data-sec="${id}"]`)?.scrollIntoView({ block: "nearest" });
}
