// Kiểm tra tĩnh, không cần thư viện và không mở app. scripts/check.sh gọi file này:
//   node scripts/static-check.mjs <syntax|wiring|english>
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { builtinModules } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";

const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8" }).split("\0").filter((f) => f && fs.existsSync(f));
const code = files.filter((f) => /\.(js|cjs|mjs)$/.test(f));
const src = code.filter((f) => f.startsWith("src/"));
const read = (f) => fs.readFileSync(f, "utf8");
const PAGE = "src/renderer/index.html";
const errors = [];
const all = (re, text) => [...text.matchAll(re)].map((m) => m[1]);
// Bỏ chú thích nhưng giữ số dòng. Đủ cho cách viết của dự án này, không phải bộ phân tích JS.
const noComments = (text) => text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, "")).split("\n").map((l) => l.replace(/(^|\s)\/\/( .*)?$/, "$1").replace(/(^|\s)\/\*.*?\*\//g, "$1")).join("\n");

const checks = {
  syntax() {
    for (const f of code) {
      const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
      if (r.status) errors.push(r.stderr.trim().split("\n").slice(0, 5).join("\n"));
    }
    // Các <script> thường dùng chung một phạm vi: hai file cùng khai báo một const thì file sau không chạy.
    const classic = [...read(PAGE).matchAll(/<script(?![^>]*type="module")[^>]*\ssrc="([^"]+)"/g)].map((m) => path.join("src/renderer", m[1])).filter((f) => f.startsWith("src/") && fs.existsSync(f));
    if (!classic.length) errors.push(`${PAGE}: không tìm thấy script nào, xem lại cách kiểm tra`);
    try { new vm.Script(classic.map(read).join("\n;"), { filename: "các script của trang, nối lại" }); } catch (e) { errors.push(`Tên bị khai báo hai lần giữa các script của trang: ${e.message}`); }
    const owner = new Map();
    for (const f of classic) for (const n of all(/^(?:async )?function\*? ([\w$]+)/gm, read(f))) {
      if (owner.has(n)) errors.push(`${f}: hàm ${n} đè lên hàm cùng tên trong ${owner.get(n)}`);
      owner.set(n, f);
    }
  },
  wiring() {
    for (const m of all(/(?:src|href)="(?!https?:|#|data:)([^"$]+)"/g, read(PAGE))) {
      const f = path.join("src/renderer", m);
      if (f.startsWith("src/") && !fs.existsSync(f)) errors.push(`${PAGE}: không có file ${m}`);
    }
    const main = code.filter((f) => /^src\/[^/]+\.js$/.test(f)).map(read).join("\n"), preload = read("src/preload.cjs");
    const handled = new Set(all(/ipcMain\.handle\("([^"]+)"/g, main)), invoked = new Set(all(/ipcRenderer\.invoke\("([^"]+)"/g, preload));
    if (!handled.size || !invoked.size) errors.push("Không đọc được kênh IPC nào, xem lại cách kiểm tra");
    for (const c of invoked) if (!handled.has(c)) errors.push(`preload.cjs gọi kênh "${c}" nhưng main process không xử lý`);
    for (const c of handled) if (!invoked.has(c)) errors.push(`main process xử lý kênh "${c}" nhưng preload.cjs không gọi`);
    const exposed = new Set(all(/^ {2}([\w$]+): /gm, preload));
    for (const f of src.filter((f) => f.startsWith("src/renderer/"))) for (const n of new Set(all(/\bvivo\??\.([\w$]+)/g, noComments(read(f))))) if (!exposed.has(n)) errors.push(`${f}: vivo.${n} không có trong preload.cjs`);
    // Hỏi thông tin mà không gửi tin (prompt chỉ chờ) thì không được chạy hook của người dùng.
    for (const [i, l] of main.split("\n").entries()) if (/await espera; \}\)\(\)/.test(l) && !/disableAllHooks: true/.test(l)) errors.push(`main process, dòng ${i + 1}: query chỉ để hỏi thông tin phải có settings: { disableAllHooks: true }`);
    // Bản đóng gói chỉ mang theo "dependencies": thiếu ở đó thì npm start vẫn chạy mà bản .dmg hỏng.
    const deps = JSON.parse(read("package.json")).dependencies || {};
    for (const f of src) for (const n of all(/^import (?:[^"]*? from )?"([^"./][^"]*)"/gm, read(f))) {
      const pkg = n.split("/").slice(0, n.startsWith("@") ? 2 : 1).join("/");
      if (pkg !== "electron" && !n.startsWith("node:") && !builtinModules.includes(pkg) && !deps[pkg]) errors.push(`${f}: ${pkg} chưa có trong "dependencies" của package.json`);
    }
  },
  english() {
    // Chữ có dấu hợp lệ: tên người, chữ tiếng Việt để nhận ra ngôn ngữ, khoảng ký tự trong regex.
    const allowed = /César|à-ú|VIETNAMITA|\[ăâđêôơư/;
    const words = /(?<![\p{L}\d_-])(abrir|agora|ainda|apagar|arquivos?|aqui|atalhos?|automático|baixo|buscar|cancelar|carregando|colar|conversas?|copiado|copiar|cores|criar|desfazer|desligad[oa]|enviar|erro|escolha|esforço|esta|estas|este|fechar|fundos?|janela|ligad[oa]|ligar|limpar|mais|mensagem|mensagens|minuto|mostrar|música|nada|nenhuma?|nov[oa]s?|padrão|para|pasta|pastas|pelo|pela|perguntar|perguntas?|personalizar|pra|quando|quer|remover|renomear|responda|responder|restaurar|resposta|salvar|sem|semana|seus?|suas?|sons|temas?|toda|todas|todos|tocar|tudo|uma|usar|volta|você)(?![\p{L}\d_-])/iu;
    // Chữ người dùng thấy: giữa các thẻ, trong title/placeholder/aria-label, và chuỗi có dấu cách.
    // "icone mais" là class CSS chứ không phải câu: câu thì viết hoa chữ đầu, hoặc có từ bốn từ.
    const isSentence = (t) => /^\p{Lu}/u.test(t) || (/^\p{L}/u.test(t) && t.split(/\s+/).length >= 4);
    const shown = (l) => [
      ...all(/>(?! )([^<>{}=;]*\p{L}[^<>{}=;]*)</gu, l), ...all(/(?:title|placeholder|aria-label|alt)="([^"]+)"/g, l),
      ...[...all(/"((?:[^"\\<>{}=;]|\\.)* (?:[^"\\<>{}=;]|\\.)*)"/g, l), ...all(/`([^`<>{}=;$]* [^`<>{}=;$]*)`/g, l)].filter(isSentence),
      ...all(/(?:title|placeholder|textContent) = "([^"]+)"/g, l),
    ].filter((t) => !t.includes("${") && !/(^|\s)[.#][a-z]/i.test(t)); // bỏ bộ chọn CSS
    for (const f of [...src, PAGE, "src/renderer/app.css"].filter((f) => !f.endsWith("magia-indice.js"))) noComments(read(f)).split("\n").forEach((l, i) => {
      if (/console\.log|querySelector|getElementById/.test(l) && !/[ãõç]/i.test(l)) return;
      const accent = /[ãõçáéíóúâêôà]/i.test(l) && !allowed.test(l), hit = accent ? null : shown(l).find((t) => words.test(t));
      if (accent || hit) errors.push(`${f}:${i + 1}: còn tiếng Bồ Đào Nha: ${(hit || l.slice(Math.max(0, l.search(/[ãõçáéíóúâêôà]/i) - 40)).slice(0, 90)).trim()}`);
    });
  },
};

const name = process.argv[2];
if (!checks[name]) { console.error(`Dùng: node scripts/static-check.mjs <${Object.keys(checks).join("|")}>`); process.exit(64); }
checks[name]();
for (const e of errors.slice(0, 40)) console.log(e);
if (errors.length > 40) console.log(`… và ${errors.length - 40} chỗ nữa`);
process.exit(errors.length ? 1 : 0);
