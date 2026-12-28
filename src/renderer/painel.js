// The details panel on the right, like the Claude app's: where Claude is
// working, how the context is filling up (by category, with a compact
// button), which connectors are up, and the files this conversation changed.
// Changes is in mudancas.js; background tasks, plan and memory in tarefas.js.
// It refreshes when opened and after each turn.

const info = document.createElement("aside");
info.className = "info"; info.id = "info"; info.setAttribute("aria-label", "Conversation details");
document.getElementById("app").append(info);
const botaoInfo = document.createElement("button");
botaoInfo.className = "icone"; botaoInfo.id = "infoBtn"; botaoInfo.title = "Details (⌘ J)";
botaoInfo.innerHTML = svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M15 4.5v15"/>');
$("som").before(botaoInfo);

const abertas = new Set(le("infoAbertas", ["ambiente", "contexto", "conectores", "saidas"]));
// sections added after someone already chose which ones stay open start open
if (!le("infoSecoes2", false)) { for (const id of ["mudancas", "tarefas", "plano"]) abertas.add(id); guarda("infoAbertas", [...abertas]); guarda("infoSecoes2", true); }
const k = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + "M" : n >= 1000 ? (n / 1000).toFixed(1).replace(".0", "") + "k" : String(n));
// Category colours: messages blue, built-in tools orange, connector tools
// teal, the rest grey (free space darker).
const corCategoria = (nome, tipo) => /mensag|messages/i.test(nome) ? "#4a8fe0" : /mcp tool/i.test(nome) && tipo !== "deferred" ? "#2bb39a" : /system tools/i.test(nome) && tipo !== "deferred" ? "#e8803a"
  : tipo === "free" ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.32)";

function secao(id, titulo, extra, corpo) {
  const aberta = abertas.has(id);
  return `<section class="info-sec${aberta ? " aberta" : ""}" data-sec="${id}"><button class="info-cab">${esc(titulo)}${svg('<path d="m8 10 4 4 4-4"/>')}<span class="info-extra">${extra || ""}</span></button><div class="info-corpo">${corpo}</div></section>`;
}
const JANELAS_INFO = [["arquivos", "Files", ICONE.pasta], ["terminal", "Terminal", svg('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9 3 3-3 3M12.5 15H17"/>')], ["web", "Browser", svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>')]];
let dados = null, carregando = false, deNovo = false;
async function atualizaInfo() {
  if (!document.body.classList.contains("info-aberta")) return;
  atualizaMudancas();
  if (carregando) { deNovo = true; return; }
  carregando = true; info.classList.add("carregando");
  try { dados = await vivo.painel(); } catch { dados = null; }
  carregando = false; info.classList.remove("carregando");
  desenhaInfo();
  if (deNovo) { deNovo = false; atualizaInfo(); }
}
// A redraw between pressing and releasing the mouse would replace the button
// and lose the click, so it waits for the release.
let apertando = false, redesenha = false;
info.addEventListener("pointerdown", (e) => { apertando = e.button === 0 && !e.ctrlKey; });
for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => { if (!apertando) return; apertando = false; if (redesenha) setTimeout(desenhaInfo); });
function desenhaInfo() {
  redesenha = apertando; if (apertando) return;
  const a = dados?.ambiente || {}, c = dados?.contexto, con = dados?.conectores || [];
  const nomePasta = (a.pasta || "").split(/[\\/]/).filter(Boolean).pop() || "";
  let h = `<div class="info-topo"><b>Details</b><button class="icone" data-a="atualiza" title="Refresh">${svg('<path d="M19.5 12a7.5 7.5 0 0 1-13.1 5"/><path d="M4.5 12a7.5 7.5 0 0 1 13.1-5"/><path d="M17.6 3.5v3.6H14M6.4 20.5v-3.6H10"/>')}</button><button class="icone" data-a="fecha" title="Close">${ICONE.erro}</button></div>`;
  h += `<div class="info-janelas">${JANELAS_INFO.map(([id, nome, icone]) => `<button class="btn" data-janela="${id}">${icone}${nome}</button>`).join("")}</div>`;
  h += secaoMudancas() + secaoTarefas() + secaoPlano();
  h += secao("ambiente", "Environment", "", `
    <div class="info-linha">${svg('<rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M2.5 19h19"/>')}<span>This Mac</span><em>${esc(a.computador || "")}</em></div>
    <button class="info-linha clicavel" data-a="pasta" title="${esc(a.pasta || "")}">${ICONE.pasta}<span>${esc(nomePasta)}</span><em>${esc(a.pasta || "")}</em></button>
    ${a.ramo ? `<div class="info-linha">${ICONE.ramo}<span>${esc(a.ramo)}</span><em>branch</em></div>` : ""}
    ${a.modelo ? `<div class="info-linha">${svg('<path d="M12 3.5v3m0 11v3m8.5-8.5h-3m-11 0h-3m14-6-2.1 2.1M8.6 15.4l-2.1 2.1m0-11 2.1 2.1m6.8 6.8 2.1 2.1"/>')}<span>${esc(a.modelo)}</span></div>` : ""}`);
  if (c) {
    const usadas = c.categorias.filter((x) => x.tipo !== "deferred");
    const barra = usadas.map((x) => `<i style="width:${(x.tokens / c.max) * 100}%;background:${corCategoria(x.nome, x.tipo)}"></i>`).join("");
    const linhas = c.categorias.map((x) => `<div class="ctx-cat${x.tipo === "deferred" ? " adiada" : ""}"><i style="background:${corCategoria(x.nome, x.tipo)}"></i><span>${esc(x.nome)}</span><em>${k(x.tokens)}</em><b>${x.tipo === "deferred" ? "—" : ((x.tokens / c.max) * 100).toFixed(1) + "%"}</b></div>`).join("");
    h += secao("contexto", "Context", `${Math.round(c.pct)}%`, `
      <div class="ctx-topo"><b>${Math.round(c.pct)}% used</b><span>${k(c.total)} / ${k(c.max)}</span></div>
      <div class="ctx-barra">${barra}</div><div class="ctx-cats">${linhas}</div>
      <div class="ctx-base"><span>Compacts on its own near the limit</span><button class="btn" data-a="compacta"${rodando || !sessaoAtual ? " disabled" : ""}>Compact session</button></div>`);
  } else h += secao("contexto", "Context", "", `<p class="info-vazio">${dados?.erro ? "Couldn’t read the context right now." : carregando ? "Reading…" : "Open or start a conversation."}</p>`);
  const ok = con.filter((x) => x.estado === "connected").length;
  h += secao("conectores", "Connectors", con.length ? `${ok} of ${con.length}` : "", con.length
    ? con.map((x) => `<div class="con" title="${esc(x.erro)}"><i class="${x.estado}"></i><span>${esc(x.nome)}</span><em>${{ connected: "connected", failed: "failed", "needs-auth": "needs sign-in", pending: "connecting", disabled: "off" }[x.estado] || x.estado}</em></div>`).join("")
    : `<p class="info-vazio">No connectors set up.</p>`);
  h += secaoMemoria();
  const arquivos = typeof alteracoes === "function" ? [...alteracoes().keys()] : [];
  h += secao("saidas", "Outputs", arquivos.length ? String(arquivos.length) : "", arquivos.length
    ? arquivos.map((f) => `<div class="saida"><button class="clicavel" data-abre="${esc(f)}" title="${esc(f)}">${svg('<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>')}<span>${esc(f.split(/[\\/]/).pop())}</span></button><button class="icone" data-mostra="${esc(f)}" title="Show in Finder">${ICONE.pasta}</button></div>`).join("")
    : `<p class="info-vazio">No files changed in this conversation.</p>`);
  info.innerHTML = h;
  info.querySelectorAll(".info-cab").forEach((b) => (b.onclick = () => { const s = b.parentElement, id = s.dataset.sec; s.classList.toggle("aberta"); s.classList.contains("aberta") ? abertas.add(id) : abertas.delete(id); guarda("infoAbertas", [...abertas]); }));
  ligaSecoes();
  info.querySelectorAll("[data-janela]").forEach((b) => (b.onclick = () => ABRE_JANELINHA[b.dataset.janela]()));
  info.querySelector('[data-a="atualiza"]').onclick = atualizaInfo;
  info.querySelector('[data-a="fecha"]').onclick = () => alternaInfo(false);
  info.querySelector('[data-a="pasta"]')?.addEventListener("click", () => vivo.abrirArquivo(a.pasta));
  info.querySelector('[data-a="compacta"]')?.addEventListener("click", () => envia("/compact"));
  info.querySelectorAll("[data-abre]").forEach((b) => (b.onclick = () => vivo.abrirArquivo(b.dataset.abre)));
  info.querySelectorAll("[data-mostra]").forEach((b) => (b.onclick = () => vivo.abrirArquivo(b.dataset.mostra, true)));
}
function alternaInfo(v = !document.body.classList.contains("info-aberta")) {
  document.body.classList.toggle("info-aberta", v); guarda("infoAberta", v);
  botaoInfo.classList.toggle("on", v);
  if (v) { desenhaInfo(); atualizaInfo(); }
}
botaoInfo.onclick = () => alternaInfo();
addEventListener("keydown", (e) => { if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === "j") { e.preventDefault(); alternaInfo(); } });
vivo.aoEvento((ev) => { if (ev.tipo === "parado" || ev.tipo === "sessao") setTimeout(atualizaInfo, 400); });
// opening another conversation or folder refreshes it too
for (const id of ["nova", "pasta"]) $(id).addEventListener("click", () => setTimeout(atualizaInfo, 600));
lista.addEventListener("click", () => setTimeout(atualizaInfo, 800));
if (le("infoAberta", false)) alternaInfo(true);
