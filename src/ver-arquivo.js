// Files that are not text, drawn for their tab with what macOS brings: Quick
// Look writes Word, Excel and PowerPoint files as web pages, textutil does the
// same for rich text, and sips turns pictures Chromium can't read into ones it
// can. The pages come from a file nobody vouches for: the window shows them in
// a frame with no scripts and no network (ver.js).
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MAX_VER = 200 << 20, MAX_TABELA = 8 << 20, PRAZO_VER = 20000;
const NAO_DEU = "it may be damaged or protected by a password.";

const roda = (cmd, args) => new Promise((ok, falha) => execFile(cmd, args, { timeout: PRAZO_VER, killSignal: "SIGKILL", maxBuffer: 64 << 20, encoding: "buffer" },
  (err, saida) => (err?.killed ? falha(new Error("it is too large or took too long.")) : ok(saida))));

async function quickLook(real, dir) {
  await roda("/usr/bin/qlmanage", ["-p", "-o", dir, real]);   // it says 0 also when it could do nothing
  const pasta = path.join(dir, (await fs.promises.readdir(dir))[0] || "-"), html = await fs.promises.readFile(path.join(pasta, "Preview.html"), "utf8").catch(() => null);
  if (html == null) throw new Error(NAO_DEU);
  const anexos = {};
  for (const n of await fs.promises.readdir(pasta)) if (n.startsWith("Attachment")) {
    // Safari shows a TIFF or a PDF as a picture, Chromium doesn't
    const f = path.join(pasta, n), estranha = !/\.(html|css|js|png|jpe?g|gif|svg|webp|bmp)$/i.test(n);
    anexos[n] = await (estranha ? sips(f, dir).then((r) => r.imagem) : fs.promises.readFile(f)).catch(() => null);
  }
  return { html, anexos };
}
async function textutil(real, _dir, formato = []) {
  const html = (await roda("/usr/bin/textutil", [...formato, "-convert", "html", "-stdout", real])).toString("utf8");
  if (!html) throw new Error(NAO_DEU);
  return { html, anexos: {} };
}
async function sips(real, dir) {
  const formato = /\.hei[cf]$/i.test(real) ? "jpeg" : "png", sai = path.join(dir, "imagem." + formato);
  await fs.promises.rm(sai, { force: true });
  await roda("/usr/bin/sips", ["-s", "format", formato, real, "--out", sai]);
  return { imagem: await fs.promises.readFile(sai).catch(() => { throw new Error(NAO_DEU); }) };
}
// Old programs save rich text under Word's name, which Quick Look doesn't take.
async function word(real, dir) {
  const f = await fs.promises.open(real), { buffer } = await f.read(Buffer.alloc(5), 0, 5, 0).finally(() => f.close());
  return buffer.toString("latin1") === "{\\rtf" ? textutil(real, dir, ["-format", "rtf"]) : quickLook(real, dir);
}
// Formulas written by a program that didn't calculate them, as Claude's scripts
// often do: Quick Look shows each one as 0, which reads like a result.
const SEM_VALOR = /<c\b(?![^<>]*\bt="str")[^<>]*>\s*(?:<f\b[^<>]*>[^<]*<\/f>|<f\b[^<>]*\/>)\s*(?:<v\s*\/>|<v>\s*<\/v>)?\s*<\/c>/;
async function planilha(real, dir) {
  const [r, folhas] = await Promise.all([quickLook(real, dir), /\.xl[st][xm]$/i.test(real) ? roda("/usr/bin/unzip", ["-p", real, "xl/worksheets/*.xml"]).catch(() => "") : ""]);
  return { ...r, semValor: SEM_VALOR.test(folhas.toString("latin1")) };
}
// OpenDocument and iWork files carry a picture of their first page.
async function capa(real, dir) {
  const zip = path.join(dir, "a.zip"); await fs.promises.copyFile(real, zip);   // unzip reads [ ] and * in a name as a pattern
  for (const n of ["preview.jpg", "Thumbnails/thumbnail.png", "QuickLook/Thumbnail.jpg"]) { const imagem = await roda("/usr/bin/unzip", ["-p", zip, n]); if (imagem.length) return { imagem }; }
  throw new Error(NAO_DEU);
}
// A table that is large or not in UTF-8: the bytes, for the window to decode.
async function tabela(real) {
  const f = await fs.promises.open(real);
  try { const { buffer, bytesRead } = await f.read(Buffer.alloc(MAX_TABELA), 0, MAX_TABELA, 0); return { bytes: buffer.subarray(0, bytesRead), parte: (await f.stat()).size > bytesRead }; } finally { await f.close(); }
}

const VIAS = [[/\.(csv|tsv)$/i, tabela], [/\.(rtf|odt)$/i, textutil], [/\.(heic|heif|tiff?|psd)$/i, sips], [/\.(ods|odp|pages|numbers|key)$/i, capa], [/\.xl[st][xm]?$/i, planilha], [/\.do[ct]$/i, word], [/\.(doc|dot|ppt|pps|pot)[xm]?$/i, quickLook]];
export async function desenhaArquivo(real) {
  const via = VIAS.find(([re]) => re.test(real))?.[1];
  if (!via) throw new Error("this kind of file can’t be shown here.");
  if (via !== tabela && (await fs.promises.stat(real)).size > MAX_VER) throw new Error("it is too large to show here.");
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "claudinho-ver-"));
  try { return await via(real, dir); } finally { await fs.promises.rm(dir, { recursive: true, force: true }); }
}
