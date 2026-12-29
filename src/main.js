// Main process: the window, and the bridge to Claude Code through the Agent
// SDK. Every turn is a query() that resumes the conversation's session; its
// messages are forwarded to the window as small events, and tool permission
// requests wait for the person's answer in the window.

import { app, BrowserWindow, ipcMain, dialog, shell, globalShortcut, nativeImage, safeStorage } from "electron";
import { query as querySdk, listSessions, getSessionMessages, renameSession, deleteSession, forkSession, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { montaMenu } from "./menu.js";
import { mudancas, diffDoArquivo, prDoRamo } from "./git.js";
import { listaPasta, buscaArquivos, leArquivo, veArquivo, salvaArquivo, leTexto, salvaTexto } from "./arquivos.js";
import { abreTerminal, escreveTerminal, medeTerminal, leuTerminal, fechaTerminal, ocupadoTerminal, fechaTerminais } from "./terminal.js";
import { protegeWeb, protegeQuadros, fotoWeb } from "./web.js";
import { servidorWeb, largaPagina, FERRAMENTAS_WEB } from "./claude-web.js";

const here = path.dirname(fileURLToPath(import.meta.url));

// ---- which Claude Code runs, and how it signs in --------------------------------------
// The installer does not carry Claude Code: the app uses the one the person
// installed (the usual folders, the PATH, then the login shell's PATH). In
// development the SDK's own copy is the fallback. Sign-in is Claude Code's own
// login, or an Anthropic API key the person saves here (encrypted by the OS).
let claudeExe, pathShell = "";
const CASA = os.homedir();
const PASTAS_CLAUDE = [path.join(CASA, ".local", "bin"), path.join(CASA, ".claude", "local"), "/opt/homebrew/bin", "/usr/local/bin"];
const executavel = (c) => { try { fs.accessSync(c, fs.constants.X_OK); return fs.statSync(c).isFile(); } catch { return false; } };
// An app opened from Finder gets a minimal PATH; the login shell knows the
// real one (nvm, npm prefixes…). The marks tell it from whatever else the
// shell prints. It runs in a session of its own and has 3 s to answer.
function pathDoShell() {
  let sh = process.env.SHELL;
  try { sh ||= os.userInfo().shell; } catch {}
  const r = spawnSync(sh || "/bin/zsh", ["-i", "-l", "-c", "echo; echo @@vivo; /usr/bin/printenv PATH; echo @@vivo"], { encoding: "utf8", timeout: 3000, killSignal: "SIGKILL", detached: true, stdio: ["ignore", "pipe", "ignore"] });
  return /@@vivo\n(.+)\n@@vivo/.exec(r.stdout || "")?.[1].trim() || "";
}
function acharClaude() {
  if (claudeExe !== undefined) return claudeExe;
  const nasPastas = (pastas) => pastas.filter(path.isAbsolute).map((d) => path.join(d, "claude")).find(executavel);
  claudeExe = [process.env.CLAUDE_CODE_PATH].filter(Boolean).find(executavel) || nasPastas(PASTAS_CLAUDE);
  if (!claudeExe) claudeExe = (spawnSync("/usr/bin/which", ["claude"], { encoding: "utf8" }).stdout || "").trim() || undefined;
  if (!claudeExe) { pathShell = pathDoShell(); claudeExe = nasPastas(pathShell.split(":")) || null; }
  return claudeExe;
}
// The PATH Claude Code and what it starts get: a claude installed with npm
// needs the node that sits next to it.
const pathFilhos = (exe) => [...new Set([...(process.env.PATH || "").split(":"), exe && path.dirname(exe), ...pathShell.split(":"), ...PASTAS_CLAUDE, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].filter(Boolean))].join(":");
const temClaudeEmbutido = () => { try { return fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.resolve("@anthropic-ai/claude-agent-sdk"))), "..", "claude-agent-sdk-" + process.platform + "-" + process.arch)); } catch { return false; } };
function chaveApi() {
  if (!config.chaveApi) return "";
  try { return safeStorage.decryptString(Buffer.from(config.chaveApi, "base64")); } catch { return ""; }
}
// every query goes through here: the person's Claude Code and the chosen sign-in
function query(args) {
  const exe = acharClaude();
  if (!exe && !temClaudeEmbutido()) { claudeExe = undefined; throw new Error("Claude Code was not found on this Mac. Install it from code.claude.com/docs/en/setup, then try again."); }
  // options.env replaces the environment, so it starts from the app's own
  const extra = { env: { ...process.env, PATH: pathFilhos(exe) } };
  if (exe) extra.pathToClaudeCodeExecutable = exe;
  const chave = config.entrar === "chave" ? chaveApi() : "";
  if (chave) extra.env.ANTHROPIC_API_KEY = chave;
  // Claude Code drops background work ten minutes after the last reply. An
  // ultracode workflow can take longer: wait for it, until the person stops it.
  if (args.options?.settings?.ultracode) extra.env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS = "0";
  return querySdk({ ...args, options: { ...extra, ...args.options } });
}
const configPath = () => path.join(app.getPath("userData"), "config.json");

const TEMAS = {
  claude: "Claude Code", clouds: "Cloud Drift", lagoon: "Honu Lagoon", koi: "Koi Pond", jelly: "Jellyfish",
  boats: "Paper Boats", fireflies: "Fireflies", moonlit: "Moonlit", lareira: "Fireplace", chuva: "Lo-fi Rain",
  galaxia: "Distant Galaxy", sakura: "Sakura Garden", aurora: "Aurora", codigo: "Code Rain", arcade: "Arcade",
};

// The ASCII Magic pieces (ascii-magic-art, MIT), from the index that
// tools/indice-magia.mjs writes for the window.
const MAGIA = (() => {
  try {
    const s = fs.readFileSync(path.join(here, "renderer", "wallpapers", "magia-indice.js"), "utf8");
    const { cats, pecas } = JSON.parse(s.slice(s.indexOf("=") + 1).trim().replace(/;$/, ""));
    return { cats: Object.fromEntries(cats), pecas: new Map(pecas.map(([slug, nome, cat, nota, tags]) => [slug, { slug, nome, cat, nota, tags }])) };
  } catch { return { cats: {}, pecas: new Map() }; }
})();
function buscaMagia(busca = "", categoria = "") {
  const termos = busca.toLowerCase().split(/\s+/).filter(Boolean);
  const pontos = (p) => {
    if (categoria && p.cat !== categoria) return -1;
    if (!termos.length) return 1;
    const nome = p.nome.toLowerCase(), resto = `${p.slug} ${p.tags} ${p.nota} ${p.cat}`.toLowerCase();
    let n = 0;
    for (const t of termos) { const r = new RegExp("(^|[^a-z0-9])" + t.replace(/[^a-z0-9-]/g, "")); n += r.test(nome) ? 3 : r.test(resto) ? 1 : 0; }
    return n;
  };
  return [...MAGIA.pecas.values()].map((p) => [pontos(p), p]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).map(([, p]) => p);
}

let config = { cwd: path.join(app.getPath("home"), "Projects"), model: "", modo: "default", esforco: "" };
// Each window holds its own conversation: the session it shows and the turn
// running in it ({ q, ac }). The settings and the project folder are shared.
const janelas = new Map();   // webContents id -> { win, sessionId, atual, cwd }
let principal = null;        // the first window: global shortcut and test hooks
const J = (e) => janelas.get(e.sender.id);
const pendentes = new Map(); // permission request id -> { resolve, suggestions, input }

function lerConfig() {
  try { config = { ...config, ...JSON.parse(fs.readFileSync(configPath(), "utf8")) }; } catch {}
  if (!fs.existsSync(config.cwd)) config.cwd = app.getPath("home");
}
function salvarConfig() {
  try { fs.mkdirSync(path.dirname(configPath()), { recursive: true }); fs.writeFileSync(configPath(), JSON.stringify(config, null, 2)); } catch {}
}
const enviarEvento = (j, ev) => {
  if (process.env.VIVO_LOG) console.log("[evento]", ev.tipo, ev.tema || ev.nome || ev.ferramenta || ev.modelo || ev.detalhe || ev.texto || "");
  if (j?.win && !j.win.isDestroyed()) j.win.webContents.send("evento", ev);
};

// The themes, as tools Claude can call: suggest one (a card with Apply and
// Preview in the chat) or apply one right away. The same for the pieces of the
// ASCII Magic library, which Claude searches first.
const texto = (t) => ({ content: [{ type: "text", text: t }] });
const peca = (slug) => MAGIA.pecas.get(String(slug).trim().toLowerCase());
const semPeca = (slug) => ({ ...texto(`There is no piece "${slug}". Use buscar_fundo to find the right id.`), isError: true });
const servidorTemasPara = (j) => createSdkMcpServer({
  name: "claudinho",
  version: "0.2.0",
  instructions: `This app shows animated ASCII wallpapers behind the conversation. There are two kinds: Claudinho's ${Object.keys(TEMAS).length} themes (interactive, with music) and the ASCII Magic library, with ` +
    `${MAGIA.pecas.size} animations. When the person asks for a theme or a look, prefer a Claudinho theme if one fits; otherwise use buscar_fundo (search in English: the library's names and tags are in English) and then sugerir_fundo or aplicar_fundo. ` +
    "Use the sugerir tools to show a card (the person decides whether to apply it), and the aplicar tools only if they ask you to apply it directly. Claudinho themes: " +
    Object.entries(TEMAS).map(([id, nome]) => `${id} (${nome})`).join(", ") + ". Library categories: " + Object.entries(MAGIA.cats).map(([id, nome]) => `${id} (${nome})`).join(", ") + ".",
  tools: [
    tool("sugerir_tema", "Shows a card for the theme in the conversation, with an animated preview and the Apply and Preview buttons.", { tema: z.enum(Object.keys(TEMAS)) },
      async ({ tema }) => { enviarEvento(j, { tipo: "cartao_tema", tema }); return texto(`Card for the ${TEMAS[tema]} theme shown. The person decides whether to apply it.`); }, { alwaysLoad: true }),
    tool("aplicar_tema", "Applies the theme to the app background now.", { tema: z.enum(Object.keys(TEMAS)) },
      async ({ tema }) => { enviarEvento(j, { tipo: "aplicar_tema", tema }); return texto(`${TEMAS[tema]} theme applied.`); }, { alwaysLoad: true }),
    tool("buscar_fundo", "Searches the ASCII Magic library for animations by English words (e.g. ocean night, cat, rain, galaxy) and/or category. Returns up to 15 pieces: id, name, category and description.",
      { busca: z.string().describe("English words; empty to list the category"), categoria: z.string().optional().describe("Category id, optional") },
      async ({ busca, categoria }) => {
        const r = buscaMagia(busca, categoria || "").slice(0, 15);
        return texto(r.length ? r.map((p) => `${p.slug} — ${p.nome} (${p.cat}): ${p.nota}`).join("\n") : "Nothing found. Try other English words or another category.");
      }, { alwaysLoad: true }),
    tool("sugerir_fundo", "Shows a card for a library animation in the conversation, with Apply and Preview.", { peca: z.string().describe("Piece id, from buscar_fundo") },
      async ({ peca: id }) => { const p = peca(id); if (!p) return semPeca(id); enviarEvento(j, { tipo: "cartao_arte", chave: `magia:${p.slug}` }); return texto(`Card for ${p.nome} shown. The person decides whether to apply it.`); }, { alwaysLoad: true }),
    tool("aplicar_fundo", "Applies a library animation to the app background now.", { peca: z.string().describe("Piece id, from buscar_fundo") },
      async ({ peca: id }) => { const p = peca(id); if (!p) return semPeca(id); enviarEvento(j, { tipo: "aplicar_arte", chave: `magia:${p.slug}` }); return texto(`${p.nome} applied to the background.`); }, { alwaysLoad: true }),
  ],
});
const FERRAMENTAS_TEMA = ["sugerir_tema", "aplicar_tema", "buscar_fundo", "sugerir_fundo", "aplicar_fundo"].map((n) => `mcp__claudinho__${n}`);

// The Browser tab, as tools too (claude-web.js). A site that isn't on this Mac
// waits for the person's yes in the same card as any other request, once, until
// the app closes.
const sitesLivres = new Set();
const pedeSite = (j, site, url) => new Promise((resolve) => {
  const id = crypto.randomUUID();
  pendentes.set(id, { j, toolName: "web_site", resolve: ({ behavior }) => { if (behavior === "allow") sitesLivres.add(site); resolve(behavior === "allow"); } });
  enviarEvento(j, { tipo: "permissao", id, ferramenta: "web_site", entrada: { site, url }, motivo: "Claude will be able to read, click and type there, as whoever is signed in to that site in this Browser. Allowed until you close the app.", temSempre: false });
});
function largaSites(j) {
  for (const [id, p] of pendentes) if (p.j === j && p.toolName === "web_site") { pendentes.delete(id); p.resolve({ behavior: "deny" }); enviarEvento(j, { tipo: "permissao_fim", id }); }
}
// `vez` is one turn: what it left waiting must not run in the next one, and it
// stays in the mode it started in, whatever is chosen meanwhile for the next.
function servidorWebPara(j, vez) {
  const ativo = () => j.atual?.vez === vez && !j.atual.parando && !j.atual.ac.signal.aborted;
  return servidorWeb({ win: j.win, ativo, soLer: () => vez.plano, livre: (site) => sitesLivres.has(site), pede: (site, url) => pedeSite(j, site, url), avisa: (ev) => { if (ativo()) enviarEvento(j, ev); } });
}

// Attachments: images go to Claude as image blocks (read here when they come
// as a path), every file with a path is also listed so Claude can open it.
const IMAGEM = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };
// Each message goes with an id of ours, so the window can later undo the file
// changes made after it (file checkpoints are kept per user message). Slash
// commands go as plain text, which is how Claude Code runs them.
function montaPrompt(texto, anexos = [], uuid) {
  if (!anexos.length && texto.startsWith("/")) return texto;
  const imagens = [], caminhos = [];
  for (const a of anexos) {
    let { dados, mime } = a;
    if (a.caminho) {
      caminhos.push(a.caminho);
      const tipo = IMAGEM[path.extname(a.caminho).toLowerCase()];
      try { if (tipo && fs.statSync(a.caminho).size <= 5 * 1024 * 1024) { dados = fs.readFileSync(a.caminho).toString("base64"); mime = tipo; } } catch {}
    }
    if (dados && Object.values(IMAGEM).includes(mime)) imagens.push({ type: "image", source: { type: "base64", media_type: mime, data: dados } });
  }
  let t = texto;
  if (caminhos.length) t += `${t ? "\n\n" : ""}Attached files:\n${caminhos.map((c) => `- ${c}`).join("\n")}`;
  const conteudo = imagens.length ? [...imagens, { type: "text", text: t || "See the attached image." }] : t;
  const mensagem = { type: "user", uuid, message: { role: "user", content: conteudo }, parent_tool_use_id: null };
  return (async function* () { yield mensagem; })();
}

// A short title for a new conversation, from its first exchange: a small
// model, no tools, no settings, and nothing saved as a session of its own.
async function tituloAutomatico(j, id, pergunta, resposta) {
  let titulo = "";
  const dir = j.cwd;
  try {
    for await (const m of query({
      prompt: `Write a short title for this conversation: 2 to 6 words, in the same language as the request, no quotes, no final period.\n\nRequest: ${pergunta.slice(0, 600)}\n\nReply: ${resposta.slice(0, 600)}`,
      options: { cwd: dir, model: "haiku", tools: [], maxTurns: 1, persistSession: false, settingSources: [], systemPrompt: "You reply only with a short title, in the same language as the request." },
    })) if (m.type === "result" && m.subtype === "success") titulo = String(m.result || "").split("\n")[0].replace(/^["'“”*#\s]+|["'“”*.\s]+$/g, "").slice(0, 60);
  } catch {}
  if (!titulo) return;
  try { await renameSession(id, titulo, { dir }); enviarEvento(j, { tipo: "titulo", id, titulo }); } catch {}
}

// The models the installed Claude Code offers, asked every time because it
// updates itself while the app is open (an idle query answers in a moment and
// spends nothing). `overflow` marks the older ones, which its own picker keeps
// under "More models"; `resolve` is the full name behind a short one like "opus".
async function modelos(j) {
  const ac = new AbortController();
  let solta;
  const espera = new Promise((r) => (solta = r));
  const q = query({ prompt: (async function* () { await espera; })(), options: { cwd: j.cwd, abortController: ac, persistSession: false, strictMcpConfig: true, settings: { disableAllHooks: true } } });
  try {
    const lista = await q.supportedModels();
    const uso = (await q.getSettings?.().catch(() => null))?.applied;
    const niveis = (m) => m?.supportedEffortLevels || [];
    const emUso = lista.find((m) => m.value !== "default" && m.resolvedModel === uso?.model);
    // The "default" row names Claude Code's own default, but a model saved in
    // the person's settings comes first: say the one that will run.
    const padrao = (m) => ({ valor: "", resolve: uso?.model || m.resolvedModel || "", nome: "Default", antigo: false,
      ...(!uso?.model || uso.model === m.resolvedModel ? { descricao: m.description || "", esforcos: niveis(m) } : { descricao: `${emUso?.displayName || uso.model} · From your Claude Code settings`, esforcos: emUso ? niveis(emUso) : null }) });
    return {
      modelos: lista.map((m) => (m.value === "default" ? padrao(m) : { valor: m.value, resolve: m.resolvedModel || "", nome: m.displayName, descricao: m.description || "", antigo: !!m.overflow, esforcos: niveis(m) })),
      // refused on a model that could run it: workflows are turned off
      semWorkflows: uso?.ultracodeAvailable === false && niveis(emUso).includes("xhigh"),
    };
  } finally { solta(); ac.abort(); q.return?.().catch(() => {}); }
}

// Claude Code's own slash commands, with descriptions. They come from a
// running query, so when no turn is running a short idle one is opened just to
// ask (no message is sent, nothing is spent); the list is kept per folder.
const comandosPorPasta = new Map();
async function comandos(j) {
  const cwd = j?.cwd || config.cwd;
  if (comandosPorPasta.has(cwd)) return comandosPorPasta.get(cwd);
  let lista = [];
  if (j?.atual) lista = await j.atual.q.supportedCommands();
  else {
    const ac = new AbortController();
    let solta;
    const espera = new Promise((r) => (solta = r));
    const q = query({ prompt: (async function* () { await espera; })(), options: { cwd, abortController: ac, settings: { disableAllHooks: true }, systemPrompt: { type: "preset", preset: "claude_code" } } });
    try { lista = await q.supportedCommands(); } finally { solta(); ac.abort(); q.return?.().catch(() => {}); }
  }
  const r = lista.map((c) => ({ nome: c.name, descricao: c.description || "", dica: c.argumentHint || "" }));
  comandosPorPasta.set(cwd, r);
  return r;
}

// Animations made in ASCII Motion (ascii-motion.app): its JSON export, a saved
// session (.asciimtn, flat frames) or plain text, reduced to frames of lines
// with their colours and kept in the app's data folder.
const pastaMotion = () => path.join(app.getPath("userData"), "motion");
const cores = (v) => { if (!v) return {}; if (typeof v === "string") { try { return JSON.parse(v); } catch { return {}; } } return v; };
function leMotion(conteudo, nomeArquivo) {
  const nome = path.basename(nomeArquivo).replace(/\.(json|asciimtn|txt)$/i, "");
  let o = null;
  try { o = JSON.parse(conteudo); } catch {}
  let anim;
  if (o && Array.isArray(o.frames) && o.canvas) {
    const fps = o.animation?.frameRate || 12;
    anim = { nome: o.metadata?.title || nome, w: o.canvas.width, h: o.canvas.height, fundo: o.canvas.backgroundColor, quadros: o.frames.map((f) => ({
      linhas: Array.isArray(f.content) ? f.content.map(String) : String(f.contentString ?? f.content ?? "").split("\n"),
      fg: cores(f.colors?.foreground), bg: cores(f.colors?.background), dur: f.duration || 1000 / fps })) };
  } else if (o && Array.isArray(o.animation?.frames) && o.canvas) {
    const w = o.canvas.width, h = o.canvas.height, fps = o.animation.frameRate || 12;
    anim = { nome: o.name || nome, w, h, fundo: o.canvas.canvasBackgroundColor, quadros: o.animation.frames.map((f) => {
      const linhas = Array.from({ length: h }, () => Array(w).fill(" ")), fg = {}, bg = {};
      for (const [k, c] of Object.entries(f.data || {})) {
        const [x, y] = k.split(",").map(Number);
        if (!(x >= 0 && x < w && y >= 0 && y < h) || !c) continue;
        linhas[y][x] = c.char || " ";
        if (c.color) fg[k] = c.color;
        if (c.bgColor && c.bgColor !== "transparent") bg[k] = c.bgColor;
      }
      return { linhas: linhas.map((l) => l.join("").replace(/\s+$/, "")), fg, bg, dur: f.duration || 1000 / fps };
    }) };
  } else if (o) {
    throw new Error("This ASCII Motion file has layers. In ASCII Motion, use Export → JSON and import the .json file.");
  } else {
    const quadros = conteudo.replace(/\r/g, "").split(/\n-{3,}\n/).map((q) => ({ linhas: q.split("\n"), fg: {}, bg: {}, dur: 100 }));
    anim = { nome, w: 0, h: 0, quadros };
  }
  anim.quadros = anim.quadros.filter((q) => q.linhas.length).slice(0, 3000);
  if (!anim.quadros.length) throw new Error("There are no frames in this file.");
  anim.w = Math.min(400, Math.max(anim.w || 0, ...anim.quadros.map((q) => Math.max(0, ...q.linhas.map((l) => [...l].length)))));
  anim.h = Math.min(400, Math.max(anim.h || 0, ...anim.quadros.map((q) => q.linhas.length)));
  if (!anim.fundo || anim.fundo === "transparent") anim.fundo = "#0d0d0f";
  return anim;
}
function importaMotion(arquivo) {
  if (fs.statSync(arquivo).size > 40 * 1024 * 1024) throw new Error("This file is too large (40 MB max).");
  const anim = leMotion(fs.readFileSync(arquivo, "utf8"), arquivo);
  const base = anim.nome.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "animation";
  anim.id = `${base}-${crypto.randomBytes(3).toString("hex")}`;
  fs.mkdirSync(pastaMotion(), { recursive: true });
  fs.writeFileSync(path.join(pastaMotion(), anim.id + ".json"), JSON.stringify(anim));
  return { id: anim.id, nome: anim.nome, quadros: anim.quadros.length };
}
const idMotion = (id) => String(id).replace(/[^a-z0-9-]/g, "");

// Personal files: backgrounds (images, GIFs, videos), sounds, music, fonts and
// the app icon, copied into the app's data folder so they keep working if the
// originals move. The window gets them back as file:// URLs.
const TIPOS = {
  fundos: { nome: "Image, GIF or video", um: "an image, GIF or video", ext: ["png", "jpg", "jpeg", "webp", "gif", "avif", "mp4", "webm", "mov", "m4v"] },
  sons: { nome: "Sound", um: "a sound", ext: ["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus"] },
  musica: { nome: "Music", um: "music", ext: ["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus"] },
  fontes: { nome: "Font", um: "a font", ext: ["ttf", "otf", "woff", "woff2"] },
  icone: { nome: "Icon", um: "an icon", ext: ["png", "ico", "jpg", "jpeg"] },
};
const pastaPessoal = (tipo) => path.join(app.getPath("userData"), "pessoal", tipo);
const itemPessoal = (tipo, arquivo) => ({ id: arquivo, nome: arquivo.replace(/^[0-9a-f]{6}-/, "").replace(/\.[^.]+$/, ""), url: pathToFileURL(path.join(pastaPessoal(tipo), arquivo)).href, ext: path.extname(arquivo).slice(1).toLowerCase() });
function listaPessoal(tipo) {
  if (!TIPOS[tipo]) return [];
  let itens = [];
  try { itens = fs.readdirSync(pastaPessoal(tipo)).filter((f) => TIPOS[tipo].ext.includes(path.extname(f).slice(1).toLowerCase())).map((f) => itemPessoal(tipo, f)); } catch {}
  return itens;
}
function copiaPessoal(tipo, origem, nome) {
  const ext = path.extname(origem).slice(1).toLowerCase();
  if (!TIPOS[tipo]?.ext.includes(ext)) throw new Error(`A .${ext} file can't be used as ${TIPOS[tipo]?.um || tipo}.`);
  const base = (nome || path.basename(origem, path.extname(origem))).replace(/[^\p{L}\p{N} _().-]+/gu, "").trim().slice(0, 60) || "Untitled";
  const arquivo = `${crypto.randomBytes(3).toString("hex")}-${base}.${ext}`;
  fs.mkdirSync(pastaPessoal(tipo), { recursive: true });
  fs.copyFileSync(origem, path.join(pastaPessoal(tipo), arquivo));
  return itemPessoal(tipo, arquivo);
}
const arquivoPessoal = (tipo, id) => path.join(pastaPessoal(tipo), path.basename(String(id)));

// The Dock icon: the person's own, or the default one.
function aplicaIcone() {
  const id = config.visual?.icone;
  let img = id ? nativeImage.createFromPath(arquivoPessoal("icone", id)) : null;
  if (!img || img.isEmpty()) img = nativeImage.createFromPath(path.join(here, "icone-512.png"));
  try { app.dock.setIcon(img); } catch {}
}

// What Claude runs beside the conversation: agents and background commands.
function tarefa(j, m) {
  if (m.ambient || m.skip_transcript) return;
  j.tarefas ??= new Map();
  const id = m.task_id, p = m.patch || {}, u = m.usage || {};
  if (m.subtype === "task_started") j.tarefas.set(id, { tipo: m.task_type });
  const t = j.tarefas.get(id); if (!t) return;
  if (m.output_file) t.saida = m.output_file;
  enviarEvento(j, { tipo: "tarefa", id, descricao: m.description ?? p.description, tarefaTipo: m.task_type, agente: m.subagent_type ?? m.workflow_name, instrucao: m.prompt?.slice(0, 20000), fundo: m.is_backgrounded ?? p.is_backgrounded,
    estado: m.status ?? p.status ?? (m.subtype === "task_started" ? "running" : undefined), resumo: m.summary ?? p.error, tokens: u.total_tokens, ferramentas: u.tool_uses, ms: u.duration_ms ?? m.duration_ms });
}

async function turno(j, texto, anexos) {
  const ev = (x) => enviarEvento(j, x);
  const ac = new AbortController(), uuid = crypto.randomUUID(), geral = config.visual?.geral || {};
  const novo = !j.sessionId;
  let resposta = "";
  const vez = { plano: config.modo === "plan" };
  const prompt = montaPrompt(texto, anexos, uuid);
  const q = query({
    prompt,
    options: {
      cwd: j.cwd,
      model: config.model || undefined,
      resume: j.sessionId || undefined,
      permissionMode: config.modo || "default",
      effort: config.esforco || undefined,
      settings: j.ultracode ? { ultracode: true } : undefined,
      enableFileCheckpointing: true,
      thinking: geral.raciocinio === false ? undefined : { type: "adaptive", display: "summarized" },
      includePartialMessages: true,
      abortController: ac,
      systemPrompt: { type: "preset", preset: "claude_code" },
      mcpServers: { claudinho: servidorTemasPara(j), "claudinho-browser": servidorWebPara(j, vez) },
      allowedTools: [...FERRAMENTAS_TEMA, ...FERRAMENTAS_WEB],
      canUseTool: (toolName, input, { signal, suggestions, decisionReason }) => new Promise((resolve) => {
        const id = crypto.randomUUID();
        pendentes.set(id, { resolve, suggestions, input, j, toolName });
        // Claude asking the person something: the choices become a form.
        if (toolName === "AskUserQuestion") ev({ tipo: "pergunta", id, perguntas: input.questions || [] });
        else ev({ tipo: "permissao", id, ferramenta: toolName, entrada: input, motivo: decisionReason ?? null, temSempre: !!suggestions?.length });
        signal.addEventListener("abort", () => {
          if (pendentes.delete(id)) { resolve({ behavior: "deny", message: "Canceled." }); ev({ tipo: "permissao_fim", id }); }
        });
      }),
    },
  });
  j.atual = { q, ac, vez };
  let contexto = 0;
  ev({ tipo: "inicio", uuid: typeof prompt === "string" ? null : uuid });
  try {
    for await (const msg of q) {
      if (msg.type === "result") {
        j.atual.respondeu = true;
        // stopped while replying: what is still running a moment later is background work
        if (j.atual.parando) setTimeout(() => ac.abort(), 1500);
      }
      else if (msg.type === "stream_event" && !msg.parent_tool_use_id) j.atual.respondeu = false;
      if (msg.session_id && msg.session_id !== j.sessionId) { j.sessionId = msg.session_id; ev({ tipo: "sessao", id: j.sessionId }); }
      if (msg.type === "system" && msg.subtype === "status" && msg.permissionMode) vez.plano = msg.permissionMode === "plan";   // Claude can enter Plan mode by itself
      if (msg.type === "system" && msg.subtype === "thinking_tokens") {
        ev({ tipo: "pensando", tokens: msg.estimated_tokens });
      } else if (msg.type === "system" && /^task_(started|progress|updated|notification)$/.test(msg.subtype)) {
        tarefa(j, msg);
      } else if (msg.type === "system" && msg.subtype === "init") {
        ev({ tipo: "info", modelo: msg.model, cwd: msg.cwd, modo: msg.permissionMode });
      } else if (msg.type === "stream_event" && !msg.parent_tool_use_id) {
        const e = msg.event;
        if (e.type === "content_block_start" && e.content_block.type === "text") ev({ tipo: "texto_inicio" });
        if (e.type === "content_block_delta" && e.delta.type === "text_delta") { resposta += e.delta.text; ev({ tipo: "texto", delta: e.delta.text }); }
        if (e.type === "content_block_start" && e.content_block.type === "thinking") ev({ tipo: "raciocinio_inicio" });
        if (e.type === "content_block_delta" && e.delta.type === "thinking_delta") ev({ tipo: "raciocinio", delta: e.delta.thinking });
      } else if (msg.type === "assistant" && !msg.parent_tool_use_id) {
        for (const b of msg.message.content) {
          if (b.type === "tool_use") ev({ tipo: "ferramenta", id: b.id, nome: b.name, entrada: b.input });
        }
        // The id of a reply with text, so the window can branch from it.
        if (msg.message.content.some((b) => b.type === "text" && b.text.trim())) ev({ tipo: "marca", uuid: msg.uuid });
        // What the last request carried is how full the context is.
        const u = msg.message.usage;
        if (u) contexto = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
        if (msg.error) ev({ tipo: "erro", texto: `API error: ${msg.error}` });
      } else if (msg.type === "user" && !msg.parent_tool_use_id && Array.isArray(msg.message?.content)) {
        for (const b of msg.message.content) {
          if (b.type === "tool_result") {
            const corpo = typeof b.content === "string" ? b.content : (b.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
            ev({ tipo: "ferramenta_fim", id: b.tool_use_id, erro: !!b.is_error, saida: corpo.slice(0, 4000) });
          }
        }
      } else if (msg.type === "rate_limit_event") {
        ev({ tipo: "limite", info: msg.rate_limit_info });
      } else if (msg.type === "result") {
        ev({ tipo: "fim", ok: msg.subtype === "success" && !msg.is_error, duracao: msg.duration_ms, detalhe: msg.subtype, parou: !!j.atual.parando });
        const usos = Object.values(msg.modelUsage || {});
        const janela = Math.max(0, ...usos.map((m) => m.contextWindow || 0));
        const saida = usos.reduce((n, m) => n + (m.outputTokens || 0), 0);
        if (janela && contexto) ev({ tipo: "uso", contexto, janela, saida });
      }
    }
  } catch (err) {
    // after Stop, Claude Code reports an error and quits: that is not a failure
    if (!ac.signal.aborted && !j.atual.parando) ev({ tipo: "erro", texto: String(err?.message || err) });
  } finally {
    j.atual = null; largaSites(j); largaPagina(j.win);
    ev({ tipo: "parado" });
    if (novo && j.sessionId && geral.titulo !== false && resposta && !texto.startsWith("/")) tituloAutomatico(j, j.sessionId, texto, resposta);
  }
}

// History of a Claude Code session, reduced to what the window draws. Messages
// Claude Code injects, and its own interruption marker, are not the person's.
const INTERROMPIDO = /^\s*\[Request interrupted by user(?: for tool use)?\]\s*$/;
const PROJETOS = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(CASA, ".claude"), "projects");
function arquivoDaSessao(id, dir) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const em = (d) => path.join(PROJETOS, d, id + ".jsonl");
  const daqui = dir && em(dir.replace(/[^a-zA-Z0-9]/g, "-"));
  if (daqui && fs.existsSync(daqui)) return daqui;
  return fs.readdirSync(PROJETOS).map(em).find((a) => fs.existsSync(a)) || null;
}
// Every message of a conversation, in order. Each line points at the one
// before it, but when Claude Code compacts the context the link is cut and only
// `logicalParentUuid` says what came before. The SDK's reader stops at that cut
// and returns the part after the last compaction, so the file is read here: a
// piece at a time, since a long one would hold up every window (and only at
// "\n": readline also cuts at U+2028, which JSON leaves inside a string).
async function mensagens(id, dir) {
  const arquivo = arquivoDaSessao(id, dir);
  if (!arquivo) return getSessionMessages(id, dir ? { dir } : undefined);
  const linhas = [], onde = new Map();
  const le = (l) => {
    if (!l) return;
    let m; try { m = JSON.parse(l); } catch { return; }
    if (m.uuid && !m.isSidechain) { onde.set(m.uuid, linhas.length); linhas.push(m); }
  };
  let resto = "";
  for await (const pedaco of fs.createReadStream(arquivo, { encoding: "utf8", highWaterMark: 1 << 19 })) {
    const ls = pedaco.split("\n"); ls[0] = resto + ls[0]; resto = ls.pop();
    ls.forEach(le);
  }
  le(resto);
  const fala = (m) => m.type === "user" || m.type === "assistant";
  const antes = (i) => { do i--; while (i >= 0 && !fala(linhas[i])); return i; };
  const caminho = new Set(), respostas = new Set();
  for (let i = antes(linhas.length); i >= 0 && !caminho.has(i);) {
    const m = linhas[i], pai = m.parentUuid || m.logicalParentUuid;
    caminho.add(i); if (m.type === "assistant" && m.message?.id) respostas.add(m.message.id);
    if (!pai) break;
    i = onde.get(pai) ?? antes(i);
  }
  // tools called together are lines of one reply, and the links pass through only one of them
  return linhas.filter((m, i) => caminho.has(i) || (m.type === "assistant" && respostas.has(m.message?.id)));
}
// What the person typed, from what Claude Code stored: notes meant for Claude
// go away, a slash or "!" command is written as it was, pasted text loses its
// marks. "" for the messages the app or Claude Code wrote by themselves.
function digitado(bruto) {
  const t = bruto.replace(/<system-reminder>[^]*?<\/system-reminder>/g, "").replace(/<\/?pasted_content\b[^>]*>/g, "").trim();
  const entre = (tag) => new RegExp(`<${tag}>([^]*?)</${tag}>`).exec(t)?.[1].trim() || "";
  if (/^<command-(name|message)>/.test(t)) return `${entre("command-name")} ${entre("command-args")}`.trim();
  if (t.startsWith("<bash-input>")) return "!" + entre("bash-input");
  return /^<[a-z]+(-[a-z]+)+>/.test(t) || INTERROMPIDO.test(t) ? "" : t;
}
async function historico(id, dir) {
  const msgs = await mensagens(id, dir);
  const out = [];
  for (const m of msgs) {
    if (m.parent_tool_use_id) continue;
    if (m.subtype === "compact_boundary") { out.push({ papel: "resumo" }); continue; }
    // what the person sent while Claude was working is kept as an attachment
    const f = m.attachment;
    if (f?.type === "queued_command" && f.commandMode === "prompt" && !f.isMeta && (f.origin?.kind ?? "human") === "human") {
      const partes = Array.isArray(f.prompt) ? f.prompt : [{ type: "text", text: String(f.prompt || "") }];
      const texto = digitado(partes.filter((b) => b.type === "text").map((b) => b.text).join("\n")), imagens = partes.filter((b) => b.type === "image").length;
      if (texto || imagens) out.push({ papel: "eu", texto, imagens, uuid: f.source_uuid, quando: f.timestamp || m.timestamp });
      continue;
    }
    const c = m.message?.content;
    if (m.isMeta || m.is_meta || m.isCompactSummary) continue;
    const quando = m.timestamp;
    if (m.type === "user") {
      if ((m.origin?.kind ?? "human") !== "human") continue;
      const partes = Array.isArray(c) ? c : [{ type: "text", text: String(c || "") }];
      const texto = digitado(partes.filter((b) => b.type === "text").map((b) => b.text).join("\n")), imagens = partes.filter((b) => b.type === "image").length;
      if (texto || imagens) out.push({ papel: "eu", texto, imagens, uuid: m.uuid, quando });
    } else if (m.type === "assistant" && Array.isArray(c)) {
      for (const b of c) {
        if (b.type === "text" && b.text.trim()) out.push({ papel: "claude", texto: b.text, uuid: m.uuid });
        if (b.type === "tool_use") out.push({ papel: "ferramenta", nome: b.name, entrada: b.input });
      }
    }
  }
  return out;
}

// A window; with a session id it opens straight on that conversation.
let testesFeitos = false;    // the VIVO_* hooks run once, not in every reopened window
function criarJanela(sessao) {
  const win = new BrowserWindow({
    width: sessao ? 1180 : 1440, height: sessao ? 820 : 920, minWidth: 940, minHeight: 620,
    backgroundColor: "#262624",
    title: config.visual?.nome || "Claudinho",
    // the traffic lights, 14 px high, centred in the 46 px top bar
    titleBarStyle: "hiddenInset", trafficLightPosition: { x: 16, y: 16 },
    webPreferences: { preload: path.join(here, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true, offscreen: !!process.env.VIVO_GRAVAR },
  });
  // VIVO_GRAVAR="pasta" (tests and demo videos): the window renders offscreen
  // at 30 fps and, between "@@gravar:on" and "@@gravar:off" logged by the page,
  // each frame is saved as a JPEG with its time, for ffmpeg.
  if (process.env.VIVO_GRAVAR && !principal) {
    const dir = process.env.VIVO_GRAVAR, tempos = [];
    let gravando = false, n = 0, t0 = 0;
    fs.mkdirSync(dir, { recursive: true });
    win.webContents.setFrameRate(30);
    win.webContents.on("console-message", (e) => {
      if (e.message === "@@gravar:on") { gravando = true; t0 = performance.now(); }
      if (e.message === "@@gravar:off") { gravando = false; fs.writeFileSync(path.join(dir, "tempos.json"), JSON.stringify(tempos)); }
    });
    win.webContents.on("paint", (_e, _r, img) => {
      if (!gravando) return;
      const nome = String(n++).padStart(5, "0") + ".jpg";
      tempos.push([nome, Math.round(performance.now() - t0)]);
      fs.writeFile(path.join(dir, nome), img.toJPEG(90), () => {});
    });
  }
  // (VIVO_PASTA: a folder for test runs, never saved)
  const j = { win, sessionId: null, atual: null, cwd: (!principal && process.env.VIVO_PASTA) || config.cwd }, id = win.webContents.id;
  janelas.set(id, j);
  if (!principal) principal = j;
  win.on("closed", () => {
    if (j.atual) j.atual.ac.abort();
    j.btw?.abort();
    janelas.delete(id);
    if (principal === j) principal = janelas.values().next().value || null;
  });
  // in full screen the traffic lights go away and app.css takes their room back
  const telaCheia = () => win.webContents.send("tela_cheia", win.isFullScreen());
  win.on("enter-full-screen", telaCheia); win.on("leave-full-screen", telaCheia);
  win.webContents.on("did-finish-load", telaCheia);
  protegeWeb(win); protegeQuadros(win);
  win.loadFile(path.join(here, "renderer", "index.html"), sessao ? { query: { sessao } } : undefined);
  aplicaIcone();
  win.on("page-title-updated", (e) => { if (config.visual?.nome) { e.preventDefault(); win.setTitle(config.visual.nome); } });
  // Window warnings and errors reach the terminal, where `npm start` shows them.
  win.webContents.on("console-message", (e) => { if (e.level === "warning" || e.level === "error") console.log(`[janela ${e.level}] ${e.message} (${e.sourceId}:${e.lineNumber})`); });
  win.webContents.on("render-process-gone", (_e, d) => console.log(`[janela] caiu: ${d.reason} (${d.exitCode})`));
  win.webContents.on("unresponsive", () => console.log("[janela] travou"));
  win.webContents.on("did-finish-load", () => {
    console.log("[janela] carregada");
    if (j !== principal || sessao || testesFeitos) return;
    testesFeitos = true;
    // VIVO_TESTE="..." sends that message on start: an end-to-end check.
    // VIVO_MOTION="arquivo" imports an ASCII Motion file on start.
    if (process.env.VIVO_MOTION) { try { console.log("[motion]", importaMotion(process.env.VIVO_MOTION)); } catch (e) { console.log("[motion] erro:", e.message); } }
    // VIVO_JS="expressão" runs in the window after load and prints the result;
    // VIVO_FOTO="arquivo.png" saves a picture of the window right after.
    // VIVO_TAMANHO="1024x700" sets the window size for the test.
    if (process.env.VIVO_TAMANHO) { const [w, h] = process.env.VIVO_TAMANHO.split("x").map(Number); win.setSize(w, h); }
    // VIVO_METRICAS=1 prints the CPU each process used while the expression ran.
    if (process.env.VIVO_JS) win.webContents.setBackgroundThrottling(false), win.moveTop(), setTimeout(async () => {
      if (process.env.VIVO_METRICAS) app.getAppMetrics();
      try { console.log("[js]", JSON.stringify(await win.webContents.executeJavaScript(process.env.VIVO_JS, true))); } catch (e) { console.log("[js] erro:", e.message); }
      if (process.env.VIVO_METRICAS) {
        const m = app.getAppMetrics(), por = {};
        for (const p of m) por[p.type] = (por[p.type] || 0) + p.cpu.percentCPUUsage;
        console.log("[metricas]", JSON.stringify(Object.fromEntries(Object.entries(por).map(([k, v]) => [k, +v.toFixed(1)]))), "total", m.reduce((a, p) => a + p.cpu.percentCPUUsage, 0).toFixed(1));
      }
      if (process.env.VIVO_FOTO && !win.isDestroyed()) fs.writeFileSync(process.env.VIVO_FOTO, (await win.webContents.capturePage()).toPNG());
    }, 4500);
    if (process.env.VIVO_TESTE) turno(j, process.env.VIVO_TESTE, process.env.VIVO_ANEXO ? [{ caminho: process.env.VIVO_ANEXO }] : []);
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  return j;
}
// A conversation running in another window can't be opened to send here too.
const emOutra = (j, id) => [...janelas.values()].some((o) => o !== j && o.sessionId === id && o.atual);

ipcMain.handle("estado", (e) => ({ ...config, ultracode: !!J(e).ultracode, cwd: J(e).cwd, sessionId: J(e).sessionId, rodando: !!J(e).atual, temas: TEMAS, janelas: janelas.size }));
ipcMain.handle("enviar", (e, texto, anexos) => {
  const j = J(e);
  if (j.atual) return false;
  if (j.sessionId && emOutra(j, j.sessionId)) { enviarEvento(j, { tipo: "erro", texto: "This conversation is running in another window. Wait for it to finish." }); return false; }
  turno(j, String(texto), Array.isArray(anexos) ? anexos : []); return true;
});
ipcMain.handle("janela_nova", (_e, sessao) => { criarJanela(sessao || undefined); });
ipcMain.handle("modelos", async (e) => { try { return await modelos(J(e)); } catch (e) { console.log("[modelos]", e?.message || e); return null; } });
ipcMain.handle("comandos", async (e) => { try { return await comandos(J(e)); } catch (e) { console.log("[comandos]", e?.message || e); return []; } });
ipcMain.handle("anexar", async (e) => {
  const r = await dialog.showOpenDialog(J(e).win, { title: "Attach files", defaultPath: J(e).cwd, properties: ["openFile", "multiSelections"] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle("motion_importar", async (e, caminho) => {
  let arquivo = caminho;
  if (!arquivo) {
    const r = await dialog.showOpenDialog(J(e).win, { title: "Import an ASCII Motion animation", filters: [{ name: "ASCII Motion", extensions: ["json", "asciimtn", "txt"] }], properties: ["openFile"] });
    if (r.canceled || !r.filePaths[0]) return null;
    arquivo = r.filePaths[0];
  }
  try { return importaMotion(arquivo); } catch (e) { return { erro: String(e?.message || e) }; }
});
ipcMain.handle("motion_lista", () => {
  try { return fs.readdirSync(pastaMotion()).filter((f) => f.endsWith(".json")).map((f) => { const a = JSON.parse(fs.readFileSync(path.join(pastaMotion(), f), "utf8")); return { id: a.id, nome: a.nome, quadros: a.quadros.length, quando: fs.statSync(path.join(pastaMotion(), f)).mtimeMs }; }).sort((a, b) => b.quando - a.quando); } catch { return []; }
});
ipcMain.handle("motion_ler", (_e, id) => { try { return JSON.parse(fs.readFileSync(path.join(pastaMotion(), idMotion(id) + ".json"), "utf8")); } catch { return null; } });
ipcMain.handle("motion_apagar", (_e, id) => { try { fs.unlinkSync(path.join(pastaMotion(), idMotion(id) + ".json")); return true; } catch { return false; } });
// Interrupting ends Claude's reply, not the work it left in the background:
// once it has replied, only closing Claude Code stops that.
ipcMain.handle("parar", async (e) => { const a = J(e).atual; if (a?.respondeu) a.ac.abort(); else if (a) { a.parando = true; largaSites(J(e)); try { await a.q.interrupt(); } catch { a.ac.abort(); } } });
ipcMain.handle("permissao", (_e, { id, decisao }) => {
  const p = pendentes.get(id); if (!p) return;
  pendentes.delete(id);
  if (decisao === "negar") p.resolve({ behavior: "deny", message: "The person denied this." });
  else {
    p.resolve({ behavior: "allow", updatedPermissions: decisao === "sempre" ? p.suggestions : undefined });
    // Approving a plan leaves plan mode: the next turns may edit (asking first).
    if (p.toolName === "ExitPlanMode" && p.j?.atual) p.j.atual.vez.plano = false;
    if (p.toolName === "ExitPlanMode" && config.modo === "plan") {
      config.modo = "default"; salvarConfig(); avisaConfig();
      p.j?.atual?.q.setPermissionMode?.("default").catch?.(() => {});
    }
  }
});
// The side panel: where Claude works (computer, folder, git branch, model),
// how full the context is by category, and the state of each connector (MCP
// server). Context and connectors come from Claude Code itself: the running
// turn when there is one, otherwise a short idle query on the conversation.
function ramoGit(dir) {
  for (let d = dir, i = 0; d && i < 30; d = path.dirname(d), i++) {
    try { const h = fs.readFileSync(path.join(d, ".git", "HEAD"), "utf8").trim(); return h.startsWith("ref:") ? h.split("/").slice(2).join("/") : h.slice(0, 8); } catch {}
    if (path.dirname(d) === d) break;
  }
  return "";
}
async function comConsulta(j, fn) {
  if (j.atual) return fn(j.atual.q);
  const ac = new AbortController();
  let solta;
  const espera = new Promise((r) => (solta = r));
  const q = query({ prompt: (async function* () { await espera; })(), options: { cwd: j.cwd, resume: j.sessionId || undefined, model: config.model || undefined, abortController: ac, settings: { disableAllHooks: true }, systemPrompt: { type: "preset", preset: "claude_code" }, mcpServers: { claudinho: servidorTemasPara(j) } } });
  try { return await fn(q); } finally { solta(); ac.abort(); q.return?.().catch(() => {}); }
}
ipcMain.handle("painel", async (e) => {
  const j = J(e);
  const ambiente = { computador: os.hostname(), pasta: j.cwd, ramo: ramoGit(j.cwd), modelo: config.model || "" };
  try {
    // connectors are still connecting right after start: give them a few seconds
    const [contexto, conectores] = await comConsulta(j, async (q) => {
      const ctx = await q.getContextUsage({ detail: "summary" });
      let st = await q.mcpServerStatus();
      for (let i = 0; i < 12 && st.some((c) => c.status === "pending"); i++) { await new Promise((r) => setTimeout(r, 500)); st = await q.mcpServerStatus(); }
      return [ctx, st];
    });
    // added, not replaced: a file open in the editor can still be saved after a folder change
    j.memoria ??= new Set(); for (const m of contexto?.memoryFiles || []) j.memoria.add(m.path);
    return {
      ambiente: { ...ambiente, modelo: contexto?.model || ambiente.modelo },
      contexto: contexto && { total: contexto.totalTokens, max: contexto.maxTokens, pct: contexto.percentage, categorias: (contexto.categories || []).map((c) => ({ nome: c.name, tokens: c.tokens, cor: c.color, tipo: c.kind || (c.isDeferred ? "deferred" : "used") })), memoria: (contexto.memoryFiles || []).map((m) => ({ caminho: m.path, tokens: m.tokens })) },
      conectores: (conectores || []).map((c) => ({ nome: c.name, estado: c.status, erro: c.error || "" })),
    };
  } catch (err) { return { ambiente, erro: String(err?.message || err) }; }
});
// The panel's Changes: git and gh run with the PATH of the person's shell.
const ambienteGit = () => ({ ...process.env, PATH: pathFilhos(acharClaude()) });
ipcMain.handle("mudancas", (e) => mudancas(J(e).cwd, ambienteGit()));
ipcMain.handle("diff", (e, caminho, antigo) => diffDoArquivo(J(e).cwd, String(caminho), antigo ? String(antigo) : null, ambienteGit()));
ipcMain.handle("pr", (e) => prDoRamo(J(e).cwd, ambienteGit()));
ipcMain.handle("tarefa_parar", async (e, id) => { try { await J(e).atual.q.stopTask(id); return true; } catch { return false; } });
// The end of what a background command printed. Only files Claude Code named, never a path from the window.
ipcMain.handle("tarefa_saida", (e, id) => {
  const t = J(e).tarefas?.get(id);
  if (t?.tipo !== "local_bash" || !t.saida) return null;
  try {
    const f = fs.openSync(t.saida, "r");
    try { const n = fs.fstatSync(f).size, b = Buffer.alloc(Math.min(n, 65536)); fs.readSync(f, b, 0, b.length, n - b.length); return b.toString("utf8"); } finally { fs.closeSync(f); }
  } catch { return null; }
});
// Instruction files can be read and saved here, but only the ones Claude Code
// said it loads, and never over a version the person has not seen.
const NAO_CARREGADO = { erro: "Claude Code doesn't load this file." };
const naMemoria = (faz) => async (e, caminho, ...resto) => {
  if (!J(e).memoria?.has(caminho)) return NAO_CARREGADO;
  try { return await faz(caminho, ...resto); } catch (err) { return { erro: String(err?.message || err) }; }
};
ipcMain.handle("memoria_ler", naMemoria(leTexto));
ipcMain.handle("memoria_salvar", naMemoria(salvaTexto));
// The Files window: only what is inside the project folder.
ipcMain.handle("pasta_lista", (e, rel) => listaPasta(J(e).cwd, rel));
ipcMain.handle("arquivo_busca", (e, termo) => buscaArquivos(J(e).cwd, termo, ambienteGit()).catch(() => []));
ipcMain.handle("arquivo_ler", (e, rel) => leArquivo(J(e).cwd, rel));
ipcMain.handle("arquivo_ver", (e, rel) => veArquivo(J(e).cwd, rel));
ipcMain.handle("term_abre", (e, id, colunas, linhas) => abreTerminal(e.sender, String(id), { cwd: J(e).cwd, colunas, linhas, env: ambienteGit() }));
ipcMain.handle("term_escreve", (e, id, dados) => escreveTerminal(e.sender, id, dados));
ipcMain.handle("term_mede", (e, id, colunas, linhas) => medeTerminal(e.sender, id, colunas, linhas));
ipcMain.handle("term_lido", (e, id, n) => leuTerminal(e.sender, id, n));
ipcMain.handle("term_fecha", (e, id) => fechaTerminal(e.sender, id));
ipcMain.handle("term_ocupado", (e, id) => ocupadoTerminal(e.sender, id));
ipcMain.handle("web_foto", (e, id) => fotoWeb(e.sender, id));
ipcMain.handle("arquivo_salvar", (e, rel, texto, quando) => salvaArquivo(J(e).cwd, rel, texto, quando));
// A side question (/btw): Claude Code answers from what the conversation holds,
// without tools and without writing it down. The running turn can answer while
// it works; if it ends first, the question goes to a query of its own.
ipcMain.handle("btw", async (e, pergunta, antes) => {
  const j = J(e), ac = new AbortController();
  j.btw?.abort(); j.btw = ac;
  const history = (Array.isArray(antes) ? antes : []).slice(-20).map((x) => ({ question: String(x?.question || ""), response: String(x?.response || "") }));
  const faz = (q) => q.askSideQuestion(String(pergunta || ""), { history, signal: ac.signal });
  try {
    let r, turno_ = j.atual;
    if (turno_) try { r = await faz(turno_.q); } catch (err) {
      for (let i = 0; i < 20 && j.atual === turno_ && !ac.signal.aborted; i++) await new Promise((ok) => setTimeout(ok, 100));
      if (ac.signal.aborted || j.atual === turno_) throw err;
    }
    r ??= await comConsulta(j, faz);
    return r?.response && !r.synthetic ? { texto: r.response } : { erro: r?.response || "Claude had no answer. Try asking again." };
  } catch (err) { return ac.signal.aborted ? { parou: true } : { erro: String(err?.message || err) }; }
  finally { if (j.btw === ac) j.btw = null; }
});
ipcMain.handle("btw_parar", (e) => { J(e).btw?.abort(); });
// Hand a conversation to the Claude app, which only lists the ones it knows:
// Claude Code does it itself (claude --desktop --resume), but only from a
// terminal, so it gets one from script(1). It uses Claude Code's own login.
ipcMain.handle("abrir_no_claude", async (e, id, cwd) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { erro: "Send a message first." };
  if ([...janelas.values()].some((o) => o.atual && o.sessionId === id)) return { erro: "Wait for Claude to finish first." };
  const exe = acharClaude();
  if (!exe) return { erro: "Claude Code was not found on this Mac." };
  return await new Promise((ok) => {
    const p = spawn("/usr/bin/script", ["-q", "/dev/null", exe, "--desktop", "--resume", id], { cwd: cwd && fs.existsSync(cwd) ? cwd : J(e).cwd, env: { ...process.env, PATH: pathFilhos(exe) }, stdio: ["ignore", "pipe", "ignore"], timeout: 30000 });
    let saida = "";
    p.stdout.on("data", (d) => { saida += d; });
    p.on("error", (err) => ok({ erro: err.message }));
    p.on("close", (codigo) => {
      // what the terminal shows, without its colours and control characters
      const dito = saida.replace(/\x1b\[[0-9;?]*[a-zA-Z]|\^D|[\x00-\x08\x0b-\x1f]/g, "").trim();
      ok(codigo === 0 ? { ok: true } : { erro: dito.slice(-300) || "Claude Code did not answer." });
    });
  });
});
// Plan usage: the subscription's windows (5 hours, week, per model) and this
// session's totals, as Claude Code's /usage reads them. The SDK marks this
// call experimental, so any failure just means "no data".
ipcMain.handle("uso", async (e) => {
  try {
    const u = await comConsulta(J(e), (q) => q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }));
    const janelas = Object.entries(u?.rate_limits || {}).filter(([, v]) => v && typeof v === "object" && "utilization" in v)
      .map(([id, v]) => ({ id, uso: v.utilization, renova: v.resets_at }));
    return { plano: u?.subscription_type || null, disponivel: !!u?.rate_limits_available, janelas, sessao: u?.session ? { custo: u.session.total_cost_usd, linhas: [u.session.total_lines_added, u.session.total_lines_removed], ms: u.session.total_api_duration_ms } : null };
  } catch (err) { return { erro: String(err?.message || err) }; }
});
// News for Clawd to tell: once a day a small model does a quick web search
// for what is new with Claude, Claude Code and Anthropic; the answer is kept
// on disk and reused until the next day.
ipcMain.handle("novidades", async () => {
  const arq = path.join(app.getPath("userData"), "novidades.json");
  try { const c = JSON.parse(fs.readFileSync(arq, "utf8")); if (Date.now() - c.quando < 20 * 3600e3 && c.itens?.length) return c.itens; } catch {}
  let texto = "";
  try {
    for await (const m of query({
      prompt: "Search the web for the latest news (past few weeks) about Anthropic, Claude and Claude Code. Reply only with 4 short sentences in English, one per line, no bullets or links, each with one new, concrete fact (120 characters at most each). If you find nothing recent, reply with nothing.",
      options: { cwd: app.getPath("home"), model: "haiku", tools: ["WebSearch"], allowedTools: ["WebSearch"], maxTurns: 4, persistSession: false, settingSources: [], systemPrompt: "You research and summarize news accurately. Never make anything up." },
    })) if (m.type === "result" && m.subtype === "success") texto = String(m.result || "");
  } catch {}
  const itens = texto.split(/\r?\n/).map((l) => l.replace(/^[-*•\d.\s]+/, "").trim()).filter((l) => l.length > 15 && l.length < 200).slice(0, 5);
  if (itens.length) try { fs.writeFileSync(arq, JSON.stringify({ quando: Date.now(), itens })); } catch {}
  return itens;
});
// Files Claude changed open in their own app, or show in their folder.
ipcMain.handle("abrir_arquivo", (_e, caminho, naPasta) => { if (!caminho || !fs.existsSync(caminho)) return false; if (naPasta) shell.showItemInFolder(caminho); else shell.openPath(caminho); return true; });

// Answers to Claude's questions go back as the tool's input with the answers.
ipcMain.handle("responder", (_e, { id, respostas }) => {
  const p = pendentes.get(id); if (!p) return;
  pendentes.delete(id);
  if (!respostas) p.resolve({ behavior: "deny", message: "The person chose not to answer." });
  else p.resolve({ behavior: "allow", updatedInput: { ...p.input, answers: respostas } });
});
// Undo: put the files back as they were when a message was sent. A short
// query on the conversation does it when no turn is running.
ipcMain.handle("desfazer", async (e, { uuid, simular }) => {
  const { sessionId, atual, cwd } = J(e);
  if (!sessionId || !uuid) return { canRewind: false, error: "No conversation." };
  if (atual) return await atual.q.rewindFiles(uuid, { dryRun: !!simular }).catch((e) => ({ canRewind: false, error: String(e.message || e) }));
  const ac = new AbortController();
  let solta;
  const espera = new Promise((r) => (solta = r));
  const q = query({ prompt: (async function* () { await espera; })(), options: { cwd, resume: sessionId, enableFileCheckpointing: true, abortController: ac, settings: { disableAllHooks: true } } });
  try { return await q.rewindFiles(uuid, { dryRun: !!simular }); }
  catch (e) { return { canRewind: false, error: String(e.message || e) }; }
  finally { solta(); ac.abort(); q.return?.().catch(() => {}); }
});
ipcMain.handle("nova", (e) => { const j = J(e); if (!j.atual) { j.sessionId = null; desligaUltracode(j); } return !j.atual; });
// The Claude app (Code tab) keeps its own record of each conversation — the
// title it shows, whether it is archived — next to the transcript Claude Code
// writes. Reading those records lets the list use the same names the person
// sees there. Read-only; files are re-read only when they change.
const pastasDoApp = () => {
  const p = path.join(app.getPath("appData"), "Claude", "claude-code-sessions");
  return fs.existsSync(p) ? [p] : [];
};
const registrosDoApp = new Map(); // file -> { mtime, info }
function titulosDoApp() {
  const porSessao = new Map(), vistos = new Set();
  const anda = (d) => { let itens = []; try { itens = fs.readdirSync(d, { withFileTypes: true }); } catch {} for (const it of itens) { const p = path.join(d, it.name); if (it.isDirectory()) anda(p); else if (/^local_.*\.json$/.test(it.name)) le(p); } };
  const le = (p) => {
    vistos.add(p);
    try {
      const mtime = fs.statSync(p).mtimeMs, c = registrosDoApp.get(p);
      let info = c?.mtime === mtime ? c.info : null;
      if (!info) {
        const j = JSON.parse(fs.readFileSync(p, "utf8"));
        info = { cli: j.cliSessionId, titulo: j.title || "", doUsuario: j.titleSource === "user", arquivada: !!j.isArchived, quando: j.lastActivityAt || 0 };
        registrosDoApp.set(p, { mtime, info });
      }
      if (info.cli) porSessao.set(info.cli, info);
    } catch {}
  };
  for (const d of pastasDoApp()) anda(d);
  for (const p of registrosDoApp.keys()) if (!vistos.has(p)) registrosDoApp.delete(p);
  return porSessao;
}

// Conversations: this window's folder, or every project Claude Code has
// worked in (the terminal, the Claude app, other windows: all the same files).
// Scratch folders the Claude app makes for loose chats count as one project.
const projeto = (cwd) => {
  if (!cwd) return "No folder";
  if (/[\\/]scratch-workspaces[\\/]|[\\/]scratch-\d{4}-\d\d-\d\d-[0-9a-f]+$/i.test(cwd)) return "Scratch";
  return cwd.split(/[\\/]/).filter(Boolean).pop();
};
ipcMain.handle("sessoes", async (e, { todas } = {}) => {
  try {
    const lista = await listSessions(todas ? { limit: 600 } : { dir: J(e).cwd, limit: 300 }), doApp = titulosDoApp();
    return lista.map((s) => {
      const a = doApp.get(s.sessionId);
      // a name the person gave wins (in the app or here); then the app's own title
      const titulo = (a?.doUsuario && a.titulo) || s.customTitle || a?.titulo || s.summary || s.firstPrompt || "Untitled";
      return { id: s.sessionId, titulo, quando: Math.max(s.lastModified || 0, a?.quando || 0), cwd: s.cwd || "", projeto: projeto(s.cwd), doApp: !!a, arquivada: !!a?.arquivada };
    }).filter((s) => !s.arquivada);
  } catch { return []; }
});
// Opening a conversation from another project moves this window there, so
// Claude keeps working in the right folder.
ipcMain.handle("abrir_sessao", async (e, id, cwd) => {
  const j = J(e); if (j.atual) return null;
  if (cwd && cwd !== j.cwd && fs.existsSync(cwd)) j.cwd = cwd;
  if (id !== j.sessionId) desligaUltracode(j);
  j.sessionId = id;
  try { return await historico(id, cwd || j.cwd); } catch { return []; }
});
// Branch: a new conversation with this one up to a reply (or all of it).
ipcMain.handle("ramificar", async (e, { id, uuid, titulo, cwd }) => {
  const j = J(e), origem = id || j.sessionId;
  if (!origem || (j.atual && origem === j.sessionId)) return null;
  try {
    const dir = cwd && fs.existsSync(cwd) ? cwd : j.cwd;
    const r = await forkSession(origem, { dir, upToMessageId: uuid || undefined, title: titulo || undefined });
    if (origem !== j.sessionId) desligaUltracode(j);
    j.cwd = dir; j.sessionId = r.sessionId;
    return { id: r.sessionId, titulo: titulo || "Branch", cwd: dir };
  } catch (e) { console.log("[ramificar]", e?.message || e); return null; }
});
// Export a conversation as Markdown, where the person chooses.
ipcMain.handle("exportar", async (e, { id, titulo, cwd }) => {
  const nome = (titulo || "conversation").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "conversation";
  const r = await dialog.showSaveDialog(J(e).win, { title: "Export conversation", defaultPath: path.join(app.getPath("documents"), nome + ".md"), filters: [{ name: "Markdown", extensions: ["md"] }] });
  if (r.canceled || !r.filePath) return null;
  try {
  const partes = [`# ${titulo || "Conversation"}`, ""];
  for (const m of await historico(id, cwd || J(e).cwd)) {
    if (m.papel === "eu") partes.push(`**You:**${m.imagens ? ` _(${m.imagens} image${m.imagens > 1 ? "s" : ""})_` : ""}`, "", m.texto || "", "");
    else if (m.papel === "claude") partes.push("**Claude:**", "", m.texto, "");
    else if (m.papel === "ferramenta") partes.push(`> Tool: ${m.nome}`, "");
  }
  fs.writeFileSync(r.filePath, partes.join("\n"));
  return r.filePath;
  } catch (err) { return { erro: String(err?.message || err) }; }
});
// Search inside the conversations of this folder, not only their titles.
// The text of each one is kept until it changes.
const textoDasSessoes = new Map();
ipcMain.handle("buscar", async (e, termo, todas) => {
  const t = String(termo || "").toLowerCase().trim();
  if (t.length < 2) return [];
  const achados = [];
  for (const s of await listSessions(todas ? { limit: 200 } : { dir: J(e).cwd, limit: 120 }).catch(() => [])) {
    let c = textoDasSessoes.get(s.sessionId);
    if (!c || c.quando !== s.lastModified) {
      const h = await historico(s.sessionId, s.cwd).catch(() => []);
      c = { quando: s.lastModified, texto: h.filter((m) => m.texto).map((m) => m.texto).join("\n") };
      textoDasSessoes.set(s.sessionId, c);
    }
    const i = c.texto.toLowerCase().indexOf(t);
    if (i >= 0) achados.push({ id: s.sessionId, trecho: (i > 40 ? "…" : "") + c.texto.slice(Math.max(0, i - 40), i + t.length + 70).replace(/\s+/g, " ") });
  }
  return achados;
});
ipcMain.handle("focar", (e) => { const w = J(e).win; if (w.isMinimized()) w.restore(); w.show(); w.focus(); });
ipcMain.handle("renomear", async (e, { id, titulo, cwd }) => { try { await renameSession(id, titulo, { dir: cwd || J(e).cwd }); return true; } catch { return false; } });
ipcMain.handle("apagar", async (e, id, cwd) => {
  if ([...janelas.values()].some((o) => o.atual && o.sessionId === id)) return false;
  try {
    await deleteSession(id, { dir: cwd || J(e).cwd });
    for (const o of janelas.values()) if (o.sessionId === id) { o.sessionId = null; if (o !== J(e)) enviarEvento(o, { tipo: "apagada", id }); }
    return true;
  } catch { return false; }
});
ipcMain.handle("pasta", async (e) => {
  const j = J(e);
  if (j.atual) return null;
  const r = await dialog.showOpenDialog(j.win, { title: "Project folder", defaultPath: j.cwd, properties: ["openDirectory"] });
  if (r.canceled || !r.filePaths[0]) return null;
  config.cwd = j.cwd = r.filePaths[0]; j.sessionId = null; salvarConfig(); return j.cwd;
});
// Ultracode spends far more, so as in Claude Code it lasts for one conversation
// and is never saved.
ipcMain.handle("config", (e, { ultracode, ...mudanca }) => { if (ultracode != null) J(e).ultracode = !!ultracode; config = { ...config, ...mudanca }; salvarConfig(); avisaConfig(); return config; });
function desligaUltracode(j) { if (j.ultracode) { j.ultracode = false; avisaConfig(); } }
function avisaConfig() { for (const o of janelas.values()) enviarEvento(o, { tipo: "config", modo: config.modo, model: config.model, esforco: config.esforco, ultracode: !!o.ultracode }); }
// Everything the person customised (colours, fonts, sounds, music, icon, name).
ipcMain.handle("visual", () => config.visual || {});
ipcMain.handle("visual_salvar", (_e, visual) => {
  const antes = config.visual || {};
  config.visual = visual && typeof visual === "object" ? visual : {}; salvarConfig();
  if (antes.icone !== config.visual.icone) aplicaIcone();
  if (config.visual.nome) for (const o of janelas.values()) o.win.setTitle(config.visual.nome);
  for (const o of janelas.values()) if (o !== J(_e)) enviarEvento(o, { tipo: "visual", visual: config.visual });
  return config.visual;
});
ipcMain.handle("pessoal_lista", (_e, tipo) => listaPessoal(tipo));
ipcMain.handle("pessoal_importar", async (e, tipo, caminhos) => {
  if (!TIPOS[tipo]) return { erro: "Unknown type." };
  let lista = Array.isArray(caminhos) ? caminhos.filter(Boolean) : [];
  if (!lista.length) {
    const r = await dialog.showOpenDialog(J(e).win, { title: `Choose ${TIPOS[tipo].um}`, filters: [{ name: TIPOS[tipo].nome, extensions: TIPOS[tipo].ext }], properties: ["openFile", ...(tipo === "icone" ? [] : ["multiSelections"])] });
    if (r.canceled) return { itens: [] };
    lista = r.filePaths;
  }
  const itens = [], erros = [];
  for (const c of lista) { try { itens.push(copiaPessoal(tipo, c)); } catch (e) { erros.push(String(e.message || e)); } }
  return { itens, erro: erros[0] };
});
ipcMain.handle("pessoal_apagar", (_e, tipo, id) => {
  try {
    if (TIPOS[tipo]) fs.unlinkSync(arquivoPessoal(tipo, id));
    return true;
  } catch { return false; }
});
// (safeStorage is only touched to save or use a key: macOS may stop the whole app to ask about the Keychain)
ipcMain.handle("conta", () => ({ entrar: config.entrar || "login", temChave: !!config.chaveApi, claude: acharClaude() }));
ipcMain.handle("conta_salvar", (_e, { entrar, chave }) => {
  if (entrar === "login" || entrar === "chave") config.entrar = entrar;
  if (typeof chave === "string") {
    const c = chave.trim();
    if (!c) delete config.chaveApi;
    else if (!safeStorage.isEncryptionAvailable()) return { erro: "This Mac has no secure storage available for the key." };
    else config.chaveApi = safeStorage.encryptString(c).toString("base64");
  }
  salvarConfig();
  return { entrar: config.entrar || "login", temChave: !!config.chaveApi };
});
ipcMain.handle("link", (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });

// Sync: any conversation written anywhere (the terminal, the Claude app,
// another window) updates every window's list a moment later.
function vigiaSessoes() {
  let timer = null;
  const avisa = () => { clearTimeout(timer); timer = setTimeout(() => { for (const j of janelas.values()) enviarEvento(j, { tipo: "sessoes_mudaram" }); }, 900); };
  try { fs.watch(PROJETOS, { recursive: true }, (_t, nome) => { if (!nome || /\.jsonl$/i.test(nome)) avisa(); }); } catch (e) { console.log("[sync] sem vigia:", e.message); }
  // the Claude app's records too: a title changed there shows up here
  for (const d of pastasDoApp()) try { fs.watch(d, { recursive: true }, avisa); } catch {}
}

// The app's window in front, or a new one when they are all closed.
function mostraJanela() {
  const win = principal?.win;
  app.focus({ steal: true });
  if (!win) { criarJanela(); return; }
  if (win.isMinimized()) win.restore(); win.show(); win.focus();
}
// ⇧⌘Space brings the window up from anywhere (and hides the app again).
function atalhoGlobal() {
  const ok = globalShortcut.register("Command+Shift+Space", () => { if (BrowserWindow.getFocusedWindow()) app.hide(); else mostraJanela(); });
  if (!ok) console.log("[atalho] could not register Command+Shift+Space: another app may be using it");
}

// the canvases and videos go straight to the GPU
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");
// Test runs (VIVO_PASTA / VIVO_JS) use a profile of their own, so they never
// touch the person's settings and can run with the app open.
if (process.env.VIVO_PASTA || process.env.VIVO_JS) app.setPath("userData", path.join(app.getPath("appData"), process.env.VIVO_PERFIL || "Claudinho-teste"));
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => { if (app.isReady()) mostraJanela(); });
app.whenReady().then(() => {
  lerConfig(); montaMenu(criarJanela); criarJanela(); atalhoGlobal(); vigiaSessoes();
  // a click on the Dock icon
  app.on("activate", (_e, temVisivel) => { if (!temVisivel) mostraJanela(); });
});
app.on("will-quit", () => { globalShortcut.unregisterAll(); fechaTerminais(); });
// macOS: closing every window keeps the app alive (without a listener Electron quits)
app.on("window-all-closed", () => {});
