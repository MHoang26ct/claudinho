// The project's files for the Files tab: list a folder, find by name, read and
// save text, and draw what is not text. Paths come from the page relative to the project folder, and
// nothing outside that folder is read or written, not even through a link.
import fs from "node:fs";
import path from "node:path";
import { git, temGit } from "./git.js";
import { desenhaArquivo } from "./ver-arquivo.js";

const MAX_TEXTO = 2 << 20, OCULTOS = new Set([".git", ".DS_Store"]);
const diz = (err) => ({ erro: err?.code === "ENOENT" ? "it isn't there any more." : String(err?.message || err), fora: err?.fora });

// The real path of a file inside the project, or an error the person can read.
async function dentro(raiz, rel) {
  const base = await fs.promises.realpath(raiz), real = await fs.promises.realpath(path.resolve(base, String(rel || ".")));
  if (real !== base && !real.startsWith(base.endsWith(path.sep) ? base : base + path.sep)) throw Object.assign(new Error("it is outside the project folder."), { fora: true });
  return real;
}

export async function listaPasta(raiz, rel) {
  try {
    const dir = await dentro(raiz, rel), itens = [];
    for (const d of await fs.promises.readdir(dir, { withFileTypes: true })) {
      if (OCULTOS.has(d.name)) continue;
      let pasta = d.isDirectory();
      if (d.isSymbolicLink()) pasta = await fs.promises.stat(path.join(dir, d.name)).then((s) => s.isDirectory(), () => false);
      itens.push({ nome: d.name, pasta });
    }
    itens.sort((a, b) => b.pasta - a.pasta || a.nome.localeCompare(b.nome, "en", { numeric: true, sensitivity: "base" }));
    return { itens: itens.slice(0, 2000), total: itens.length };
  } catch (err) { return diz(err); }
}

// Every file name in the project: what Git doesn't ignore or, without Git, a walk that stops at 20,000 files.
async function todos(raiz, env) {
  const saida = temGit(raiz) && (await git(["ls-files", "-co", "--exclude-standard", "-z"], raiz, env));
  if (typeof saida === "string") return [...new Set(saida.split("\0").filter(Boolean))];
  const lista = [], filas = [""];
  while (filas.length && lista.length < 20000) {
    const dir = filas.shift();
    for (const d of await fs.promises.readdir(path.join(raiz, dir), { withFileTypes: true }).catch(() => [])) {
      if (OCULTOS.has(d.name) || d.name === "node_modules") continue;
      if (d.isDirectory()) filas.push(path.join(dir, d.name)); else lista.push(path.join(dir, d.name));
    }
  }
  return lista;
}
export async function buscaArquivos(raiz, termo, env) {
  const partes = String(termo).toLowerCase().split(/\s+/).filter(Boolean);
  if (!partes.length) return [];
  const nota = (c) => { const n = path.basename(c).toLowerCase(); return n === partes[0] ? 0 : n.startsWith(partes[0]) ? 1 : n.includes(partes[0]) ? 2 : 3; };
  return (await todos(raiz, env)).filter((c) => { const b = c.toLowerCase(); return partes.every((p) => b.includes(p)); })
    .map((c) => [nota(c), c.length, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1)).slice(0, 100).map((x) => x[2])
    .filter((c) => fs.existsSync(path.join(raiz, c)));
}

// Text only when the bytes come back the same: saving anything else would damage the file.
export async function leTexto(real) {
  const st = await fs.promises.stat(real);
  if (!st.isFile()) throw new Error("it isn't a file.");
  if (st.size > MAX_TEXTO) return { grande: st.size, quando: st.mtimeMs };
  const b = await fs.promises.readFile(real), texto = b.toString("utf8");
  return b.includes(0) || !Buffer.from(texto, "utf8").equals(b) ? { binario: true, quando: st.mtimeMs } : { texto, quando: st.mtimeMs };
}
export async function salvaTexto(real, texto, quando) {
  if ((await fs.promises.stat(real)).mtimeMs !== quando) return { mudou: true, erro: "the file changed on disk." };
  await fs.promises.writeFile(real, String(texto));
  return { quando: (await fs.promises.stat(real)).mtimeMs };
}
export async function leArquivo(raiz, rel) {
  try { const real = await dentro(raiz, rel); return { ...(await leTexto(real)), caminho: real, raiz: await fs.promises.realpath(raiz) }; } catch (err) { return diz(err); }
}
export async function veArquivo(raiz, rel) {
  try { return await desenhaArquivo(await dentro(raiz, rel)); } catch (err) { return diz(err); }
}
export async function salvaArquivo(raiz, rel, texto, quando) {
  try { return await salvaTexto(await dentro(raiz, rel), texto, quando); } catch (err) { return diz(err); }
}
