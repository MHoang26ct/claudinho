// File mẫu cho các bước xem file. Tạo lúc chạy bằng công cụ có sẵn của macOS; xls, ppt và pptx thì macOS
// không tạo được nên lấy trong mau/ (LibreOffice ghi ra: hai sheet Thu và Chi, hai trang, ba trang có ảnh).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";

const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: "ignore", ...options });
// Ảnh PNG một màu
export function png(w, h, rgb) {
  const chunk = (type, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]); head.writeUInt32BE(w); head.writeUInt32BE(h, 4);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, Buffer.from(rgb))]))))), chunk("IEND", Buffer.alloc(0))]);
}
// Màu của điểm đầu tiên trong một ảnh PNG chụp màn hình
export function firstPixel(data) {
  const b = Buffer.from(data, "base64"), parts = []; for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i); if (b.toString("latin1", i + 4, i + 8) === "IDAT") parts.push(b.subarray(i + 8, i + 8 + n)); i += n + 12; }
  return [...zlib.inflateSync(Buffer.concat(parts)).subarray(1, 4)];
}
// sheets: { tên: "<row>…</row>" }
export function xlsx(file, sheets) {
  const dir = file + ".d", names = Object.keys(sheets), put = (n, t) => { fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); fs.writeFileSync(path.join(dir, n), '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + t); };
  const ct = "application/vnd.openxmlformats-officedocument.spreadsheetml", rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", pack = "http://schemas.openxmlformats.org/package/2006";
  put("[Content_Types].xml", `<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ct}.worksheet+xml"/>`).join("")}</Types>`);
  put("_rels/.rels", `<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  put("xl/workbook.xml", `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  put("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${pack}/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`);
  names.forEach((n, i) => put(`xl/worksheets/sheet${i + 1}.xml`, `<worksheet xmlns="${main}"><sheetData>${sheets[n]}</sheetData></worksheet>`));
  fs.rmSync(file, { force: true }); run("/usr/bin/zip", ["-qr", "-X", file, "."], { cwd: dir }); fs.rmSync(dir, { recursive: true });
}
export const row = (...cells) => `<row>${cells.map((c) => (typeof c === "number" ? `<c><v>${c}</v></c>` : c.startsWith("<") ? c : `<c t="inlineStr"><is><t>${c}</t></is></c>`)).join("")}</row>`;
// Một trang đỏ, bấm chỗ nào cũng là link
export const pdf = (url) => `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Annots[<</Type/Annot/Subtype/Link/Rect[0 0 300 400]/Border[0 0 0]/A<</S/URI/URI(${url})>>>>]>>endobj\n4 0 obj<</Length 24>>stream\n1 0 0 rg 0 0 300 400 re f\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`;
// Đổi một trang HTML thành doc, docx, rtf hay odt
export function rich(file, html) { const from = file + ".html"; fs.writeFileSync(from, `<meta charset="utf-8">${html}`); run("/usr/bin/textutil", ["-convert", path.extname(file).slice(1), "-output", file, from]); fs.rmSync(from); }
export function picture(file, buffer) { const from = file + ".png"; fs.writeFileSync(from, buffer); run("/usr/bin/sips", ["-s", "format", path.extname(file).slice(1), from, "--out", file]); fs.rmSync(from); }
export const sample = (name) => zlib.gunzipSync(fs.readFileSync(new URL(`mau/${name}.gz`, import.meta.url)));
