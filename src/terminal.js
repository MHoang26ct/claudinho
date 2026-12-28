// Real terminals for the Terminal window: the person's own shell, in the
// project folder. Each belongs to the window that opened it and ends with it.
import os from "node:os";

const terminais = new Map();   // "webContents id:terminal id" -> { p, wc, espera, naoLido, parado }
const chave = (wc, id) => `${wc.id}:${id}`;
const vigiadas = new WeakSet();
// what the page has not drawn yet: past the first number the program waits, below the second it goes on
const CHEIO = 1 << 20, VAZIO = 1 << 18;

export async function abreTerminal(wc, id, { cwd, colunas, linhas, env }) {
  if (terminais.has(chave(wc, id))) return { erro: "This terminal is already open." };
  const shell = process.env.SHELL || os.userInfo().shell || "/bin/zsh";
  try {
    const { spawn } = await import("node-pty");   // loaded here: if it is missing or broken, only the terminal fails
    const amb = { ...env, TERM: "xterm-256color", COLORTERM: "truecolor", TERM_PROGRAM: "Claudinho", LANG: env.LANG || "en_US.UTF-8" };
    for (const k of Object.keys(amb)) if (/^(ELECTRON_|VIVO_|TERM_PROGRAM_VERSION$|TERM_SESSION_ID$)/.test(k)) delete amb[k];
    const p = spawn(shell, ["-l"], { name: "xterm-256color", cols: medida(colunas, 80), rows: medida(linhas, 24), cwd, env: amb });
    const t = { p, wc, espera: "", naoLido: 0, parado: false, timer: null };
    terminais.set(chave(wc, id), t);
    const manda = (ev) => { if (!wc.isDestroyed()) wc.send("terminal", { id, ...ev }); };
    const despeja = () => { t.timer = null; if (t.espera) { manda({ dados: t.espera }); t.espera = ""; } };
    p.onData((d) => {
      t.espera += d; t.naoLido += d.length; t.timer ??= setTimeout(despeja, 6);
      if (!t.parado && t.naoLido > CHEIO) { t.parado = true; p.pause(); }
    });
    p.onExit(({ exitCode }) => { clearTimeout(t.timer); despeja(); terminais.delete(chave(wc, id)); manda({ fim: exitCode }); });
    vigia(wc);
    return { shell: shell.split("/").pop() };
  } catch (err) { return { erro: String(err?.message || err) }; }
}
const medida = (n, padrao) => (Number.isInteger(n) && n > 0 && n < 2000 ? n : padrao);
const faz = (wc, id, f) => { const t = terminais.get(chave(wc, id)); if (t) try { return f(t); } catch {} };

export const escreveTerminal = (wc, id, dados) => { faz(wc, id, (t) => t.p.write(String(dados))); };
export const medeTerminal = (wc, id, colunas, linhas) => { faz(wc, id, (t) => t.p.resize(medida(colunas, 80), medida(linhas, 24))); };
export const leuTerminal = (wc, id, n) => { faz(wc, id, (t) => { t.naoLido = Math.max(0, t.naoLido - (Number(n) || 0)); if (t.parado && t.naoLido < VAZIO) { t.parado = false; t.p.resume(); } }); };
export const fechaTerminal = (wc, id) => { faz(wc, id, (t) => t.p.kill()); };
// The program running in front of the shell, if any: closing would end it.
export const ocupadoTerminal = (wc, id) => faz(wc, id, (t) => { const nome = String(t.p.process || "").split("/").pop().replace(/^-/, ""); return nome && nome !== (process.env.SHELL || "zsh").split("/").pop() ? nome : null; }) ?? null;
export function fechaTerminais(wc) { for (const t of terminais.values()) if (!wc || t.wc === wc) try { t.p.kill(); } catch {} }

// A window that closes or loads again leaves no shell behind.
function vigia(wc) {
  if (vigiadas.has(wc)) return;
  vigiadas.add(wc);
  wc.once("destroyed", () => fechaTerminais(wc));
  wc.on("render-process-gone", () => fechaTerminais(wc));
  wc.on("did-start-navigation", (e) => { if (e.isMainFrame && !e.isSameDocument) fechaTerminais(wc); });
}
