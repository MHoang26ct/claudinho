// What changed in the project folder, read with the person's own git and gh.
// Everything here only reads. Repository settings that would run a program
// (external diff, text conversion, file watcher) are turned off.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const roda = (programa, args, cwd, env, espera = 10000) => new Promise((ok) => {
  execFile(programa, args, { cwd, timeout: espera, maxBuffer: 16 << 20, encoding: "utf8", env: { ...env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" } }, (err, saida) => ok(err ? null : saida));
});
export const git = (args, cwd, env) => roda("git", ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", "-c", "core.quotepath=off", ...args], cwd, env);
const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-color", "-M"];

// Looks for .git first: on a Mac without the developer tools, running git opens an installer.
export function temGit(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, ".git"))) return true;
    if (path.dirname(d) === d) return false;
  }
}
const raizDe = async (dir, env) => (temGit(dir) ? (await git(["rev-parse", "--show-toplevel"], dir, env))?.replace(/\n$/, "") || null : null);
// a repository without commits yet is compared with an empty tree
const baseDe = async (raiz, env) => ((await git(["rev-parse", "--verify", "-q", "HEAD"], raiz, env)) ? "HEAD" : (await git(["hash-object", "-t", "tree", "/dev/null"], raiz, env))?.trim());

async function textoNovo(raiz, caminho) {
  const arq = path.join(raiz, caminho);
  try {
    const st = await fs.promises.lstat(arq);
    if (!st.isFile() || st.size > 1 << 20) return null;
    const b = await fs.promises.readFile(arq);
    return b.includes(0) ? null : b.toString("utf8");
  } catch { return null; }
}
const linhasDe = (t) => { const l = t.split("\n"); if (l[l.length - 1] === "") l.pop(); return l; };

// null: not a repository. Files changed since the last commit, new ones included.
export async function mudancas(dir, env) {
  const raiz = await raizDe(dir, env);
  if (!raiz) return null;
  const base = await baseDe(raiz, env);
  const [num, novos, ramo] = await Promise.all([git([...DIFF, "--numstat", "-z", base], raiz, env), git(["ls-files", "--others", "--exclude-standard", "-z"], raiz, env), git(["branch", "--show-current"], raiz, env)]);
  if (num == null || novos == null) return { raiz, erro: "Git couldn't read the changes." };
  const arquivos = [], campos = num.split("\0");
  for (let i = 0; i < campos.length - 1; i++) {
    const [mais, menos, nome] = campos[i].split(/\t([^\t]*)\t([^]*)/);
    // a renamed file leaves its name empty and gives the old and the new one next
    const antigo = nome ? null : campos[++i], caminho = nome || campos[++i];
    arquivos.push({ caminho, antigo, mais: mais === "-" ? null : +mais, menos: menos === "-" ? null : +menos, estado: antigo ? "renamed" : fs.existsSync(path.join(raiz, caminho)) ? "" : "deleted" });
  }
  const semRastro = novos.split("\0").filter(Boolean), total = arquivos.length + semRastro.length;
  for (const caminho of semRastro.slice(0, Math.max(0, 200 - arquivos.length))) {
    const t = await textoNovo(raiz, caminho);
    arquivos.push({ caminho, antigo: null, mais: t == null ? null : linhasDe(t).length, menos: 0, estado: "new" });
  }
  return { raiz, ramo: ramo?.trim() || "", total, arquivos: arquivos.slice(0, 200) };
}

// One file's diff as lines: { s: " " | "+" | "-" | "@", t: text, de, para } with line numbers.
const MAX_LINHAS = 3000;
export async function diffDoArquivo(dir, caminho, antigo, env) {
  const raiz = await raizDe(dir, env);
  if (!raiz) return { erro: "Not a Git repository." };
  const saida = await git([...DIFF, await baseDe(raiz, env), "--", ...(antigo ? [antigo] : []), caminho], raiz, env);
  if (saida == null) return { erro: "Git couldn't read this file's changes." };
  const linhas = [];
  let de = 0, para = 0, dentro = false;
  if (saida) {
    if (/^Binary files /m.test(saida) && !/^@@ /m.test(saida)) return { binario: true };
    for (const l of linhasDe(saida)) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/.exec(l);
      if (m) { dentro = true; de = +m[1]; para = +m[2]; linhas.push({ s: "@", t: m[3].trim() }); continue; }
      if (l.startsWith("diff --git ")) dentro = false;
      if (!dentro || l[0] === "\\") continue;
      const s = l[0] === "+" || l[0] === "-" ? l[0] : " ";
      linhas.push({ s, t: l.slice(1, 2000), de: s === "+" ? null : de++, para: s === "-" ? null : para++ });
    }
  } else if ((await git(["ls-files", "--others", "--exclude-standard", "-z", "--", caminho], raiz, env))?.split("\0")[0] === caminho) {
    const t = await textoNovo(raiz, caminho);
    if (t == null) return { binario: true };
    linhasDe(t).forEach((x, i) => linhas.push({ s: "+", t: x.slice(0, 2000), de: null, para: i + 1 }));
  }
  return { linhas: linhas.slice(0, MAX_LINHAS), cortado: linhas.length > MAX_LINHAS };
}

// The branch's pull request, through the GitHub CLI when it is installed and
// signed in: first in the repository the branch is pushed to, then where gh looks by itself.
export async function prDoRamo(dir, env) {
  const raiz = await raizDe(dir, env), ramo = raiz && (await git(["branch", "--show-current"], raiz, env))?.trim();
  if (!ramo || /^\d+$/.test(ramo)) return null;
  const remoto = (await git(["config", `branch.${ramo}.remote`], raiz, env))?.trim() || "origin";
  const url = (await git(["remote", "get-url", "--", remoto], raiz, env))?.trim();
  if (!url) return null;
  const repo = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url)?.[1], campos = ["--json", "number,title,url,state,isDraft,statusCheckRollup"];
  const saida = (repo && (await roda("gh", ["pr", "view", ramo, "--repo", repo, ...campos], raiz, env, 8000))) || (await roda("gh", ["pr", "view", ...campos], raiz, env, 8000));
  try {
    const p = JSON.parse(saida), conta = { ok: 0, falhou: 0, espera: 0 };
    for (const c of p.statusCheckRollup || []) {
      const r = c.conclusion || c.state || "";
      if (/^(SUCCESS|NEUTRAL|SKIPPED)$/.test(r)) conta.ok++; else if (/^(FAILURE|ERROR|CANCELLED|TIMED_OUT|ACTION_REQUIRED|STARTUP_FAILURE)$/.test(r)) conta.falhou++; else conta.espera++;
    }
    return { numero: p.number, titulo: p.title, url: p.url, estado: p.isDraft && p.state === "OPEN" ? "draft" : String(p.state).toLowerCase(), checks: conta };
  } catch { return null; }
}
