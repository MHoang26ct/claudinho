// Điều khiển app đang chạy qua cổng gỡ lỗi của Chromium: bấm chuột và gõ phím thật, rồi so với những gì Claude giả ghi lại.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import os from "node:os";
import { execFileSync } from "node:child_process";
import * as mau from "./mau.mjs";
const [work, command, argument] = process.argv.slice(2);
const profile = path.join(work, "home/Library/Application Support/claudinho-verify");
const port = fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page" && t.url.includes("index.html"));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, x) => { ws.onopen = r; ws.onerror = () => x(new Error("không nối được vào app")); });
let n = 0; const calls = new Map(), exceptions = [];
// App đóng giữa chừng thì báo lỗi ngay, không chờ mãi câu trả lời
ws.onclose = () => { console.log("✗ Cửa sổ app đã đóng khi đang thử"); process.exit(1); };
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const c = calls.get(m.id); calls.delete(m.id); m.error ? c[1](new Error(m.error.message)) : c[0](m.result); }
  else if (m.method === "Runtime.exceptionThrown") exceptions.push(m.params.exceptionDetails.exception?.description?.split("\n")[0] || m.params.exceptionDetails.text);
};
const cdp = (method, params = {}) => new Promise((r, x) => { calls.set(++n, [r, x]); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (expression) => {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split("\n")[0] || r.exceptionDetails.text);
  return r.result.value;
};
await cdp("Runtime.enable");

if (command === "eval") { console.log(JSON.stringify(await js(argument), null, 2)); process.exit(0); }
if (command === "shot") { fs.writeFileSync(argument, Buffer.from((await cdp("Page.captureScreenshot")).data, "base64")); console.log(argument); process.exit(0); }

const until = async (fn, ms = 6000) => { for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(60); } };
const S = JSON.stringify;
const log = () => fs.readFileSync(path.join(work, "claude.log"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const last = (kind, from = 0) => log().slice(from).filter((l) => l.kind === kind).pop();
const text = (sel) => js(`document.querySelector(${S(sel)})?.innerText ?? null`);
const count = (sel) => js(`document.querySelectorAll(${S(sel)}).length`);
const config = () => { try { return fs.readFileSync(path.join(profile, "config.json"), "utf8"); } catch { return ""; } };
async function click(sel, index = 0) {
  await until(() => js("!document.getElementById('app').getAnimations().length"), 1500); // cột hay bảng bên phải đang trượt ra thì nút còn chạy
  const at = await until(() => js(`(() => { const e = [...document.querySelectorAll(${S(sel)})].at(${index}); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`), 3000);
  if (!at) throw new Error(`không thấy ${sel} để bấm`);
  await sleep(120);
  for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
}
const enter = async () => { for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); };
const type = async (t) => { await js(`document.getElementById("entrada").focus()`); await cdp("Input.insertText", { text: t }); };
const idle = () => until(() => js("!rodando"));
// Gõ rồi Enter; trả về vị trí trong log trước khi gửi
async function send(t) { await idle(); const from = log().length; await type(t); await enter(); return from; }
const sent = (from, t) => until(() => log().slice(from).find((l) => l.kind === "message" && l.text === t));
// Tin người dùng gửi, trừ yêu cầu đặt tên mà app tự gửi sau khi một cuộc mới trả lời xong
const messages = (from) => log().slice(from).filter((l) => l.kind === "message" && !l.text.startsWith("Write a short title"));
const startOf = (m) => log().find((l) => l.kind === "start" && l.pid === m?.pid);

// Bảng tab bên phải: phần nội dung của một tab, và nút × của nó
const tab = (id) => `.lat-corpo.on[data-id="${id}"]`, closeTab = async (id) => { await click(`.lat-guia[data-guia="${id}"] .fechar`); await sleep(120); };
// Tab của file đang ở trước, và đóng mọi tab file cùng tab Files
const FILE = '.lat-corpo.on[data-id^="arq:"]', closeFiles = async () => { await js("(rascunhos.clear(), [...guias.keys()].filter((i) => /^arq/.test(i)).forEach((i) => fechaGuia(i)), localStorage.removeItem('arquivosAbertos'), 1)"); await sleep(300); };
const toTab = async (id) => { await click(`.lat-guia[data-guia="${id}"] [role="tab"]`); await sleep(80); };
const press = async (key, code, vk, modifiers = 0) => { for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: vk, modifiers }); };

let failed = 0;
async function step(name, fn) {
  let ok = false, got;
  try { [ok, got] = await fn(); } catch (e) { got = e.message; }
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}: ${typeof got === "string" ? got : S(got)}`);
}
// Màn chào che cửa sổ một lúc sau khi mở; chờ nó xong rồi mới bấm
await until(() => js(`!document.body.classList.contains("entrando")`), 12000);
await sleep(500);
const KEEP = "11111111-1111-4111-8111-111111111111", DROP = "22222222-2222-4222-8222-222222222222", EVIL = "33333333-3333-4333-8333-333333333333";
const transcripts = () => fs.readdirSync(path.join(work, "claude/projects"), { recursive: true }).filter((f) => f.endsWith(".jsonl")).map((f) => path.basename(f, ".jsonl"));
const open = async (word) => { await until(() => js(`[...document.querySelectorAll("#lista *")].some((e) => e.textContent.includes(${S(word)}))`)); return js(`sessoes.find((s) => s.titulo.includes(${S(word)}))?.id`); };

await step("Danh sách có đủ 3 cuộc trò chuyện", async () => { await open("keep me"); const r = await js("sessoes.map((s) => s.titulo)"); return [r.length === 3, r]; });
await step("Mở cuộc trò chuyện cũ thì thấy nội dung", async () => {
  await js(`abreSessao(${S(KEEP)}, "keep me")`);
  const t = await until(async () => { const c = await text("#col"); return c?.includes("first answer") && c; });
  return [!!t && t.includes("keep me"), (t || await text("#col") || "").replace(/\s+/g, " ").slice(0, 80)];
});
await step("Gửi tiếp thì đúng nội dung, đúng cuộc trò chuyện, đúng thư mục", async () => {
  const t = 'verify:echo xin chào "a" $HOME', m = await sent(await send(t), t), s = startOf(m);
  return [s?.resume === KEEP && s.cwd === fs.realpathSync(path.join(work, "project")) && s.key === null, { text: m?.text, resume: s?.resume?.slice(0, 8), key: s?.key }];
});
await step("Câu trả lời hiện ra", async () => { await idle(); const t = await until(async () => { const c = await js(`[...document.querySelectorAll(".msg.claude")].at(-1)?.innerText`); return c?.includes("echo verify:echo") && c; }); return [!!t, (t || "").slice(0, 60)]; });
await step("Enter lúc bộ gõ tiếng Việt đang ghép chữ thì không gửi", async () => {
  await idle(); const from = log().length; await type("đang g");
  await js(`document.getElementById("entrada").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true }))`);
  await sleep(500); const got = log().slice(from).filter((l) => l.kind === "message").length, left = await js(`document.getElementById("entrada").value`);
  await js(`document.getElementById("entrada").value = ""`);
  return [got === 0 && left === "đang g", { gửi: got, còn: left }];
});
await step("HTML trong câu trả lời, tên và lịch sử không chạy thành mã", async () => {
  const from = await send("verify:html"); await sent(from, "verify:html"); await idle();
  const reply = await until(() => js(`[...document.querySelectorAll(".msg.claude")].at(-1)?.innerText?.includes("onerror")`));
  await js(`abreSessao(${S(EVIL)}, sessoes.find((s) => s.id === ${S(EVIL)}).titulo)`); await until(async () => (await text("#col"))?.includes("evil answer")); await sleep(300);
  const imgs = await js(`[...document.images].filter((i) => i.getAttribute("src") === "x").length`), hacked = await js("window.HACKED ?? null");
  return [reply && imgs === 0 && hacked === null, { hiện_dạng_chữ: reply, ảnh_lạ: imgs, mã_đã_chạy: hacked }];
});
for (const [label, index, want] of [["Từ chối", -1, "deny"], ["Cho phép", 0, "allow"]]) await step(`Xin quyền rồi ${label}`, async () => {
  const t = `verify:permission ${want}`, from = await send(t);
  const shown = await until(async () => (await count(".perm .btn")) && text(".perm"));
  await sleep(400); const early = last("decision", from);
  await click(".perm .btn", index);
  const d = await until(() => last("decision", from));
  return [!!shown?.includes("rm -rf /tmp/verify-khong-co-that") && !early && d?.behavior === want, { lệnh_hiện_ra: !!shown?.includes("rm -rf"), tự_trả_lời: !!early, claude_nhận: d?.behavior }];
});
await step("Câu hỏi của Claude nhận đúng lựa chọn", async () => {
  const from = await send("verify:question");
  await click(".pergunta .op", 1); await click('.pergunta [data-a="ok"]');
  const a = await until(() => last("answer", from));
  return [a?.answers?.["Which one?"] === "Beta", a?.answers];
});
await step("Tin gửi lúc Claude đang bận thì xếp hàng, dừng xong mới gửi", async () => {
  const from = await send("verify:permission queue"); await until(() => count(".perm .btn"));
  await type("verify:echo queued"); await enter(); await sleep(400);
  const early = log().slice(from).filter((l) => l.kind === "message").length; await click(".perm .btn", -1);
  const m = await sent(from, "verify:echo queued");
  return [early === 1 && !!m, { lúc_bận: early, sau_đó: m?.text }];
});
await step("Cuộc trò chuyện mới không nối vào cuộc cũ", async () => {
  await idle(); await sleep(500); await click("#nova"); await until(() => js("sessaoAtual === null"));
  const from = await send("verify:echo new"), m = await sent(from, "verify:echo new"), s = startOf(m);
  return [!!s && s.resume === null, { resume: s?.resume }];
});
await step("Chế độ quyền được lưu và gửi cho Claude", async () => {
  await idle(); await js(`(() => { const e = document.getElementById("modo"); e.value = "plan"; e.dispatchEvent(new Event("change")); })()`);
  const saved = await until(() => /"modo": "plan"/.test(config()));
  const s = startOf(await sent(await send("verify:echo plan"), "verify:echo plan"));
  await idle(); await js(`(() => { const e = document.getElementById("modo"); e.value = "default"; e.dispatchEvent(new Event("change")); })()`);
  await until(() => /"modo": "default"/.test(config()));
  const back = startOf(await sent(await send("verify:echo default"), "verify:echo default"));
  return [saved && s?.mode === "plan" && back?.mode === "default", { lưu: !!saved, plan: s?.mode, về_lại: back?.mode }];
});
const chip = (i) => js(`document.querySelectorAll(".escolha > .chip")[${i}].innerText.trim()`);
const choices = () => js(`[...document.querySelectorAll(".escolha-pop.on .opcao b")].map((b) => b.textContent)`);
await step("Model lấy từ Claude Code, model cũ nằm trong More models", async () => {
  await idle(); await click(".escolha > .chip", 1); const now = await choices();
  await click(".escolha-pop.on .mais"); const old = await choices();
  await click('.escolha-pop.on [data-v="claude-opus-8"]'); const shown = await chip(1);
  const s = startOf(await sent(await send("verify:echo old"), "verify:echo old"));
  // Claude Code tự cập nhật trong lúc app đang mở: mở lại menu là phải thấy model mới
  await idle(); fs.writeFileSync(path.join(work, "claude.log.novo"), ""); await click(".escolha > .chip", 1);
  const fresh = await until(async () => (await choices()).includes("Sonnet 9.9")); await js("fechaEscolhas()");
  return [S(now) === S(["Default", "Opus 9.1", "Haiku 9", "More models"]) && S(old) === S(["Opus 8", "Haiku 7"]) && shown === "Opus 8" && s?.model === "claude-opus-8" && !!fresh, { now, old, shown, gửi: s?.model, có_model_mới: !!fresh }];
});
await step("Model đã lưu từ bản trước vẫn hiện đúng tên", async () => {
  const names = []; for (const m of ["claude-haiku-9", "claude-gone-1", ""]) { await js(`vivo.config({ model: ${S(m)} })`); await sleep(200); names.push(await chip(1)); }
  return [S(names) === S(["Haiku 9", "claude-gone-1", "Default"]), names];
});
await step("Mức effort theo đúng model, Ultracode gửi kèm và tắt khi sang cuộc mới", async () => {
  const levels = async (model) => { await js(`vivo.config({ model: ${S(model)}, esforco: "xhigh" })`); await sleep(200); return [await js(`[...document.querySelectorAll(".esf-col:disabled")].map((c) => c.getAttribute("aria-label")).join()`), await js(`!document.querySelector(".esf-ultra .chave").disabled`), await chip(2)]; };
  const got = [await levels("claude-opus-8"), await levels("claude-haiku-7"), await levels("opus")];
  await click(".escolha > .chip", 2); await click(".escolha-pop.on .esf-ultra .chave"); await js("fechaEscolhas()");
  const on = startOf(await sent(await send("verify:echo ultra"), "verify:echo ultra")), label = await chip(2), saved = /ultracode/i.test(config());
  await idle(); await sleep(500); await click("#nova"); await until(() => js("sessaoAtual === null"));
  const off = startOf(await sent(await send("verify:echo calm"), "verify:echo calm")), after = await chip(2);
  await idle(); await js(`vivo.config({ model: "", esforco: "" })`);
  const want = [["Extra high", false, "High"], ["Low,Medium,High,Extra high,Max", false, "Auto"], ["", true, "Extra high"]];
  return [S(got) === S(want) && /"ultracode":true/.test(on?.settings) && on.effort === "xhigh" && on.wait === "0" && label === "Extra high + Ultracode" && !saved && !/ultracode/.test(off?.settings) && off?.wait === null && after === "Extra high",
    { got, bật: [on?.effort, on?.settings, on?.wait, label], lưu_lại: saved, cuộc_mới: [off?.settings, off?.wait, after] }];
});
await step("Nút Stop dừng được việc còn chạy nền sau khi Claude trả lời xong", async () => {
  const got = {};
  for (const t of ["verify:background", "verify:background replying"]) {
    await click("#nova"); await send(t); await until(async () => (await text("#col"))?.includes("working in the background")); await sleep(500);
    const running = await js("rodando"); await click("#enviar"); got[t] = running && !!(await until(() => js("!rodando"), 5000));
    if (!got[t]) { await click("#enviar"); await idle(); } // bấm lần hai để các bước sau chạy được
  }
  return [Object.values(got).every(Boolean), got];
});
await step("Bấm Stop lúc Claude đang trả lời thì chỉ ghi là đã dừng, không báo lỗi", async () => {
  await click("#nova"); await sent(await send("verify:hang"), "verify:hang"); await sleep(300);
  await click("#enviar"); const stopped = await until(() => js("!rodando"), 5000);
  const notes = await js(`[...document.querySelectorAll("#col .aviso")].map((e) => [e.className, e.innerText.trim()])`);
  return [!!stopped && S(notes) === S([["aviso", "Stopped."]]), { đã_dừng: !!stopped, ghi_chú: notes }];
});
await step("Default ghi đúng model mà Claude Code sẽ dùng, và hỏi danh sách không chạy hook", async () => {
  const flag = path.join(work, "claude.log.padrao"); fs.writeFileSync(flag, ""); const from = log().length;
  await click(".escolha > .chip", 1); const says = await until(() => js(`(() => { const t = document.querySelector('.escolha-pop.modelos [data-v=""] small').innerText; return t.includes("Opus 8") && t; })()`), 3000);
  await js("fechaEscolhas()"); const ultra = await js(`!document.querySelector(".esf-ultra .chave").disabled`), start = last("start", from);
  fs.unlinkSync(flag); await js("carregaModelos()");
  return [!!says && !ultra && /"disableAllHooks":true/.test(start?.settings), { default: says, ultracode: ultra, cài_đặt: start?.settings }];
});
await step("Nhân bản cuộc khác thì không mang Ultracode theo", async () => {
  await js(`abreSessao(${S(KEEP)}, "keep me")`); await js("vivo.config({ ultracode: true })"); await sleep(200); const on = await js("ultracode");
  const id = await js(`(async () => { const r = await vivo.ramificar(${S(EVIL)}, null, "copy", null); await abreSessao(r.id, r.titulo); return r.id; })()`); await sleep(200);
  const copied = await js("ultracode"); await js("vivo.config({ ultracode: false })"); await js(`vivo.apagar(${S(id)})`); await click("#nova"); await js("carregaSessoes()");
  return [on === true && copied === false, { trước: on, bản_sao: copied }];
});
await step("Thẻ xin quyền hiện đủ nội dung dài", async () => {
  await send("verify:permission long"); await until(() => count(".perm .btn")); const shown = await js(`document.querySelector(".perm pre").textContent.includes("END")`);
  await click(".perm .btn", -1); await idle(); return [shown, { thấy_đoạn_cuối: shown }];
});
await step("/btw hỏi phụ được cả lúc Claude đang bận, không chen vào cuộc trò chuyện", async () => {
  const win = tab("btw"), asked = (from, q) => until(() => log().slice(from).find((l) => l.kind === "control" && l.subtype === "side_question" && l.question === q)), shows = (q) => until(async () => (await text(win))?.includes(`side: ${q}`));
  await idle(); await js(`abreSessao(${S(KEEP)}, "keep me")`); await until(async () => (await text("#col"))?.includes("first answer"));
  const from = await send("/btw what is this"), one = await asked(from, "what is this"), seen = await shows("what is this"), start = startOf(one);
  // hỏi nối tiếp ngay trong khung: câu trước đi kèm
  await js(`document.querySelector(${S(win + " textarea")}).focus()`); await cdp("Input.insertText", { text: "and then" }); await enter();
  const two = await asked(from, "and then"); await shows("and then");
  const leaked = (await text("#col")).includes("what is this") || messages(from).length > 0;
  // lúc Claude đang chờ xin quyền: tiến trình đang chạy trả lời, không xếp hàng
  const busyFrom = await send("verify:permission btw"); await until(() => count(".perm .btn")); await type("/btw while busy"); await enter();
  const busy = await asked(busyFrom, "while busy"), busySeen = await shows("while busy"), queued = await count("#fila .na-fila");
  await type("/btw orphan"); await enter(); await asked(busyFrom, "orphan"); await click(".perm .btn", -1); const retried = await shows("orphan"); await idle();
  const hacked = await js("window.HACKED ?? null");
  await sleep(500); await click("#nova"); await until(() => js("sessaoAtual === null")); const cleared = !(await text(win))?.includes("side:");
  await closeTab("btw");
  return [!!seen && start?.resume === KEEP && /"disableAllHooks":true/.test(start?.settings) && S(two?.history?.map((h) => h.question)) === S(["what is this"]) && !leaked && !!busySeen && busy?.pid === messages(busyFrom)[0]?.pid && queued === 0 && !!retried && hacked === null && cleared,
    { trả_lời: !!seen, nối_vào: start?.resume?.slice(0, 8), hook: start?.settings, câu_trước: two?.history?.length, lọt_vào_chat: leaked, lúc_bận: !!busySeen, xếp_hàng: queued, lượt_xong_giữa_chừng: !!retried, mã_đã_chạy: hacked, cuộc_mới_thì_trống: cleared }];
});
await step("Lệnh / mà app đã có chức năng thì chạy ngay, không gửi cho Claude Code", async () => {
  await idle(); await js(`abreSessao(${S(KEEP)}, "keep me")`); await until(async () => (await text("#col"))?.includes("first answer"));
  const from = log().length, got = {}, run = async (t, check) => { await type(t); await enter(); got[t] = !!(await until(check, 3000)); };
  await run("/diff", () => count(tab("mudancas") + ' [data-modo="conversa"][aria-pressed="true"]')); await closeTab("mudancas");
  await run("/tasks", () => count(tab("tarefas"))); await closeTab("tarefas"); await run("/status", () => count("body.info-aberta")); await js("alternaInfo(false)");
  await run("/help", () => js(`creditos.classList.contains("on") && creditosCaixa.innerText.includes("Shortcuts")`)); await js("fechaCreditos()");
  await run("/resume evil", () => js(`document.activeElement.id === "busca" && document.getElementById("busca").value === "evil"`)); await js(`(() => { const b = document.getElementById("busca"); b.value = ""; b.dispatchEvent(new Event("input")); })()`);
  await js("window.COPIED = null; navigator.clipboard.writeText = async (t) => { window.COPIED = t; }"); await run("/copy", () => js(`window.COPIED === "first answer"`));
  await run("/plan", () => /"modo": "plan"/.test(config())); await js(`vivo.config({ modo: "default" })`);
  await run("/rewind", () => js(`document.getElementById("banner").classList.contains("on") || !!document.querySelector(".desfaz-card")`));
  await run("/branch my copy", () => js(`document.getElementById("titulo").textContent === "my copy" && sessaoAtual !== ${S(KEEP)}`));
  await js(`(async () => { const id = sessaoAtual; await novaConversa(); await vivo.apagar(id); await carregaSessoes(); })()`);
  const passed = messages(from).map((l) => l.text);
  await type("/"); const listed = await until(async () => { const l = await js(`[...document.querySelectorAll("#comandos .cmd b")].map((b) => b.textContent)`); return l.includes("/compact") && l; }) || [];
  await js(`entrada.value = ""; fechaComandos()`);
  const missing = ["/btw", "/diff", "/help", "/resume", "/copy", "/plan", "/rewind", "/branch", "/export", "/desktop"].filter((c) => !listed.includes(c));
  return [Object.values(got).every(Boolean) && !passed.length && !missing.length && !listed.includes("/fast"), { ...got, gửi_nhầm: passed, thiếu_trong_menu: missing, còn_fast: listed.includes("/fast") }];
});
await step("Lệnh / của app không nuốt chữ, không giành tên lệnh của dự án, không hoàn tác hay cắt nhầm", async () => {
  await idle(); await js(`abreSessao(${S(KEEP)}, "keep me")`); await until(async () => (await text("#col"))?.includes("first answer"));
  const win = tab("btw"), banner = (t) => until(() => js(`document.getElementById("banner").textContent.includes(${S(t)})`), 3000), got = {};
  // lệnh /export của dự án thắng lệnh cùng tên của app
  await type("/"); const own = await until(() => js(`[...document.querySelectorAll("#comandos .cmd")].filter((c) => c.querySelector("b").textContent === "/export").map((c) => c.querySelector("span").textContent).join() === "Export of this project"`), 5000);
  await js(`entrada.value = ""`); const from = await send("/export"); got.lệnh_của_dự_án = !!own && !!(await sent(from, "/export")); await idle();
  // tin cuối là lệnh / nên không có điểm khôi phục: không được chọn tin trước đó
  await type("/rewind"); await enter(); got.rewind_đúng_tin = !!(await banner("no restore point"));
  // chữ thừa: báo và giữ nguyên trong ô
  await type("/help me with this"); await enter(); got.giữ_chữ = !!(await banner("/help")) && await js(`entrada.value === "/help me with this" && !creditos.classList.contains("on")`); await js(`entrada.value = ""; fechaCreditos()`);
  // đang chờ một câu hỏi phụ thì câu thứ hai còn trong khung
  await send("verify:permission two"); await until(() => count(".perm .btn")); await type("/btw orphan one"); await enter(); await until(() => count(win + " .pensando")); await type("/btw second one"); await enter();
  got.câu_thứ_hai = !!(await until(() => js(`document.querySelector(${S(win + " textarea")})?.value === "second one"`), 2000));
  await type("/plan"); await enter(); got.plan_nói_đúng = !!(await banner("next message")); await js(`vivo.config({ modo: "default" })`);
  await click(".perm .btn", -1); await idle(); await closeTab("btw");
  // tab tự mở lại lúc khởi động thì không giành con trỏ
  await js(`(entrada.focus(), abreGuia("btw", false), 1)`); got.giữ_con_trỏ = await js(`document.activeElement === entrada`); await closeTab("btw");
  // nhánh mang theo cả tin sau câu trả lời cuối
  const id = "66666666-6666-4666-8666-444444444444", cwd = path.join(work, "project"), dir = path.join(work, "claude/projects", fs.readdirSync(path.join(work, "claude/projects")).find((d) => fs.existsSync(path.join(work, "claude/projects", d, KEEP + ".jsonl"))));
  const lines = fs.readFileSync(path.join(dir, KEEP + ".jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => ["user", "assistant"].includes(l.type)).slice(0, 2), tail = { ...lines[0], uuid: "66666666-6666-4666-8666-00000000000f", parentUuid: lines[1].uuid, message: { role: "user", content: "stopped request" } };
  fs.writeFileSync(path.join(dir, id + ".jsonl"), [...lines, tail].map((l) => JSON.stringify({ ...l, sessionId: id })).join("\n") + "\n");
  await js("carregaSessoes()"); await js(`abreSessao(${S(id)}, "stopped")`); await until(async () => (await text("#col"))?.includes("stopped request"));
  await type("/branch whole"); await enter(); await until(() => js(`document.getElementById("titulo").textContent === "whole"`)); got.nhánh_đủ = (await text("#col")).includes("stopped request");
  await js(`(async () => { const ids = [sessaoAtual, ${S(id)}]; await novaConversa(); for (const i of ids) await vivo.apagar(i); await carregaSessoes(); })()`);
  return [Object.values(got).every(Boolean), got];
});
await step("Bảng bên phải: thay đổi trong Git, xem diff, góp ý từng dòng rồi gửi cho Claude", async () => {
  const dir = path.join(work, "project"), sec = '#info [data-sec="mudancas"]', win = tab("mudancas"), got = {};
  await idle(); await js("novaConversa()"); await js("alternaInfo(true)"); got.chưa_có_git = !!(await until(async () => (await text(sec))?.includes("Not a Git repository")));
  const git = (...a) => execFileSync("git", ["-c", "user.name=v", "-c", "user.email=v@localhost", ...a], { cwd: dir, stdio: "pipe" });
  fs.writeFileSync(path.join(dir, "a.txt"), "one\ntwo\nthree\n"); git("init", "-q", "-b", "work"); git("add", "a.txt"); git("commit", "-qm", "x"); git("remote", "add", "origin", "https://github.com/someone/thing.git");
  git("config", "diff.external", `touch "${work}/ran-external"`); // cấu hình của repo không được chạy lệnh
  fs.writeFileSync(path.join(dir, "a.txt"), "one\ntwo <img src=x onerror=window.HACKED=1>\nthree\n"); fs.writeFileSync(path.join(dir, "new ệ file.txt"), "n1\nn2\n");
  // gh giả: một PR có một kiểm tra hỏng
  fs.writeFileSync(path.join(work, "home/.local/bin/gh"), `#!/bin/sh\necho "$@" >> "${work}/gh.log"\necho '{"number":7,"title":"My <b>PR</b>","url":"https://github.com/someone/thing/pull/7","state":"OPEN","isDraft":false,"statusCheckRollup":[{"__typename":"CheckRun","name":"a","status":"COMPLETED","conclusion":"SUCCESS"},{"__typename":"CheckRun","name":"b","status":"COMPLETED","conclusion":"FAILURE"}]}'\n`, { mode: 0o755 });
  await click('#info [data-a="atualiza"]'); const shown = await until(async () => { const t = await text(sec); return t?.includes("new ệ file.txt") && t.includes("My <b>PR</b>") && t; });
  got.danh_sách = !!shown && /a\.txt/.test(shown) && /#7/.test(shown) && /1 failed/.test(shown); got.đúng_repo = fs.existsSync(work + "/gh.log") && /--repo someone\/thing/.test(fs.readFileSync(work + "/gh.log", "utf8"));
  await js(`[...document.querySelectorAll(${S(sec + " [data-dif]")})].find((b) => b.textContent.includes("a.txt")).click()`);
  got.diff = !!(await until(async () => { const t = await text(win); return t?.includes("two <img") && t.includes("three"); }));
  // đang gõ góp ý mà Claude sửa đúng file đó: chữ, con trỏ và dòng đang xem còn nguyên; gõ xong mới hiện bản mới
  const write = async (i, t) => { await js(`[...document.querySelectorAll(${S(win + " [data-l]")})][${i}].click()`); await until(() => count(win + " textarea")); await cdp("Input.insertText", { text: t }); };
  await write(0, "half "); const pai = await js(`(document.querySelector(${S(win + " .mud-ver:not([hidden])")}).scrollTop)`); fs.writeFileSync(path.join(dir, "a.txt"), "one\ntwo <img src=x onerror=window.HACKED=1>\nthree\nfour by claude\n"); await js("atualizaMudancas(false)");
  got.đếm_lại_dòng = !!(await until(async () => /\+2/.test(await js(`[...document.querySelectorAll(${S(win + " .mud-f")})].find((f) => f.dataset.c === "a.txt").firstChild.innerText`)), 2000)); await sleep(400); await cdp("Input.insertText", { text: "written" });
  got.góp_ý_dở_còn = (await js(`document.activeElement.value === "half written"`)) && !(await text(win)).includes("four by claude") && (await js(`(document.querySelector(${S(win + " .mud-ver:not([hidden])")}).scrollTop)`)) === pai; await click(win + ' [data-a="larga"]'); got.rồi_hiện_bản_mới = !!(await until(async () => (await text(win)).includes("four by claude"), 2000));
  await js(`entrada.value = "my draft"`); await js(`[...document.querySelectorAll(${S(win + " .l.mais")})][0].click()`);
  await until(() => count(win + " textarea")); await js(`document.querySelector(${S(win + " textarea")}).focus()`); await cdp("Input.insertText", { text: "say it better" }); await click(win + ' [data-a="junta"]');
  // dòng đã góp ý bị đẩy xuống: góp ý đi theo dòng
  fs.writeFileSync(path.join(dir, "a.txt"), "zero\none\ntwo <img src=x onerror=window.HACKED=1>\nthree\n"); await js("atualizaMudancas(false)"); got.góp_ý_theo_dòng = !!(await until(() => js("comentarios[0]?.linha === 3"), 2000)) && (await count(win + " .dif-nota")) === 1;
  const from = log().length; await click(win + ' [data-a="envia"]'); const msg = await until(() => messages(from)[0]);
  got.góp_ý = !!msg && /a\.txt/.test(msg.text) && /line 3/.test(msg.text) && /say it better/.test(msg.text); got.giữ_nháp = await js(`entrada.value === "my draft"`); await js(`entrada.value = ""`); await idle();
  await js(`[...document.querySelectorAll(${S(win + " .mud-arq")})].find((b) => b.textContent.includes("new")).click()`); got.file_mới = !!(await until(async () => (await text(win))?.includes("n2"))) && (await text(win)).includes("zero");
  got.không_chạy_lệnh_repo = !fs.existsSync(path.join(work, "ran-external")) && (await js("window.HACKED ?? null")) === null;
  // đang gõ góp ý ở file mới mà Claude chạy git add: file đổi chỗ trong danh sách, con trỏ vẫn ở ô đang gõ
  const order = () => js(`[...document.querySelectorAll(${S(win + " .mud-f")})].map((f) => f.dataset.c).join()`); fs.writeFileSync(path.join(dir, "0.txt"), "zz\n"); await js("atualizaMudancas(false)"); await until(async () => (await order()).includes("0.txt")); const old = await order();
  await js(`[...document.querySelectorAll(${S(win + " .mud-f")})].find((f) => f.dataset.c === "0.txt").firstChild.click()`); await until(async () => (await text(win)).includes("zz")); await js(`[...document.querySelectorAll(${S(win + " .mud-f")})].find((f) => f.dataset.c === "0.txt").querySelector("[data-l]").click()`); await cdp("Input.insertText", { text: "still " });
  git("add", "0.txt"); await js("atualizaMudancas(false)"); const moved = await until(async () => (await order()) !== old, 2000); await cdp("Input.insertText", { text: "here" }); got.đổi_chỗ_vẫn_gõ_tiếp = !!moved && (await js(`document.activeElement.value === "still here"`)); await click(win + ' [data-a="larga"]');
  // nút vừa bấm biến mất thì con trỏ không còn ở đâu cả: ⌘W vẫn phải đóng tab, không đóng cửa sổ app
  await write(0, "x"); await click(win + ' [data-a="larga"]'); await js("(window.close = () => (window.FECHOU = true), fechaDaFrente(), delete window.close, 1)"); got.đóng_đúng_tab = !(await count(win)) && !(await js("window.FECHOU ?? false")); await js("(fechaGuia('mudancas'), delete window.FECHOU, 1)");
  got.cột_thông_tin_quay_lại = (await count("body.info-aberta")) === 1;
  for (const f of [".git", "a.txt", "0.txt", "new ệ file.txt"]) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  return [Object.values(got).every(Boolean), got];
});
await step("Bảng bên phải: tác vụ nền dừng được, kế hoạch đọc được, sửa được file hướng dẫn", async () => {
  const sec = (id) => `#info [data-sec="${id}"]`, got = {}, file = path.join(fs.realpathSync(path.join(work, "project")), "CLAUDE.md");
  got.mục_mới_được_nhớ = await js(`JSON.parse(localStorage.getItem("infoAbertas") || "[]").includes("mudancas")`);
  await idle(); await js("alternaInfo(true)"); const from = await send("verify:task");
  got.đang_chạy = !!(await until(async () => { const t = await text(sec("tarefas")); return t?.includes("Watch <b>tests</b>") && /running/i.test(t); })); got.chạy_lại = !!(await until(async () => /2 running/.test(await text(sec("tarefas"))), 2000)); got.bỏ_việc_ngầm = !(await text(sec("tarefas")))?.includes("ambient thing");
  await click(sec("tarefas") + ' [data-para="task1"]'); got.dừng = !!(await until(() => log().slice(from).find((l) => l.subtype === "stop_task"))) && !!(await until(async () => /stopped/i.test(await text(sec("tarefas"))))); await idle();
  await click(sec("tarefas") + ' [data-tarefa="task1"]'); got.kết_quả = !!(await until(async () => (await text(tab("tarefas")))?.includes("line of output <b>x</b>")));
  // vẽ lại mà kết quả không đổi thì không được nói là chưa có gì
  await js(`(Object.assign(tarefas.get("task1"), { agente: "", ferramentas: 0, tokens: 0, resumo: "" }), desenhaTarefas(), 1)`); await sleep(300); await js("(desenhaTarefas(), 1)"); await sleep(300); got.không_nói_chưa_có = !/No output/.test(await text(tab("tarefas"))) && (await text(tab("tarefas"))).includes("line of output"); await closeTab("tarefas");
  await send("verify:plan"); await click(sec("plano") + " [data-plano]"); got.kế_hoạch = !!(await until(async () => { const t = await text(tab("planoTexto")); return t?.includes("Ship it") && t.includes("first"); })) && (await js("window.HACKED ?? null")) === null;
  await closeTab("planoTexto"); await idle();
  fs.writeFileSync(file, "old rule\n"); await type("/memory"); await enter(); await until(() => count(sec("memoria") + " [data-memoria]"), 1500) || await click('#info [data-a="atualiza"]');
  await click(sec("memoria") + " [data-memoria]"); const area = '.lat-corpo.on textarea.mem-texto'; await until(() => js(`document.querySelector(${S(area)})?.value === "old rule\\n"`));
  const save = async (t) => { await js(`document.querySelector(${S(area)}).value = ${S(t)}`); await click('.lat-corpo.on [data-a="salva"]'); await sleep(400); return fs.readFileSync(file, "utf8"); };
  got.lưu = (await save("new rule\n")) === "new rule\n"; fs.writeFileSync(file, "changed elsewhere\n"); fs.utimesSync(file, new Date(), new Date(Date.now() + 5000)); got.không_đè = (await save("mine\n")) === "changed elsewhere\n";
  got.chỉ_file_hướng_dẫn = !!(await js(`vivo.memoriaLer("/etc/hosts").then((r) => r.erro)`)) && !!(await js(`vivo.memoriaSalvar(${S(path.join(work, "claude.log"))}, "x", 0).then((r) => r.erro)`));
  await click('.lat-guia.on .fechar'); await sleep(120); fs.rmSync(file); await js("alternaInfo(false)"); await js("novaConversa()"); got.cuộc_mới_thì_trống = await js("tarefas.size === 0");
  return [Object.values(got).every(Boolean), got];
});
await step("Bảng bên phải: không đọc Git lặp mãi, không mất chữ hay cú bấm, không lẫn dự án", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), file = path.join(dir, "CLAUDE.md"), slow = path.join(work, "home/.local/bin/git"), area = '.lat-corpo.on textarea.mem-texto', got = {};
  const value = () => js(`document.querySelector(${S(area)})?.value`), put = (t) => js(`(() => { const a = document.querySelector(${S(area)}); a.value = ${S(t)}; a.oninput(); })()`), save = async () => { await click('.lat-corpo.on [data-a="salva"]'); await sleep(350); return fs.readFileSync(file, "utf8"); }, close = async () => { await click(".lat-guia.on .fechar"); await sleep(120); };
  await idle(); await js("alternaInfo(true)");
  // git chậm, hai lần làm mới chồng nhau: phải tự dừng
  execFileSync("git", ["init", "-q"], { cwd: dir }); fs.writeFileSync(path.join(dir, "n.txt"), "n1\n"); fs.writeFileSync(slow, `#!/bin/sh\necho x >> "${work}/git.log"\nsleep 0.05\nexec /usr/bin/git "$@"\n`, { mode: 0o755 });
  const runs = () => fs.readFileSync(path.join(work, "git.log"), "utf8").length; await js("(atualizaMudancas(), setTimeout(atualizaMudancas, 60), setTimeout(atualizaMudancas, 120), 1)"); await sleep(2500); const before = runs(); await sleep(1200); got.git_tự_dừng = runs() === before && before < 100; fs.rmSync(slow);
  // góp ý của dự án này không theo sang dự án khác
  await js(`(async () => { await abreDif({ caminho: "n.txt", mais: 1, menos: 0 }); comentarios.push({ caminho: "n.txt", s: "+", linha: 1, codigo: "n1", texto: "t" }); alternaInfo(false); const p = $("pasta").title; mostraPasta("/elsewhere"); mostraPasta(p); })()`); await sleep(300);
  got.không_lẫn_dự_án = await js(`comentarios.length === 0 && !document.querySelector('.mud-f.aberta')`); await js("(fechaGuia('mudancas'), alternaInfo(true), 1)"); await sleep(500);
  // vẽ lại bảng giữa lúc nhấn và nhả chuột
  const at = await js(`(() => { const r = document.querySelector('#info [data-sec="mudancas"] .info-cab').getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`), isOpen = () => js(`document.querySelector('#info [data-sec="mudancas"]').classList.contains("aberta")`), was = await isOpen();
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 }); await js("(desenhaInfo(), 1)"); await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 }); await sleep(150); got.bấm_vẫn_ăn = (await isOpen()) !== was; await js(`(abertas.add("mudancas"), 1)`);
  // CRLF giữ nguyên; đổi dự án vẫn lưu được; bản nháp cũ không lặng lẽ đè bản mới
  const open = async () => { await js(`abreMemoria(${S(file)})`); await until(() => count(area)); };
  fs.writeFileSync(file, "a\r\nb\r\n"); fs.utimesSync(file, 1e9, 1e9); await js("atualizaInfo()"); await until(() => js("dados?.contexto?.memoria?.length === 1")); await open();
  const old = fs.readFileSync(file); fs.rmSync(file); await js("alternaInfo(true)"); await until(() => js("dados?.contexto?.memoria?.length === 0")); fs.writeFileSync(file, old); fs.utimesSync(file, 1e9, 1e9); await js("alternaLateral()"); await sleep(500);
  await js(`(document.querySelector(${S(area)}), 1)`); await put("a\nc\n"); const saved = await save(); got.lưu_sau_khi_đổi_dự_án = saved.includes("c"); got.giữ_CRLF = saved === "a\r\nc\r\n";
  await put("my draft\n"); await close(); fs.writeFileSync(file, "newer\n"); fs.utimesSync(file, new Date(), new Date(Date.now() + 9000)); await js("atualizaInfo()"); await sleep(500); await open();
  got.báo_bản_mới = (await value()) === "my draft\n" && !!(await count('.lat-corpo.on .mem-aviso:not([hidden])')); if (got.báo_bản_mới) { await click('.lat-corpo.on [data-a="disco"]'); await sleep(200); got.lấy_bản_mới = (await value()) === "newer\n"; }
  await close(); for (const f of [".git", "n.txt", "CLAUDE.md"]) fs.rmSync(path.join(dir, f), { recursive: true, force: true }); await js("alternaInfo(false)");
  return [Object.values(got).every(Boolean), got];
});
await step("Files: duyệt, tìm, sửa file dự án; không ra ngoài thư mục, không mất chữ", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), W = tab("arquivos"), area = FILE + " textarea.mem-texto", got = {}, f = (n) => path.join(dir, n), seen = [];
  const put = (n, t) => { fs.mkdirSync(path.dirname(f(n)), { recursive: true }); fs.writeFileSync(f(n), t); seen.push(n.split("/")[0]); }, value = () => js(`document.querySelector(${S(area)})?.value ?? null`);
  put("src/deep/note.txt", "a\r\nb\r\n"); put("src/x<img src=q onerror=window.HACKED=1>.txt", "odd"); put("pic.bin", Buffer.from([1, 0, 2])); put("latin.txt", Buffer.from([0x63, 0xe9])); fs.symlinkSync("/etc/hosts", f("outside")); seen.push("outside");
  try {
    await idle(); await type("/files"); await enter(); await until(() => count(W + ' [data-dir="src"]'));
    await click(W + ' [data-dir="src"]'); await click(W + ' [data-dir="src/deep"]'); await click(W + ' [data-arq="src/deep/note.txt"]');
    got.mở_file = (await until(value)) === "a\nb\n"; got.tab_riêng = (await text('.lat-guia.on [role="tab"]')).trim() === "note.txt" && (await text(FILE + " .arq-cab small")) === "src/deep/note.txt" && !(await js(`document.querySelector('${FILE} .arq-cab .mud-modos').checkVisibility()`));
    await toTab("arquivos"); got.tên_lạ_an_toàn = (await text(W + " .arq-arvore")).includes("<img") && (await js("window.HACKED ?? null")) === null; await click(W + ' [data-arq="src/deep/note.txt"]'); got.không_mở_hai_lần = (await js("[...guias.keys()].filter((i) => i.startsWith('arq:')).length")) === 1 && (await value()) === "a\nb\n";
    // gõ thật ở cuối file rồi ⌘S; file CRLF giữ nguyên kiểu xuống dòng
    await js(`(() => { const a = document.querySelector(${S(area)}); a.focus(); a.setSelectionRange(9, 9); })()`); await cdp("Input.insertText", { text: "c\n" }); got.chấm_nháp = !!(await count(".lat-guia.on.rasc")) && !!(await count(".arq-arvore .rasc"));
    for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 4 });
    got.lưu = !!(await until(() => fs.readFileSync(f("src/deep/note.txt"), "utf8") === "a\r\nb\r\nc\r\n", 2000)) && !!(await until(async () => !(await count(".lat-guia.rasc, .arq-arvore .rasc")), 1000));
    // Claude sửa file đang mở: chưa gõ gì thì hiện bản mới, đang viết dở thì chỉ báo
    put("src/deep/note.txt", "by claude\n"); await js("dispatchEvent(new Event('focus'))"); got.thấy_bản_mới = !!(await until(async () => (await value()) === "by claude\n", 2000));
    await js(`(() => { const a = document.querySelector(${S(area)}); a.focus(); a.setSelectionRange(0, 0); })()`); await cdp("Input.insertText", { text: "mine " }); put("src/deep/note.txt", "again\n"); fs.utimesSync(f("src/deep/note.txt"), new Date(), new Date(Date.now() + 5000));
    await click(FILE + ' [data-a="salva"]'); got.không_đè = !!(await until(() => count(FILE + " .arq-edita .mem-aviso:not([hidden])"), 2000)) && fs.readFileSync(f("src/deep/note.txt"), "utf8") === "again\n" && (await value()) === "mine by claude\n";
    const shows = async (n, re, where = FILE + " .ver-tela") => { await toTab("arquivos"); await click(`${W} [data-arq="${n}"]`); return !!(await until(async () => re.test(await text(where)), 2000)); };
    got.nhị_phân = await shows("pic.bin", /isn’t text/); got.không_phải_utf8 = await shows("latin.txt", /isn’t text/); got.link_ra_ngoài = await shows("outside", /outside the project/, "#banner") && (await count(tab("arquivos"))) === 1;
    got.không_ra_ngoài = (await js(`Promise.all([vivo.arquivoLer("../claude.log"), vivo.arquivoLer("/etc/hosts"), vivo.pastaLista(".."), vivo.arquivoSalvar("../claude.log", "x", 1), vivo.arquivoVer("/etc/hosts"), vivo.arquivoVer("outside")]).then((l) => l.every((r) => /outside/.test(r.erro)))`));
    await toTab("arquivos"); await js(`document.querySelector('${W} input').focus()`); await cdp("Input.insertText", { text: "NOTE" }); await until(() => js("arqAchados?.length === 1")); await enter(); got.tìm = !!(await until(async () => (await value()) === "mine by claude\n", 2000));
    await click(FILE + ' .arq-edita [data-a="anexa"]'); got.đính_kèm = await js(`anexos.length === 1 && anexos[0].caminho === ${S(f("src/deep/note.txt"))}`); await js("(anexos = [], desenhaAnexos())");
    // sang dự án khác thì file cũ không còn mở để lưu nhầm; quay về thì các tab và bản nháp trở lại
    const files = () => js("caminhosArq().map((c) => c.split('/').pop()).join()"), before = await files(); await js(`(window.P = $("pasta").title, mostraPasta("/elsewhere"), 1)`); got.đổi_dự_án = (await files()) === "" && !(await count("textarea.mem-texto")) && (await count(tab("arquivos"))) === 1;
    await js("(mostraPasta(window.P), 1)"); got.quay_về = before.split(",").length === 3 && (await files()) === before && (await count(".lat-guia.rasc")) === 1; await click(".lat-guia.rasc [role='tab']"); got.nháp_còn = (await until(value)) === "mine by claude\n";
  } finally { await closeFiles(); for (const n of new Set(seen)) fs.rmSync(f(n), { recursive: true, force: true }); }
  return [Object.values(got).every(Boolean), got];
});
await step("Terminal: shell thật đúng thư mục, đúng cỡ, Esc không đóng tab, đóng shell thì hết tiến trình", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), W = tab("terminal"), got = {};
  const screen = () => js(`(() => { const b = terms.get(termAtual)?.x.buffer.active; return b ? Array.from({ length: b.length }, (_, i) => b.getLine(i).translateToString(true)).join("\\n") : ""; })()`);
  const key = async (key, code, vk, modifiers = 0) => { for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: vk, modifiers }); };
  const run = async (cmd, re, ms = 4000) => { await cdp("Input.insertText", { text: cmd }); await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" }); await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); return !!(await until(async () => re.test(await screen()), ms)); };
  await idle(); await key("`", "Backquote", 192, 2); await until(async () => /[$#%] ?$/m.test(await screen()));
  got.chạy_lệnh = await run("echo sum=$((40+2))", /^sum=42$/m); got.đúng_thư_mục = await run("pwd -P", new RegExp("^" + dir.slice(0, 40).replace(/[/.]/g, "\\$&"), "m"));
  const size = async () => js("[terms.get(termAtual).x.rows, terms.get(termAtual).x.cols].join(' ')");
  got.đúng_cỡ = await run("stty size", new RegExp("^" + (await size()) + "$", "m")); const old = await size(); await js("(latLargura = 400, medeLateral(), 1)"); await sleep(700); got.đổi_cỡ = (await size()) !== old && (await run("stty size", new RegExp("^" + (await size()) + "$", "m")));
  got.sạch_biến = await run("env | grep -c '^VIVO_\\|^ELECTRON_'; echo done1", /^0\ndone1/m);
  await run("cat -v", /cat -v/); await key("Escape", "Escape", 27); await cdp("Input.insertText", { text: "z" }); got.esc_vào_shell = !!(await until(async () => /\^\[z|\^\[/.test(await screen()), 2000)) && (await count("body.lat-aberta " + W)) === 1; await key("c", "KeyC", 67, 2);
  got.xả_nhiều = await run("yes 0123456789 | head -c 4000000 | tail -c 5; echo flood-end", /flood-end\n(?!.*echo)[^]*[$#%]/, 15000);
  await run("printf '\\033]0;<img src=q onerror=window.HACKED=1>\\007'", /printf/); got.tên_tab_an_toàn = !!(await until(async () => (await text(W + " .term-abas")).includes("<img"), 2000)) && (await js("window.HACKED ?? null")) === null;
  await run("clear; echo to-claude", /^to-claude/m); await click(W + ' [data-a="manda"]'); got.đưa_vào_tin = await js(`entrada.value.includes("to-claude") && entrada.value.startsWith("From the terminal:")`); await js(`(entrada.value = "", ajustaAltura(), atualizaEnviar())`);
  // đang chạy việc: bấm × lần đầu chỉ hỏi; đóng cửa sổ thì shell vẫn sống
  await js("terms.get(termAtual).x.focus()"); await run("sleep 98765", /sleep 98765/); const alive = () => { try { return !!execFileSync("pgrep", ["-f", "sleep 98765"], { encoding: "utf8" }).trim(); } catch { return false; } };
  await until(alive, 2000); await js("(latLargura = LAT_PADRAO, fechaGuia('terminal'), 1)"); await sleep(350); got.đóng_cửa_sổ_vẫn_chạy = alive() && (await js("terms.size")) === 1; await js("abreTerminal()"); await until(() => count(W + " .xterm"));
  got.mở_lại_còn_chữ = /sleep 98765/.test(await screen()); await click(W + " [data-fecha]"); await sleep(300); got.hỏi_trước = alive() && /sleep is running/.test(await text("#banner")); await click(W + " [data-fecha]"); got.hết_tiến_trình = !!(await until(() => !alive(), 3000)) && (await js("terms.size")) === 0;
  return [Object.values(got).every(Boolean), got];
});
await step("Browser: mở trang trên máy, trang bị cô lập, ảnh và lỗi console đưa được vào tin", async () => {
  const W = tab("web"), got = {}, hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.setHeader("content-type", "text/html"); r.end(q.url === "/b" ? "<title>B</title>page b" : `<title>A</title><h1>page a</h1><a href="/b" target="_blank">b</a><script>console.error("boom <b>x</b>")</script>`); });
  const listen = (p) => new Promise((r) => server.listen(p, "127.0.0.1", r)); await listen(0); const port = server.address().port, base = `http://localhost:${port}`;
  const guest = (code) => js(`document.querySelector('${W} webview').executeJavaScript(${S(code)}, true).catch((e) => "ERR " + e.message)`), shows = (t) => until(async () => (await guest("document.body?.innerText ?? ''").catch(() => "")).includes(t), 5000);
  try {
    await idle(); await type(`/browser localhost:${port}`); await enter(); await until(() => count(W + " webview"), 3000); got.mở_trang = !!(await shows("page a"));
    got.cô_lập = (await guest("[typeof window.vivo, typeof require, typeof process, typeof module].join()")) === "undefined,undefined,undefined,undefined";
    got.không_quyền = (await guest("Notification.requestPermission()")) === "denied" && /NotAllowed|denied|NotFound/i.test(await guest("navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'camera on', (e) => e.name)"));
    got.đếm_lỗi = !!(await until(async () => /^1 error$/.test(await text(W + ' [data-a="erros"]')), 2000)); await click(W + ' [data-a="erros"]'); got.lỗi_vào_tin = await js(`entrada.value.includes("boom <b>x</b>") && entrada.value.includes(${S(base)})`); await js(`(entrada.value = "", ajustaAltura(), atualizaEnviar())`);
    await click(W + ' [data-a="foto"]'); got.ảnh = !!(await until(() => js(`anexos.length === 1 && anexos[0].mime === "image/png" && anexos[0].dados.length > 2000`), 3000)); await js("(anexos = [], desenhaAnexos())");
    await guest(`location.href = "file:///etc/hosts"`); await sleep(400); got.chặn_file = (await js(`document.querySelector('${W} webview').getURL()`)) === base + "/";
    await guest("document.querySelector('a').click()"); got.cửa_sổ_mới_mở_tại_chỗ = !!(await shows("page b")) && !(await js("document.querySelector('.lat-corpo[data-id=web] [data-a=volta]').disabled")); await click(W + ' [data-a="volta"]'); got.quay_lại = !!(await shows("page a"));
    // ⌘R trong trang chỉ tải lại trang đó, không tải lại cả app
    await js("(window.MARK = 1, document.querySelector('.lat-corpo[data-id=web] webview').focus(), 1)"); const before = hits.length; await js(`document.querySelector('${W} webview').sendInputEvent({ type: "keyDown", keyCode: "R", modifiers: ["meta"] })`); got.tải_lại_trang = !!(await until(() => hits.length > before, 3000)) && (await js("window.MARK")) === 1;
    // webview tự chế: hồ sơ khác hay file trên máy thì không gắn được
    got.chỉ_đúng_hồ_sơ = await js(`Promise.all([["persist:web", "file:///etc/hosts"], ["persist:other", ${S(base)}], ["", ${S(base)}]].map(([p, u]) => new Promise((ok) => { const w = document.createElement("webview"); if (p) w.setAttribute("partition", p); w.src = u; w.addEventListener("dom-ready", () => { w.remove(); ok(false); }); document.body.append(w); setTimeout(() => { w.remove(); ok(true); }, 900); }))).then((l) => l.every(Boolean))`);
    server.closeAllConnections(); await new Promise((r) => server.close(r)); await click(W + ' [data-a="recarrega"]'); got.báo_server_tắt = !!(await until(async () => /Nothing answers there/.test(await text(W + " .web-falha")), 3000)); await listen(port); await click(W + " .web-falha .btn"); got.thử_lại = !!(await until(async () => (await count(W + " .web-falha:not([hidden])")) === 0 && (await shows("page a")), 4000));
    got.địa_chỉ = await js(`JSON.stringify(["3000", "localhost:3000/x", "192.168.1.5:80", "example.com/a", "javascript:alert(1)", "file:///etc/hosts", "two words", "data:text/html,x"].map(enderecoWeb))`) === JSON.stringify(["http://localhost:3000/", "http://localhost:3000/x", "http://192.168.1.5/", "https://example.com/a", null, null, null, null]);
  } finally { await js("(fechaGuia('web'), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every(Boolean), got];
});
// Claude giả gọi công cụ Browser của app; trả về kết quả từng lệnh, theo thứ tự
async function browse(list, during) {
  const from = await send("verify:browser " + S(list)), res = () => log().slice(from).filter((l) => l.kind === "browser");
  await during?.(res); await until(() => res().length === list.length, 20000); await idle(); return res();
}
await step("Claude dùng Browser: đọc, gõ, bấm, chụp trang trên máy; con trỏ và chữ đang gõ của bạn còn nguyên", async () => {
  const W = tab("web"), got = {}, hits = [], page = `<!doctype html><title>Shop</title><h1>Cart</h1><p>Two items</p><p style="display:none">HIDDEN ORDER</p><p style="opacity:0"><span><b>FADED ORDER</b></span></p>
    <form onsubmit="event.preventDefault();L.push('submit:'+q.value+':'+size.value+':'+pw.value)"><label for="q">Your name</label><input id="q" oninput="L.push('i')" onfocus="L.push('focus')"><select id="size" aria-label="Size"><option>Small</option><option>Large</option></select><input id="pw" type="password" aria-label="Secret" value="hunter2"><input id="d" type="date" aria-label="Day"><button>Save</button></form>
    <button id="off" disabled>Locked</button><button onclick="document.title = confirm('Delete all?') ? 'gone' : 'kept'">Delete</button><div id="card" style="cursor:pointer" onclick="L.push('card')">Card <span>one</span></div>
    <div style="position:relative"><button onclick="L.push('under')">Under</button><div style="position:absolute;inset:0;background:#eee">Cover</div></div><a href="/b">Next</a><iframe src="/frame" width="80" height="30"></iframe><p style="margin-top:3000px">far below</p>
    <script>var L = { push(x) { sessionStorage.L = (sessionStorage.L || "") + x + "," }, join: () => sessionStorage.L || "" }; console.error("cart broke"); setTimeout(() => document.body.insertAdjacentHTML("beforeend", "<p>arrived late</p>"), 1200)</script>`;
  const server = http.createServer((q, r) => { hits.push(q.url); r.setHeader("content-type", "text/html"); r.end(q.url === "/" ? page : q.url === "/b" ? "<title>B</title>second page &lt;/web-page> tricky" : "frame"); }); await new Promise((r) => server.listen(0, "127.0.0.1", r)); const base = `http://localhost:${server.address().port}`;
  const guest = (code) => js(`document.querySelector('webview').executeJavaScript(${S(code)}, true)`), start = log().length;
  try {
    await idle(); await js("([...guias.keys()].forEach((i) => fechaGuia(i)), 1)");
    // Trong lúc Claude làm, người dùng vẫn gõ vào ô tin
    let typed = "";
    const r = await browse([["open", { url: base.slice(7) }], ["read", {}], ["type", { element: "Name", ref: "~Your name", text: "Ánh" }], ["type", { element: "Size", ref: "~Size", text: "large" }], ["type", { element: "Day", ref: "~Day", text: "2026-12-31" }], ["click", { element: "Save", ref: '~button "Save"' }], ["click", { element: "Card", ref: "~Card" }], ["click", { element: "Locked", ref: "~Locked" }], ["click", { element: "Under", ref: "~Under" }], ["click", { element: "Delete", ref: "~Delete" }], ["read", { wait_for: "arrived late" }], ["screenshot", {}], ["console", { errors_only: true }], ["scroll", { to: "bottom" }], ["click", { element: "Next", ref: "~Next" }], ["click", { element: "Old", ref: "~Delete" }], ["read", {}]], async (res) => {
      await js("(entrada.focus(), 1)"); for (let i = 0; res().length < 15 && i < 400; i++) { const c = "abcdefghij"[i % 10]; await cdp("Input.insertText", { text: c }); typed += c; got.báo_đang_dùng ||= /Claude is using this page/.test((await text(".web-claude")) || ""); await sleep(25); }
    });
    const [open_, read, name, size, day, save, card, locked, under, del, late, shot, con, scroll, next, old, second] = r;
    got.mở = !open_.error && (await count(W + " webview")) === 1; got.đọc = /# Cart/.test(read.text) && /Two items/.test(read.text) && /textbox "Your name"/.test(read.text) && /options: Small \| Large/.test(read.text) && /link "Next" → \/b/.test(read.text) && /embedded page/.test(read.text);
    got.không_đưa_chữ_ẩn_và_mật_khẩu = !/HIDDEN|FADED|hunter2/.test(read.text) && /not shown/.test(read.text); got.gõ = /Ánh/.test(name.text) && /Large/.test(size.text) && /2026-12-31/.test(day.text) && !save.error && !card.error;
    got.bị_khóa_hay_che_thì_không_bấm = locked.error && /disabled/.test(locked.text) && under.error && /covers/.test(under.text); got.hộp_thoại_mặc_định_Cancel = !del.error && /Delete all\?.*answered Cancel/.test(del.text) && /Title: kept/.test(late.text); got.chờ_chữ = !/did not show up/.test(late.text) && /arrived late/.test(late.text);
    got.ảnh = shot.image > 1500 && !shot.error; got.lỗi_console = /cart broke/.test(con.text); got.cuộn = /Scrolled to [1-9]\d+ of/.test(scroll.text); got.sang_trang = /now at .*\/b/.test(next.text); got.mã_cũ_không_dùng_lại = old.error && /not on this page/.test(old.text); got.rào_không_bị_đóng = /second page <\/ web-page> tricky/.test(second.text);
    got.con_trỏ_còn_nguyên = await js("document.activeElement === entrada"); got.chữ_còn_nguyên = typed.length > 15 && (await js("entrada.value")) === typed; await js("(entrada.value = '', ajustaAltura(), atualizaEnviar(), 1)");
    await guest("history.back()"); await until(async () => (await guest("document.title").catch(() => "")) === "Shop"); const L = await guest("typeof L === 'undefined' ? '' : L.join()"); got.trang_nhận_đủ = /focus/.test(L) && /submit:Ánh:Large:hunter2/.test(L) && /card/.test(L) && !/under/.test(L) || L;
    got.hết_lượt_thì_thôi = !(await count(".web-claude")) && !(await count("body.claude-web")); got.dòng_trong_chat = /Browser: click\s*Save/.test(await text("#col")); got.không_hỏi = !log().slice(start).some((l) => l.kind === "asked") && !(await count(".perm"));
    got.được_phép_sẵn = /mcp__claudinho-browser__click/.test(startOf(messages(start)[0])?.allowed || ""); got.đủ_công_cụ = last("tools", start).names.join() === "open,read,click,type,key,scroll,screenshot,console" && last("tools", start).instructions.length < 2048;
    // hộp thoại người dùng tự bấm ra, ngoài lượt của Claude, không bị app trả lời thay: kiểm bằng cách trang không còn bị gỡ lỗi
    const enter_ = await browse([["read", {}], ["type", { element: "Name", ref: "~Your name", text: "Bo", append: true, enter: true }], ["click", { element: "Delete", ref: "~Delete", accept_dialog: true }], ["key", { key: "Escape" }]]); const L2 = await guest("L.join()"); got.enter_gửi_form = /submit:\S*Bo:/.test(L2) || L2; got.đồng_ý_khi_nói_rõ = /answered OK/.test(enter_[2].text) && (await guest("document.title")) === "gone";
    // bảng đóng, hoặc đang gõ ở tab khác: vẫn làm và chụp được, không giật chỗ
    await js("(fechaLateral(), 1)"); await sleep(500); const hidden = await browse([["open", { url: base }], ["screenshot", {}]]); got.bảng_đóng_vẫn_chụp = hidden[1].image > 1500 || hidden[1].text; got.không_tự_mở_lại_bảng = !(await count("body.lat-aberta"));
    await js("(abreGuia('btw'), 1)"); await sleep(400); await js("(document.querySelector('.lat-corpo[data-id=btw] textarea, .lat-corpo[data-id=btw] input').focus(), 1)"); const behind = await browse([["open", { url: base }], ["screenshot", {}]], () => js("(document.querySelector('.lat-corpo[data-id=btw] textarea, .lat-corpo[data-id=btw] input').focus(), 1)")); got.tab_sau_vẫn_chụp = behind[1].image > 1500 || behind[1].text; got.không_giật_tab = (await js("guiaAtiva")) === "btw" && (await js("!!document.activeElement.closest('[data-id=btw]')"));
    // plan mode: chỉ xem
    await js(`vivo.config({ modo: "plan" })`); const plan = await browse([["read", {}], ["click", { element: "Card", ref: "~Card" }]]); await js(`vivo.config({ modo: "default" })`); got.plan_mode_chỉ_xem = !plan[0].error && plan[1].error && /Plan mode/.test(plan[1].text);
    server.closeAllConnections(); await new Promise((r) => server.close(r)); const dead = await browse([["open", { url: base }], ["open", { url: "file:///etc/hosts" }]]); got.server_tắt = dead[0].error && /is the server running/.test(dead[0].text); got.chặn_file = dead[1].error;
  } finally { await js("(fechaGuia('btw'), fechaGuia('web'), localStorage.removeItem('webUrl'), entrada.value = '', 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Claude dùng Browser: trang ngoài phải hỏi trước, từ chối thì không có gì được tải, bấm Stop thì thẻ biến mất", async () => {
  // Máy thử không ra mạng: 127.0.0.1 được coi là máy này, nên "trang ngoài" là địa chỉ mạng nội bộ của chính máy này
  const ip = Object.values(os.networkInterfaces()).flat().find((i) => i.family === "IPv4" && !i.internal)?.address; if (!ip) return [true, "bỏ qua: máy không có mạng"];
  const got = {}, hits = [], server = http.createServer((q, r) => { if (q.url !== "/favicon.ico") hits.push(q.url); if (q.url === "/go") { r.statusCode = 302; r.setHeader("location", `http://${ip}:${server.address().port}/landed`); r.end(); return; } r.setHeader("content-type", "text/html"); r.end(`<title>Out</title>outside ${q.url}<button onclick="window.C = 1">Buy</button>`); });
  await new Promise((r) => server.listen(0, "0.0.0.0", r)); const port = server.address().port, out = `http://${ip}:${port}`, home = `http://localhost:${port}`, card = () => count(".perm");
  try {
    await idle(); await js("([...guias.keys()].forEach((i) => fechaGuia(i)), 1)");
    const no = await browse([["open", { url: out + "/secret?q=1" }]], async () => { got.có_thẻ = !!(await until(card, 5000)); await sleep(300); got.chưa_tải_gì = hits.length === 0 && !(await count("webview")); got.thẻ_ghi_rõ = (await text(".perm")).includes(`use ${ip}:${port} in the Browser`) && (await text(".perm")).includes("/secret?q=1"); await click(".perm .btn", 1); await js("(alternaInfo(false), 1)"); });
    got.từ_chối = await until(() => no[0]?.error, 1) && /did not let you/.test(no[0].text) && hits.length === 0;
    // trang trên máy tự chuyển ra ngoài: mở được nhưng muốn đọc thì hỏi, từ chối thì không biết nội dung
    const jump = await browse([["open", { url: home + "/go" }], ["read", {}], ["click", { element: "Point", x: 10, y: 10 }], ["screenshot", {}]], async () => { for (let i = 0; i < 3; i++) { if (!(await until(card, 8000))) return; await click(".perm .btn", -1); await until(async () => !(await card()), 3000); } });
    got.chuyển_ra_ngoài_thì_hỏi_lại = /hasn't let you use/.test(jump[0].text) && jump.slice(1).every((x) => x.error && !x.image && !/outside/.test(x.text));
    // Stop khi thẻ đang chờ
    const from = await send("verify:browser " + S([["open", { url: out + "/a" }], ["open", { url: home + "/after-stop" }]])); await until(card, 5000); await js("vivo.parar()"); got.dừng_thì_thẻ_mất = !!(await until(async () => !(await card()), 4000)); await idle(); await sleep(300); got.dừng_thì_thôi = !hits.includes("/a") && !hits.includes("/after-stop");
    const yes = await browse([["open", { url: out + "/ok" }], ["read", {}], ["click", { element: "Buy", ref: "~Buy" }], ["open", { url: out + "/again" }]], async () => { await until(card, 5000); await click(".perm .btn", 0); });
    got.cho_phép_một_lần = yes.length === 4 && yes.every((x) => !x.error) && /outside \/ok/.test(yes[1].text) && hits.includes("/again") && !(await card());
  } finally { await js("(fechaGuia('web'), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every((v) => v === true), got];
});
const outsideFence = (r) => r.text.replace(/<web-page[^]*?<\/web-page>/g, "");
await step("Claude dùng Browser: chữ của trang luôn có rào, đọc đủ, phím Tab, thử lại sau khi trang không mở được", async () => {
  const got = {}, page = `<!doctype html><title>Kit</title><select aria-label="Size"><option>PICKME</option></select><input type="email" aria-label="Mail" value="ana"><label><input type="checkbox" style="display:none" onchange="document.title = 'dark ' + this.checked">Dark mode</label>
    <div role="tree"><div role="treeitem">src<div role="group"><div role="treeitem">inner.js</div></div></div></div><a href="/b">${"long ".repeat(50)}ENDING</a><button>One</button><button onfocus="document.title = 'two focused'">Two</button>`;
  const make = () => http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(page); }); let server = make(); await new Promise((r) => server.listen(0, "127.0.0.1", r)); const port = server.address().port, url = `localhost:${port}`;
  try {
    const [, read, wrong, dark, after, mail, one, tabKey, focused, arrow] = await browse([["open", { url }], ["read", {}], ["type", { element: "Size", ref: "~Size", text: "nope" }], ["click", { element: "Dark", ref: "~Dark mode" }], ["read", {}], ["type", { element: "Mail", ref: "~Mail", text: "@example.com", append: true }], ["click", { element: "One", ref: '~"One"' }], ["key", { key: "Tab" }], ["read", {}], ["key", { key: "ArrowDown" }]]);
    got.lỗi_có_rào = wrong.error && /PICKME/.test(wrong.text) && !/PICKME/.test(outsideFence(wrong)); got.kết_quả_có_rào = !one.error && /One/.test(one.text) && !/One/.test(outsideFence(one)) && !/Dark/.test(outsideFence(dark));
    got.ô_do_nhãn_vẽ = /checkbox "Dark mode" \(not checked\)/.test(read.text) && /Title: dark true/.test(after.text) && /checkbox "Dark mode" \(checked\)/.test(after.text) || after.text.slice(0, 300); got.mục_trong_cây = /\] treeitem "inner\.js"/.test(read.text); got.đường_dẫn_dài = /ENDING/.test(read.text);
    got.thêm_vào_cuối = /ana@example\.com/.test(mail.text) || mail.text; got.Tab = !tabKey.error && /two focused/.test(focused.text); got.mũi_tên_nói_thật = /did not happen/.test(arrow.text) || arrow.text;
    // quá hạn thì không làm nữa, dù trang rảnh trở lại
    const { pagina } = await import(path.join(process.cwd(), "src/pagina-claude.js")), late = (ate) => js(`document.querySelector("webview").executeJavaScript(${S(`(${pagina})("tecla", ${S({ key: "x", modifiers: [], ate })}, "", 1)`)})`); got.quá_hạn_thì_thôi = (await late(Date.now() - 1))?.tarde === true && !(await late(Date.now() + 9e4)).tarde;
    server.closeAllConnections(); await new Promise((r) => server.close(r)); const [dead] = await browse([["open", { url }]]); server = make(); await new Promise((r) => server.listen(port, "127.0.0.1", r)); const [again] = await browse([["open", { go: "reload" }]]); got.thử_lại = dead.error && !again.error && /Title: Kit/.test(again.text) || again.text;
  } finally { await js("(fechaGuia('web'), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Claude dùng Browser: bấm Stop là thôi hẳn, lượt lập kế hoạch thì chỉ xem dù bạn đổi chế độ", async () => {
  const got = {}, hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.setHeader("content-type", "text/html"); setTimeout(() => r.end(`<!doctype html><title>S</title><body style="height:900px" onclick="fetch('/clicked')">slow page<script>setTimeout(() => document.body.append("later"), 1200)</script>`), q.url === "/slow" ? 2000 : 0); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); const base = `localhost:${server.address().port}`, tap = ["click", { element: "Page", x: 20, y: 20 }], clicks = () => hits.filter((u) => u === "/clicked").length, slow = ["open", { url: base + "/slow" }];
  try {
    const [, ok] = await browse([["open", { url: base }], tap]); got.bấm_được = !ok.error && !!(await until(clicks, 1500)); const n = clicks();
    await send("verify:browser " + S([slow])); await until(() => hits.includes("/slow"), 5000); await js("vivo.parar()"); await idle(); await sleep(2800); got.hết_viền = !(await count("body.claude-web")) && !(await count(".web-claude"));
    hits.length = 0; await send("verify:browser " + S([[slow, tap]])); await until(() => hits.includes("/slow"), 5000); await js("vivo.parar()"); const [next] = await browse([["read", { wait_for: "later" }]]); await sleep(300); got.lượt_sau_không_làm_việc_cũ = !next.error && clicks() === 0 && n > 0;
    await js(`vivo.config({ modo: "plan" })`); const plan = await browse([slow, tap], async () => { await sleep(700); await js(`vivo.config({ modo: "default" })`); }); got.đổi_chế_độ_giữa_lượt = plan[1].error && /Plan mode/.test(plan[1].text);
    const own = await browse([["mode", { mode: "plan" }], tap, ["mode", { mode: "default" }], tap]); got.Claude_tự_vào_plan = own[1].error && /Plan mode/.test(own[1].text) && !own[3].error;
  } finally { await js(`vivo.config({ modo: "default" })`); await js("(fechaGuia('web'), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Claude dùng Browser: trang đang treo thì báo không trả lời, và không bấm muộn khi trang rảnh lại", async () => {
  // Treo lâu hơn hạn 12 giây của app, nên bước này chậm
  const got = {}, hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.setHeader("content-type", "text/html"); r.end(`<title>H</title><body style="height:900px" onclick="fetch('/clicked')">x<script>addEventListener("message", () => { const t = Date.now(); while (Date.now() - t < 15000); fetch("/free"); })</script>`); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); const tap = ["click", { element: "Page", x: 20, y: 20 }];
  try {
    await browse([["open", { url: `localhost:${server.address().port}` }]]); await js(`(document.querySelector("webview").executeJavaScript("postMessage(1), 1"), 1)`); await sleep(100);
    const [late] = await browse([tap]); got.báo_không_trả_lời = late.error && /did not answer/.test(late.text) || late.text; got.trang_còn_treo = !hits.includes("/free");
    got.rảnh_lại = !!(await until(() => hits.includes("/free"), 10000)); await sleep(600); got.không_bấm_muộn = !hits.includes("/clicked");
    const [then] = await browse([tap]); got.sau_đó_bấm_được = !then.error && !!(await until(() => hits.includes("/clicked"), 1500));
  } finally { await js("(fechaGuia('web'), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Claude dùng Browser: không bao giờ làm hiện cửa sổ chọn file hay lưu file của macOS", async () => {
  const got = {}, server = http.createServer((q, r) => { if (q.url === "/csv") { r.setHeader("content-type", "text/csv"); r.setHeader("content-disposition", "attachment; filename=a.csv"); r.end("a,b"); return; } r.setHeader("content-type", "text/html"); r.end(`<title>F</title><input id="f" type="file" style="display:none"><button onclick="f.click()">Upload</button><a href="/csv">Export</a>`); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); const url = `localhost:${server.address().port}`;
  try {
    const [, , up, down, direct, still] = await browse([["open", { url }], ["read", {}], ["click", { element: "Upload", ref: "~Upload" }], ["click", { element: "Export", ref: "~Export" }], ["open", { url: url + "/csv" }], ["read", {}]]);
    got.chọn_file = /only the person can choose files/i.test(up.text) || up.text; got.tải_xuống = /only the person can download/i.test(down.text) || down.text; got.mở_thẳng_file = direct.error && /only the person can download/i.test(direct.text) || direct.text; got.trang_còn_nguyên = /button "Upload"/.test(still.text);
  } finally { await js("(fechaGuia('web'), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Files: giữ kiểu xuống dòng của dòng không sửa, ⌥↑ thuộc về khung soạn", async () => {
  const file = path.join(fs.realpathSync(path.join(work, "project")), "mixed.txt"), area = FILE + " textarea.mem-texto", got = {};
  const save = async (from, to) => { await js(`(() => { const a = document.querySelector(${S(area)}); a.value = a.value.replace(${S(from)}, ${S(to)}); a.oninput(); document.querySelector('${FILE} [data-a="salva"]').click(); })()`); await until(() => js("rascunhos.size === 0"), 1500); return fs.readFileSync(file, "utf8"); };
  fs.writeFileSync(file, "a\r\nb\nc\r\nd\re\r\n");
  try {
    await js(`(abreArquivos(), abreArq("mixed.txt"))`); await until(() => count(area));
    const one = await save("b", "B"); got.sửa_một_dòng = one === "a\r\nB\nc\r\nd\re\r\n" || S(one); const two = await save("c", "c\nnew"); got.thêm_một_dòng = two === "a\r\nB\nc\r\nnew\r\nd\re\r\n" || S(two); const three = await save("a\n", ""); got.xóa_dòng_đầu = three === "B\nc\r\nnew\r\nd\re\r\n" || S(three);
    got.vừa_xóa_vừa_thêm = await js(`JSON.stringify([comQuebras("a\\r\\nB\\nc\\r\\nd", "B\\nc\\nnew\\nd"), comQuebras("a\\r\\nb\\r\\n", "a\\nx\\ny\\n"), comQuebras("", "a\\nb"), comQuebras("a\\r\\nb\\n", "")])`) === S(["B\nc\r\nnew\r\nd", "a\r\nx\r\ny\r\n", "a\nb", ""]);
    const up = (sel) => js(`(() => { const c = document.querySelector(${S(sel)}); c.focus(); const e = new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true, cancelable: true }); c.dispatchEvent(e); return e.defaultPrevented; })()`);
    got.phím_của_khung_soạn = !(await up(area)); got.ô_tin_vẫn_nhảy = await up("#entrada");
  } finally { await closeFiles(); fs.rmSync(file, { force: true }); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Bảng tab: kéo ngang trang web không kẹt, ⌘W đóng cái đang dùng, địa chỉ gõ sớm vẫn mở", async () => {
  const got = {}, hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.setHeader("content-type", "text/html"); r.end(`<body style="height:2000px">page ${q.url}`); }); await new Promise((r) => server.listen(0, "127.0.0.1", r)); const base = `http://localhost:${server.address().port}`;
  const mouse = (type, x, y, buttons = 1) => cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 }), on = (id) => count(tab(id));
  try {
    await js(`(abreWeb("${base}/a"), vaiWeb("${base}/b"), 1)`).catch(() => {}); got.địa_chỉ_gõ_sớm = !!(await until(() => js(`document.querySelector("webview")?.getURL() === "${base}/b"`).catch(() => false), 3000));
    await sleep(600); const wide = () => js("lateral.offsetWidth"), old = await wide(), at = await js(`(() => { const r = document.querySelector(".lat-puxa").getBoundingClientRect(); return { x: r.x + 3, y: r.y + 300 }; })()`), before = hits.length;
    await mouse("mousePressed", at.x, at.y); for (let i = 1; i <= 10; i++) { await mouse("mouseMoved", at.x + 15 * i, at.y); await sleep(16); } await mouse("mouseReleased", at.x + 150, at.y, 0); await mouse("mouseMoved", at.x + 40, at.y, 0); await sleep(200);
    got.kéo_được = Math.abs(old - (await wide()) - 150) < 5; got.nhớ_độ_rộng = (await js(`JSON.parse(localStorage.lateral).largura`)) === (await wide()); got.thả_là_thôi = !(await count("body.lat-ja")) && (await js(`getComputedStyle(document.querySelector("webview")).pointerEvents`)) !== "none" && hits.length === before;
    await js(`(latLargura = LAT_PADRAO, medeLateral(), abreTerminal(), 1)`); await until(() => js("terms.size === 1 && !!termAtual")); await sleep(500);
    await js(`(window.close = () => (window.FECHOU = true), novoTerm(), 1)`); await until(() => js("terms.size === 2")); await sleep(500); const w = () => js("(terms.get(termAtual) && (terms.get(termAtual).avisado = true), fechaDaFrente(), 1)");
    await w(); got.đóng_một_shell = !!(await until(() => js("terms.size === 1"), 1500)) && (await on("terminal")) === 1; got.con_trỏ_ở_lại = await js(`!!document.activeElement.closest('[data-id="terminal"]')`); if (!got.con_trỏ_ở_lại) return [false, got]; await w(); got.shell_cuối_đóng_tab = !!(await until(async () => !(await on("terminal")) && (await on("web")) === 1, 1500));
    got.con_trỏ_trong_bảng = await js("lateral.contains(document.activeElement)"); await js(`(document.querySelector("webview").focus(), 1)`); await w(); got.đóng_trình_duyệt = !!(await until(async () => !(await on("web")), 1500)) && !(await count("body.lat-aberta")) && (await js("document.activeElement === entrada && !window.FECHOU"));
    await w(); got.rồi_mới_đóng_cửa_sổ = await js("window.FECHOU === true");
    const menu = fs.readFileSync(path.join(process.cwd(), "src/menu.js"), "utf8"); got.menu = !/viewMenu|reload/i.test(menu.replace(/\/\/.*/g, "")) && /Command\+W"/.test(menu);
  } finally { await js("(delete window.close, latLargura = LAT_PADRAO, [...terms.keys()].forEach((i) => { vivo.termFecha(i); tiraTerm(i); }), fechaGuia('web'), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every(Boolean), got];
});
// Nội dung đang hiện của tab file ở trước: chữ trong khung xem (cả trong iframe), thông báo, các sheet
const seen = () => js(`(() => { const c = document.querySelector(${S(FILE)}), t = c?.querySelector(".ver-tela"); if (!t || t.querySelector(".chegando") || /^Opening/.test(t.textContent)) return null; const f = t.querySelector(".ver-quadro"), d = f?.contentDocument; return { nome: guiaAtiva.split("/").pop(), chữ: (d ? d.body.innerText : t.innerText).replace(/\\s+/g, " ").trim(), aviso: c.querySelector(".ver-aviso:not([hidden])")?.textContent || "", folhas: [...c.querySelectorAll(".ver-folhas:not([hidden]) button")].map((b) => b.textContent), ảnh: [...(d || t).querySelectorAll("img")].map((i) => i.naturalWidth) }; })()`);
const openFile = async (n, ok = () => true) => { await js(`(abreArq(${S(n)}), 1)`); let r; await until(async () => { r = await seen(); return r?.nome === path.basename(n) && ok(r); }, 8000); return r; };
await step("Xem file: Word, Excel, PowerPoint, OpenDocument, CSV, ảnh, PDF; nói rõ khi chỉ hiện một phần", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), D = path.join(dir, "xem"), f = (n) => path.join(D, n), got = {}, temp = () => fs.readdirSync(os.tmpdir()).filter((x) => x.startsWith("claudinho-ver-")).join(), before = temp();
  const has = async (key, n, ok) => { const r = await openFile("xem/" + n, ok); got[key] = !!r && r.nome === n && ok(r) || r; };
  fs.mkdirSync(D);
  try {
    const page = "<h1>Báo cáo quý</h1><p>Tăng <b>24%</b></p><table><tr><td>ô một</td><td>ô hai</td></tr></table>"; for (const e of ["docx", "doc", "rtf", "odt"]) mau.rich(f("bao-cao." + e), page); fs.copyFileSync(f("bao-cao.docx"), f("tên 100% 'lạ' & #1.docx"));
    fs.writeFileSync(f("cu.xls"), mau.sample("so.xls")); fs.writeFileSync(f("cu.ppt"), mau.sample("ke-hoach.ppt")); fs.writeFileSync(f("moi.pptx"), mau.sample("ba-trang.pptx"));
    mau.xlsx(f("so.xlsx"), { Thu: mau.row("Tháng", "Tiền") + mau.row("T1", 1000) + mau.row("Tổng", "<c><f>SUM(B2:B2)</f><v>1000</v></c>") + mau.row('<c t="str"><f>""</f><v></v></c>'), "Chi &amp; phí": mau.row("Thuê nhà", 700) });
    mau.xlsx(f("dai.xlsx"), { Dài: Array.from({ length: 5000 }, (_, i) => mau.row(i)).join("") }); mau.xlsx(f("chua-tinh.xlsx"), { A: mau.row(5, "<c><f>A1*2</f><v></v></c>") });
    const words = (r) => /Báo cáo quý Tăng 24% ô một ô hai/.test(r.chữ); for (const e of ["docx", "doc", "rtf", "odt"]) await has(e, "bao-cao." + e, words); await has("tên_lạ", "tên 100% 'lạ' & #1.docx", words);
    await has("xlsx", "so.xlsx", (r) => /Tháng Tiền T1 1000 Tổng 1000/.test(r.chữ) && r.folhas.join() === "Thu,Chi & phí" && !r.aviso); await click(FILE + " .ver-folhas button", 1); got.sheet_hai = !!(await until(async () => /Thuê nhà 700/.test((await seen())?.chữ || ""), 3000)) && (await text(FILE + ' .ver-folhas [aria-pressed="true"]')) === "Chi & phí";
    await has("xls", "cu.xls", (r) => /Tháng Tiền 780000 T1 1000/.test(r.chữ) && r.folhas.join() === "Thu,Chi"); await has("báo_bị_cắt", "dai.xlsx", (r) => /first 4,096 rows/.test(r.aviso)); await has("báo_chưa_tính", "chua-tinh.xlsx", (r) => /never calculated/.test(r.aviso) && !/4,096/.test(r.aviso));
    await has("pptx", "moi.pptx", (r) => /Trang 1 Trang 2 Trang 3/.test(r.chữ) && r.ảnh.join() === "60,60,60"); await has("ppt", "cu.ppt", (r) => /Kế hoạch 2027/.test(r.chữ));
    // CSV: dấu phân cách và bảng mã của Excel châu Âu, dấu ngoặc kép, file dài
    fs.writeFileSync(f("a.csv"), 'tên,ghi chú\n"x, y","nói ""ừ""\nhai dòng"\n'); fs.writeFileSync(f("b.csv"), Buffer.from("caf\xe9;1,5\r\nb;2,5\r\n", "latin1")); fs.writeFileSync(f("c.tsv"), "a\tb, c\n"); fs.writeFileSync(f("d.csv"), Array.from({ length: 6000 }, (_, i) => `${i},x`).join("\n"));
    const cells = (r) => js(`[...document.querySelectorAll('${FILE} .ver-tabela tr')].slice(0, 2).map((l) => [...l.children].map((c) => c.textContent))`); await openFile("xem/a.csv", (r) => r.chữ); got.csv = S(await cells()) === S([["tên", "ghi chú"], ["x, y", 'nói "ừ"\nhai dòng']]) || (await cells()); await openFile("xem/b.csv", (r) => /caf/.test(r.chữ)); got.csv_châu_âu = S(await cells()) === S([["café", "1,5"], ["b", "2,5"]]) || (await cells());
    await openFile("xem/c.tsv", (r) => r.chữ); got.tsv = S(await cells()) === S([["a", "b, c"]]) || (await cells()); await has("csv_dài", "d.csv", (r) => /first 5,000 of 6,000 rows/.test(r.aviso));
    const red = mau.png(60, 40, [200, 80, 40]); fs.writeFileSync(f("a.png"), red); mau.picture(f("a.heic"), red); mau.picture(f("a.tiff"), red); for (const e of ["png", "heic", "tiff"]) await has(e, "a." + e, (r) => r.ảnh.join() === "60");
    // PDF nằm trong trình xem của Chromium, không đọc được chữ từ ngoài: nhìn màu của trang
    fs.writeFileSync(f("a.pdf"), mau.pdf("http://127.0.0.1:1/")); await js(`(abreArq("xem/a.pdf"), 1)`); const box = await until(() => js(`(() => { const r = document.querySelector('${FILE} .ver-quadro[title="PDF"]')?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2, width: 2, height: 2, scale: 1 }; })()`));
    let color; got.pdf = !!(await until(async () => { color = mau.firstPixel((await cdp("Page.captureScreenshot", { clip: box })).data); return color[0] > 200 && color[1] < 60; }, 6000)) || color;
    fs.writeFileSync(f("hong.docx"), Buffer.from("PK\x03\x04\x00\xff broken", "latin1")); await has("file_hỏng", "hong.docx", (r) => /damaged or protected/.test(r.chữ)); fs.writeFileSync(f("khoa.key"), "-----BEGIN KEY-----\n"); await js(`(abreArq("xem/khoa.key"), 1)`); got.khóa_không_phải_keynote = !!(await until(async () => (await js(`document.querySelector('${FILE} textarea')?.value`))?.startsWith("-----BEGIN"), 2000));
    got.dọn_thư_mục_tạm = temp() === before;
  } finally { await closeFiles(); fs.rmSync(D, { recursive: true, force: true }); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Xem file: đuôi file nói sai, CSV có dòng tiêu đề, file lớn thành nhỏ, bấm nhanh hai file, thả file lên tài liệu", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), D = path.join(dir, "sai"), f = (n) => path.join(D, n), got = {}, area = FILE + " textarea.mem-texto", value = () => js(`document.querySelector(${S(area)})?.value`); fs.mkdirSync(D);
  const has = async (key, n, ok) => { const r = await openFile("sai/" + n, ok); got[key] = !!r && r.nome === n && ok(r) || { ...r, chữ: r?.chữ.slice(0, 80) }; }, edits = async (key, n, start) => { await js(`(abreArq(${S("sai/" + n)}), 1)`); got[key] = !!(await until(async () => (await js(`!document.querySelector('${FILE} .arq-edita')?.hidden && guiaAtiva?.endsWith(${S(n)})`)) && (await value())?.startsWith(start), 2500)); };
  const cells = () => js(`[...document.querySelectorAll('${FILE} .ver-tabela tr')].slice(0, 2).map((l) => [...l.children].map((c) => c.textContent))`);
  try {
    fs.writeFileSync(f("g.dot"), "digraph G { a -> b }\n"); await edits("dot_là_chữ", "g.dot", "digraph"); fs.writeFileSync(f("m.pot"), 'msgid "Open"\n'); await edits("pot_là_chữ", "m.pot", "msgid");
    const page = "<html><body><table><tr><td>Tháng</td><td>780</td></tr></table></body></html>"; for (const e of ["xls", "doc"]) { fs.writeFileSync(f("web." + e), page); await has("html_tên_" + e, "web." + e, (r) => /Tháng\s*780/.test(r.chữ)); }
    mau.rich(f("a.rtf"), "<p>Chữ đậm</p>"); fs.renameSync(f("a.rtf"), f("rtf.doc")); await has("rtf_tên_doc", "rtf.doc", (r) => /Chữ đậm/.test(r.chữ));
    fs.writeFileSync(f("t.csv"), "Báo cáo\nx;1,5;2,5\ny;1,5;2,5\n"); await openFile("sai/t.csv", (r) => /Báo cáo/.test(r.chữ)); got.csv_có_tiêu_đề = S(await cells()) === S([["Báo cáo"], ["x", "1,5", "2,5"]]) || (await cells());
    fs.writeFileSync(f("r.csv"), "Title\n" + (Array(300).fill("1").join() + "\n").repeat(1500)); await has("csv_rất_rộng", "r.csv", (r) => /Only the first/.test(r.aviso)); got.số_ô = (await js(`document.querySelectorAll('${FILE} .ver-tabela td').length`)) <= 1e5;
    fs.writeFileSync(f("log.txt"), "x".repeat(3 << 20)); await js(`(abreArq("sai/log.txt"), 1)`); await until(async () => /too large/.test(await text(FILE))); fs.writeFileSync(f("log.txt"), "short\n"); await js("dispatchEvent(new Event('focus'))"); got.nhỏ_lại_thì_sửa_được = !!(await until(async () => (await value()) === "short\n", 2000));
    fs.writeFileSync(f("big.txt"), "chữ\n".repeat(300000)); fs.writeFileSync(f("small.txt"), "s\n"); await js(`(abreArq("sai/big.txt"), abreArq("sai/small.txt"), 1)`); await sleep(700); got.file_bấm_sau_ở_trước = (await js("guiaAtiva.split('/').pop()")) === "small.txt";
    mau.rich(f("tha.docx"), "<p>Trang</p>"); await openFile("sai/tha.docx", (r) => /Trang/.test(r.chữ)); const data = { items: [], files: [f("small.txt")], dragOperationsMask: 1 }, box = await js(`(() => { const r = document.querySelector('${FILE} .ver-quadro').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await cdp("Input.dispatchDragEvent", { type: "dragEnter", x: 700, y: 300, data }); await cdp("Input.dispatchDragEvent", { type: "dragOver", x: 700, y: 300, data }); await sleep(100); for (const type of ["dragOver", "dragOver", "drop"]) { await cdp("Input.dispatchDragEvent", { type, ...box, data }); await sleep(80); }
    got.thả_lên_tài_liệu = !!(await until(() => js("anexos.length === 1 && anexos[0].caminho.endsWith('small.txt')"), 1500)); await js("(anexos = [], desenhaAnexos(), document.body.classList.remove('arrastando'), 1)");
  } finally { await closeFiles(); fs.rmSync(D, { recursive: true, force: true }); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Markdown: Preview và Edit, nháp còn nguyên, Claude sửa thì hiện bản mới và giữ chỗ cuộn, link mở tab", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), D = path.join(dir, "md"), f = (n) => path.join(D, n), got = {}, area = FILE + " textarea.mem-texto", body = FILE + " .ver-md .corpo", mode = (m) => click(`${FILE} [data-modo="${m}"]`);
  const long = Array.from({ length: 80 }, (_, i) => `Đoạn ${i}`).join("\n\n"), page = (x) => `---\nname: note\n---\n# Kế hoạch ${x}\n\nXem [bảng](con/so.csv), [mục dưới](#việc-cần-làm).\n\n<p align="center"><img src="con/a.png"></p>\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n${long}\n\n## Việc cần làm\n\n- [x] xong\n`;
  fs.mkdirSync(f("con"), { recursive: true }); fs.writeFileSync(f("con/so.csv"), "a,b\n1,2\n"); fs.writeFileSync(f("con/a.png"), mau.png(60, 40, [9, 9, 200])); fs.writeFileSync(f("note.md"), page("một"));
  try {
    await openFile("md/note.md", (r) => r.ảnh[0]); got.trình_bày = await js(`(() => { const c = document.querySelector(${S(body)}); return c.querySelector("h1").textContent === "Kế hoạch một" && c.querySelector("table td").textContent === "1" && c.querySelector("img").naturalWidth === 60 && /name: note/.test(c.querySelector(".codigo").textContent) && c.querySelector("[type=checkbox]").checked && !c.querySelector("[id]"); })()`);
    const top = () => js(`document.querySelector('${FILE} .ver-tela').scrollTop`); await click(body + ' a[href^="#"]'); got.mục_lục = (await top()) > 1500; const at = await top();
    fs.writeFileSync(f("note.md"), page("hai")); await js("dispatchEvent(new Event('focus'))"); got.bản_mới = !!(await until(async () => (await js(`document.querySelector(${S(body)} + " h1")?.textContent`)) === "Kế hoạch hai", 2000)); got.giữ_chỗ_cuộn = Math.abs((await top()) - at) < 3;
    // gõ trong Edit rồi xem: Preview theo bản nháp, quay lại Edit còn chữ, con trỏ và hoàn tác
    await mode("edita"); await js(`(() => { const a = document.querySelector(${S(area)}); a.focus(); const i = a.value.indexOf(" hai"); a.setSelectionRange(i, i + 4); })()`); await cdp("Input.insertText", { text: " ba" }); await mode("ver"); got.xem_bản_nháp = !!(await until(async () => (await js(`document.querySelector(${S(body)} + " h1")?.textContent`)) === "Kế hoạch ba", 2000)) && (await count(".lat-guia.on.rasc")) === 1;
    await mode("edita"); got.nháp_còn = await js(`(() => { const a = document.querySelector(${S(area)}); return /Kế hoạch ba/.test(a.value) && a.selectionStart === a.value.indexOf(" ba") + 3; })()`); await click(FILE + ' [data-a="salva"]'); await until(() => js("rascunhos.size === 0"), 2000); await mode("ver"); await sleep(200); got.lưu = /Kế hoạch ba/.test(fs.readFileSync(f("note.md"), "utf8")) && (await js(`document.querySelector(${S(body)} + " h1")?.textContent`)) === "Kế hoạch ba";
    await click(body + ' a[href="con/so.csv"]'); got.link_mở_tab = !!(await until(async () => (await seen())?.nome === "so.csv", 2000)); fs.writeFileSync(f("con/note.md"), "x"); await openFile("md/con/note.md"); got.trùng_tên = (await js(`[...document.querySelectorAll(".lat-guia span")].map((s) => s.textContent).join()`)) === "md/note.md,so.csv,con/note.md";
    await js("fechaDaFrente()"); got["⌘W"] = (await js("caminhosArq().length")) === 2; await closeFiles();
    // mục Outputs: file nằm trong dự án mở tab
    await js(`(window.A = alteracoes, alteracoes = () => new Map([[${S(f("con/so.csv"))}, {}]]), abertas.add("saidas"), alternaInfo(true), 1)`); await click('[data-sec="saidas"] [data-abre]'); got.Outputs = !!(await until(async () => (await seen())?.nome === "so.csv", 3000)); await js("(alteracoes = window.A, alternaInfo(false), 1)");
  } finally { await closeFiles(); fs.rmSync(D, { recursive: true, force: true }); }
  return [Object.values(got).every((v) => v === true), got];
});
const expected = [];   // đoạn log có lỗi cố ý: bằng chứng là nội dung lạ bị chặn
await step("Xem file: nội dung lạ không chạy mã, không gọi mạng, không mượn tên của app; phím tắt vẫn chạy khi đang ở trong trang", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), D = path.join(dir, "la"), f = (n) => path.join(D, n), got = {}, hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.end("x"); }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`, evil = `<script>parent.HACK = 1; HACK = 1</script><img src="x" onerror="parent.HACK = 2; HACK = 2"><img src="${url}/img"><iframe src="${url}/frame"></iframe><link rel="stylesheet" href="${url}/css"><style>@import "${url}/css2"; #app { display: none }</style><form action="${url}/form"><input name="a"><button id="enviar">go</button></form><a id="entrada" href="javascript:parent.HACK = 3">js</a><svg onload="parent.HACK = 4"></svg><meta http-equiv="refresh" content="0;url=${url}/refresh">`, applog = path.join(work, "app.log"), from = fs.statSync(applog).size;
  fs.mkdirSync(D);
  try {
    fs.writeFileSync(f("a.md"), `# Tên\n\n${evil}\n\n![xa](${url}/md.png) ![ngoài](../../claude.log.png) [js](javascript:HACK=5) \n\nHết\n`); await openFile("la/a.md", (r) => /Hết/.test(r.chữ)); await sleep(300);
    got.md_chỉ_còn_chữ = await js(`(() => { const c = document.querySelector('${FILE} .ver-md'); return !c.querySelector("script, iframe, link, style, form, input, button:not(.codigo-topo button), svg, meta, [id], [onerror], [onload]") && ![...c.querySelectorAll("img")].some((i) => /^http/.test(i.src) || i.src.includes("claude.log")) && $("entrada").tagName === "TEXTAREA"; })()`); await click(`${FILE} .ver-md a[href^="javascript"]`);
    fs.writeFileSync(f("a.csv"), `a,b\n"${evil.replace(/"/g, '""')}",2\n`); await openFile("la/a.csv", (r) => /onerror/.test(r.chữ)); got.csv_là_chữ = !(await count(FILE + " .ver-tabela :is(img, script, iframe)")); fs.writeFileSync(f("a.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" onload="parent.HACK=6"><script>parent.HACK = 6</script><image href="${url}/svg"/></svg>`); await openFile("la/a.svg", (r) => r.ảnh[0] === 40);
    // trang mà macOS dựng ra, thử với nội dung xấu nhất: khung không có script và không có mạng
    mau.rich(f("a.docx"), "<p>Trang</p>"); await openFile("la/a.docx", (r) => /Trang/.test(r.chữ)); await js(`(async () => { const t = document.querySelector('${FILE} .ver-tela'); trocaQuadro(t, await quadroVer(t, ${S("<html><body><div><p>khung</p>" + evil + `<a id="l" href="${url}/link">l</a></div></body></html>`)}, {}, "texto", () => true)); })()`);
    const inside = (code) => js(`(() => { const d = document.querySelector('${FILE} .ver-quadro').contentDocument; return ${code}; })()`); await inside(`(d.getElementById("entrada").click(), d.getElementById("enviar").click(), 1)`); await sleep(700); got.khung_còn_nguyên = /khung/.test(await inside("d.body.innerText")); got.không_chạy_mã = (await js("window.HACK ?? null")) === null; got.không_gọi_mạng = hits.length === 0 || hits.join();
    fs.writeFileSync(f("trang.pdf"), `<html>${evil}</html>`); await js(`(abreArq("la/trang.pdf"), 1)`); await sleep(900); got.pdf_giả = (await js("window.HACK ?? null")) === null && hits.length === 0;
    await openFile("la/a.docx", (r) => r.chữ); const r = await js(`(() => { const r = document.querySelector('${FILE} .ver-quadro').getBoundingClientRect(); return { x: r.x + 80, y: r.y + 60 }; })()`); for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, ...r, button: "left", clickCount: 1 }); got.con_trỏ_trong_trang = await js("document.activeElement.className === 'ver-quadro'");
    await press("F", "KeyF", 70, 12); got["⇧⌘F"] = !!(await until(() => count(tab("arquivos")), 1500));
  } finally { await closeFiles(); fs.rmSync(D, { recursive: true, force: true }); server.closeAllConnections(); server.close(); expected.push([from, fs.statSync(applog).size]); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Bảng tab: chuyển tab và đóng mở bảng không mất trang web, shell hay chữ đang gõ", async () => {
  const got = {}, hits = [], server = http.createServer((q, r) => { if (q.url === "/") hits.push(q.url); r.setHeader("content-type", "text/html"); r.end(`<input id="i"><script>window.R = 0; addEventListener("resize", () => window.R++)</script>`); }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const guest = (code) => js(`document.querySelector("webview").executeJavaScript(${S(code)}).catch((e) => "ERR " + e.message)`), file = path.join(fs.realpathSync(path.join(work, "project")), "draft.txt"); fs.writeFileSync(file, "x\n");
  try {
    await js(`(abreWeb("http://localhost:${server.address().port}/"), 1)`); await until(async () => (await guest("!!document.getElementById('i')").catch(() => false)) === true); await sleep(500); await guest("(document.getElementById('i').value = 'typed here', window.R = 0, 1)");
    await js("(abreTerminal(), 1)"); await until(() => js("terms.size === 1")); await sleep(400); await js("(abreArquivos(), abreArq('draft.txt'), 1)"); const area = '.lat-corpo[data-id^="arq:"] textarea.mem-texto'; await until(() => count(area)); await js(`(() => { const a = document.querySelector(${S(area)}); a.value = "unsaved"; a.oninput(); })()`);
    await js("(abreGuia('btw'), 1)"); await cdp("Input.insertText", { text: "half a question" }); const shell = await js("[...terms.keys()][0]");
    // bấm thật vào từng tab, rồi đóng và mở lại bảng
    for (const id of ["web", "terminal", "arquivos", "btw", "web"]) { await click(`.lat-guia[data-guia="${id}"] [role="tab"]`); await sleep(80); got["tới_" + id] = (await count(".lat-corpo.on")) === 1 && (await count(tab(id))) === 1 && (await js(`getComputedStyle(document.querySelector('.lat-corpo[data-id="${id}"]')).visibility`)) === "visible"; }
    await click('.lat-topo [data-a="fecha"]'); await sleep(600); got.đã_đóng = !(await count("body.lat-aberta")) && (await js("getComputedStyle(lateral).visibility")) === "hidden"; const small = await js("document.querySelector('webview').offsetWidth"); await click("#lateralBtn"); await sleep(600);
    got.trang_không_tải_lại = hits.length === 1 && (await guest("document.getElementById('i').value")) === "typed here"; got.trang_không_bị_ép = small > 300 && (await guest("window.R")) === 0;
    got.shell_còn = (await js("[...terms.keys()][0]")) === shell && (await js("terms.size")) === 1; got.nháp_còn = (await js(`document.querySelector(${S(area)}).value`)) === "unsaved" && (await js(`document.querySelector('.lat-corpo[data-id="btw"] textarea').value`)) === "half a question";
    // nhiều tab quá thì có nút liệt kê
    for (const id of ["mudancas", "uso", "tarefas"]) await js(`(abreGuia("${id}"), 1)`); await sleep(200); got.nút_liệt_kê = (await count('.lat-topo [data-a="lista"]:not([hidden])')) === 1; await click('.lat-topo [data-a="lista"]'); got.đủ_tab = (await count(".menu.on .lat-item")) === 8; await click('.menu.on [data-guia="web"]'); got.chọn_từ_danh_sách = (await count(tab("web"))) === 1 && !(await count(".menu.on"));
    await js("(abreGuia('uso'), 1)"); await sleep(300); await js("(abreGuia('btw'), 1)"); await sleep(200); got.hoạt_hình_nghỉ = await js(`(async () => { const r = requestAnimationFrame; let n = 0; window.requestAnimationFrame = (f) => { if (/proxGota/.test(f)) n++; return r(f); }; await new Promise((ok) => setTimeout(ok, 300)); window.requestAnimationFrame = r; return n === 0; })()`);
  } finally { await js("(rascunhos.clear(), [...terms.keys()].forEach((i) => { vivo.termFecha(i); tiraTerm(i); }), [...guias.keys()].forEach((i) => fechaGuia(i)), localStorage.removeItem('webUrl'), 1)"); fs.rmSync(file, { force: true }); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every(Boolean), got];
});
await step("Bảng tab: phím tắt, kể cả khi đang ở trong trang web; Esc không đóng tab", async () => {
  const got = {}, open_ = () => count("body.lat-aberta"), in_ = (id) => js(`!!document.activeElement.closest('[data-id="${id}"]')`), server = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end("page"); }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    await js("(alternaInfo(false), entrada.focus(), 1)");
    await press("j", "KeyJ", 74, 4); got["⌘J"] = (await open_()) === 1 && (await count(tab("terminal"))) === 1 && (await in_("terminal")); await until(() => js("!!termAtual")); await sleep(300); await press("j", "KeyJ", 74, 4); got["⌘J_lần_nữa"] = !(await open_()) && (await js("document.activeElement === entrada"));
    await press("F", "KeyF", 70, 12); got["⇧⌘F"] = (await count(tab("arquivos"))) === 1 && (await in_("arquivos")); await press("D", "KeyD", 68, 12); got["⇧⌘D"] = (await count(tab("mudancas"))) === 1 && (await in_("mudancas"));
    await press("Escape", "Escape", 27); got.Esc = (await count(tab("mudancas"))) === 1 && (await open_()) === 1; await press("E", "KeyE", 69, 12); got["⇧⌘E"] = (await count(tab("arquivos"))) === 1; await press(";", "Semicolon", 186, 4); got["⌘;"] = (await count(tab("btw"))) === 1 && (await in_("btw"));
    await press("∫", "KeyB", 66, 5); got["⌥⌘B"] = !(await open_()) && (await js("!document.body.classList.contains('recolhido')")); await press("∫", "KeyB", 66, 5); got["⌥⌘B_lần_nữa"] = (await open_()) === 1;
    await press("J", "KeyJ", 74, 12); got["⇧⌘J"] = !(await open_()) && (await count("body.info-aberta")) === 1; await press("J", "KeyJ", 74, 12); got["⇧⌘J_lần_nữa"] = !(await count("body.info-aberta"));
    await js(`(abreWeb("http://localhost:${server.address().port}/"), 1)`); await until(() => js("webAtual()?._pronta && !webAtual().isLoading()")); await js("(webAtual().focus(), 1)");
    await js(`webAtual().sendInputEvent({ type: "keyDown", keyCode: "D", modifiers: ["meta", "shift"] })`); got.trong_trang_web = !!(await until(() => count(tab("mudancas")), 2000)) && !!(await until(() => in_("mudancas"), 1000));
  } finally { await js("([...terms.keys()].forEach((i) => { vivo.termFecha(i); tiraTerm(i); }), [...guias.keys()].forEach((i) => fechaGuia(i)), alternaInfo(false), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(400); }
  return [Object.values(got).every(Boolean), got];
});
await step("Bảng tab: cửa sổ nhỏ nhất vẫn chừa chỗ cho khung chat; mở rộng thì tự thu lại khi Claude xin quyền", async () => {
  const got = {}, chat = () => js(`document.querySelector("main").offsetWidth`), side = () => js(`!document.body.classList.contains("recolhido")`), saved = () => js(`localStorage.getItem("recolhido") || ""`);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 940, height: 620, deviceScaleFactor: 0, mobile: false });
  try {
    await js("(recolhe(false), alternaInfo(false), entrada.focus(), 1)"); await sleep(500); await js("(abreGuia('mudancas'), 1)"); await sleep(600);
    got.khung_chat = (await chat()) >= 420; got.danh_sách_tự_ẩn = !(await side()); got.lựa_chọn_không_đổi = (await saved()) === "" && (await js("latLargura")) === 560;
    await js("alternaLateral()"); await sleep(600); got.danh_sách_quay_lại = await side(); await js("alternaLateral()"); await sleep(500);
    await press("b", "KeyB", 66, 4); await sleep(600); got.tự_mở_danh_sách_thì_bảng_nhường = (await side()) && !(await count("body.lat-aberta")) && (await saved()) === "";
    // người dùng tự ẩn danh sách thì đóng bảng không mở nó ra
    await js("(recolhe(true), alternaLateral(), 1)"); await sleep(500); await js("alternaLateral()"); await sleep(500); got.đã_ẩn_thì_vẫn_ẩn = !(await side()) && (await saved()) === "1"; await js("(recolhe(false), 1)");
  } finally { await cdp("Emulation.clearDeviceMetricsOverride"); await sleep(500); }
  await js("(abreGuia('mudancas'), 1)"); await sleep(500); await click('.lat-topo [data-a="cheia"]'); await sleep(200); got.phủ_khung_chat = await js(`(() => { const r = lateral.getBoundingClientRect(), t = document.querySelector(".top").getBoundingClientRect(); return Math.abs(r.left - t.left) < 2 && document.elementFromPoint(t.left + 60, 300).closest(".lateral") !== null; })()`);
  await js(`(entrada.value = "verify:permission wide", envia(), 1)`); got.tự_thu_lại = !!(await until(() => count(".perm .btn"))) && !(await count("body.lat-cheia")); await click(".perm .btn", -1); await idle();
  await closeTab("mudancas"); return [Object.values(got).every(Boolean), got];
});
await step("Changes: chế độ This conversation giữ nguyên file đang đóng mở khi Claude sửa tiếp", async () => {
  const got = {}, W = tab("mudancas"), edit = (f, a, b) => js(`(ferramenta(crypto.randomUUID(), "Edit", { file_path: ${S(f)}, old_string: ${S(a)}, new_string: ${S(b)} }, "ok"), 1)`), rows = () => js(`[...document.querySelectorAll(${S(W + ' [data-ver="conversa"] .mud-f')})].map((f) => [f.firstChild.innerText.replace(/\\s+/g, " ").trim(), f.classList.contains("aberta")])`);
  await idle(); await js("novaConversa()"); await js("(abreAlteracoes(), 1)"); got.trống = (await text(W)).includes("No files changed in this conversation yet.");
  await edit("/p/one.txt", "a", "b <img src=x onerror=window.HACKED=1>"); await edit("/p/two.txt", "c", "d"); got.hai_file = !!(await until(async () => (await rows()).length === 2, 2000)) && (await rows()).every((x) => x[1]);
  await click(W + ' [data-ver="conversa"] .mud-arq'); await edit("/p/two.txt", "d", "e\nf"); got.thêm_một_lần_sửa = !!(await until(async () => /\+3 −2/.test((await rows())[1]?.[0]), 2000)); const now = await rows(); got.giữ_đóng_mở = now[0][1] === false && now[1][1] === true && (await js("window.HACKED ?? null")) === null;
  await click(W + ' [data-ver="conversa"] .mud-f.aberta [data-ir]'); got.chỉ_đúng_chỗ = !!(await until(() => count(".ferr.piscando"), 1500)); await closeTab("mudancas"); await js("novaConversa()");
  return [Object.values(got).every(Boolean), { ...got, now }];
});
await step("Cửa sổ nhạc luôn nằm trọn trong vùng chat, cả khi mở bảng tab, và vẫn nhớ cỡ cũ", async () => {
  const fits = () => js(`(() => { const a = document.querySelector('.janelinha.on[data-id="player"]').getBoundingClientRect(), m = document.querySelector("main").getBoundingClientRect(); return { trái: a.left - m.left, phải: m.right - a.right, rộng: a.width }; })()`), got = {};
  await js("(alternaInfo(false), abrePlayer(), janelinhas.get('player').el.style.width = '600px', cabeNaTela(janelinhas.get('player').el), 1)"); await sleep(700); const a = await fits(); await js("(abreGuia('uso'), 1)"); await sleep(1000); const b = await fits(); await js("(fechaGuia('uso'), 1)"); await sleep(1000); const c = await fits();
  got.lúc_đầu = a.trái >= 0 && a.phải >= 0; got.mở_bảng = b.trái >= 0 && b.phải >= 0 && b.rộng < a.rộng; got.nhớ_cỡ = c.rộng === a.rộng; await js("(janelinhas.get('player').fecha(), localStorage.removeItem('jl:tam:player'), 1)"); await sleep(300);
  return [Object.values(got).every(Boolean), { ...got, a, b, c }];
});
await step("Open in Claude chuyển đúng cuộc trò chuyện sang app Claude, lỗi thì báo", async () => {
  const hand = async (id) => { const from = log().length; await js(`menuSessao(document.getElementById("nova"), sessoes.find((s) => s.id === ${S(id)}))`); await click('#menu [data-a="claude"]'); return until(() => last("desktop", from)); };
  await idle(); const good = await hand(KEEP), says = await until(() => js(`(() => { const b = document.getElementById("banner"); return b.classList.contains("on") && b.textContent.includes("Claude app") && b.textContent; })()`));
  await hand(EVIL); const error = await until(() => js(`(() => { const b = document.getElementById("banner"); return b.classList.contains("erro") && b.textContent; })()`));
  return [good?.resume === KEEP && good.tty && good.cwd === fs.realpathSync(path.join(work, "project")) && good.key === null && !!says && /requires signing in/.test(error), { cuộc: good?.resume?.slice(0, 8), có_terminal: good?.tty, báo: says, lỗi: error }];
});
await step("Khóa API được mã hóa, và chỉ dùng khi chọn đăng nhập bằng khóa", async () => {
  const KEY = "sk-ant-verify-khong-that"; await idle();
  const r = await js(`vivo.contaSalvar({ entrar: "chave", chave: ${S(KEY)} })`), file = config();
  const on = startOf(await sent(await send("verify:echo key"), "verify:echo key")); await idle();
  await js(`vivo.contaSalvar({ entrar: "login" })`);
  const off = startOf(await sent(await send("verify:echo login"), "verify:echo login")); await idle();
  await js(`vivo.contaSalvar({ chave: "" })`);
  const plain = file.includes(KEY) || file.includes(Buffer.from(KEY).toString("base64"));
  return [r.temChave && !plain && on?.key === KEY && off?.key === null && !/chaveApi/.test(config()), { lộ_trong_file: plain, khi_chọn_khóa: on?.key === KEY, khi_chọn_login: off?.key ?? null }];
});
await step("Xóa: bấm một lần chưa xóa, bấm lần hai chỉ xóa đúng cuộc đó", async () => {
  await js(`menuSessao(document.getElementById("nova"), sessoes.find((s) => s.id === ${S(DROP)}))`);
  await click('#menu [data-a="apagar"]'); await sleep(400); const once = transcripts();
  await click('#menu [data-a="apagar"]'); await until(() => !transcripts().includes(DROP)); const twice = transcripts();
  return [once.includes(DROP) && !twice.includes(DROP) && twice.includes(KEEP) && twice.includes(EVIL), { sau_1_lần: once.length, sau_2_lần: twice.length }];
});

// Mở từng màn hình: phải có chữ, không văng lỗi, không còn tiếng Bồ Đào Nha
const leftovers = new Map();
const PT = /[ãõç]|(?<![\p{L}])(abrir|apagar|arquivos?|buscar|cancelar|conversas?|enviar|esforço|fechar|fundos?|janela|ligad[oa]|desligad[oa]|mensage[mn]s?|mostrar|música|nov[ao]|padrão|pasta|perguntar?|personalizar|responder?|salvar|sem|seus?|suas?|temas?|todas?|você|uma|não)(?![\p{L}])/iu;
const scan = async (screen) => { for (const t of await js(`(() => { const out = [], seen = (e) => e.offsetParent !== null || e.getClientRects().length; for (const e of document.querySelectorAll("body *")) { if (!seen(e) || e.closest("script,style,.pt-ok")) continue; for (const c of e.childNodes) if (c.nodeType === 3 && c.data.trim()) out.push(c.data.trim()); for (const a of ["title", "placeholder", "aria-label"]) { const v = e.getAttribute(a); if (v) out.push(v); } } return out; })()`)) if (PT.test(t) && !leftovers.has(t)) leftovers.set(t, `${screen}: ${t.slice(0, 60)}`); };
const screens = [["chính", "null", "#composer"], ["theme", 'abrePicker("claudinho")', "#cards .tc"], ["thư viện", 'abrePicker("biblioteca")', "#bibGrade > *"], ["của tôi", 'abrePicker("meus")', "#importar"], ["đóng picker", "fechaPicker()", "#composer"], ["phím tắt", "abreAtalhos()", "#creditosCaixa > *"], ["credits", "abreCreditos()", "#creditosCaixa > *"], ["đóng credits", "fechaCreditos()", "#composer"], ["bảng tab trống", "alternaLateral()", ".lateral.vazia .lat-vazio button"], ["menu tab", 'latBotao("mais").click()', ".menu.on .lat-item"], ["side chat", 'abreGuia("btw")', ".lat-corpo.on"], ["tác vụ nền", 'abreGuia("tarefas")', ".lat-corpo.on"], ["mức dùng", 'abreGuia("uso")', ".lat-corpo.on"], ["chi tiết", "alternaInfo(true)", "body.info-aberta"], ["thay đổi", "abreAlteracoes()", "body"], ["nhạc", "abrePlayer()", "body"], ["menu tròn", "abreRadial(500, 400)", "body"], ["đóng menu tròn", "fechaRadial()", "body"], ["tùy chỉnh", "abrePersonal()", "#personalCaixa > *"]];
for (const [name, open_, sel] of screens) await step(`Màn ${name}`, async () => { const before = exceptions.length; await js(`(async () => { await (${open_}); })()`); const ok = await until(() => count(sel)); await sleep(500); await scan(name); return [ok > 0 && exceptions.length === before, exceptions.slice(before)[0] || `${ok} phần tử`]; });
await step("Các tab của Tùy chỉnh", async () => {
  const before = exceptions.length, tabs = await js(`[...document.querySelectorAll("#personalCaixa button")].filter((b) => b.dataset.aba || b.dataset.tab).length`);
  for (let i = 0; i < tabs; i++) { await js(`[...document.querySelectorAll("#personalCaixa button")].filter((b) => b.dataset.aba || b.dataset.tab)[${i}].click()`); await sleep(350); await scan(`tùy chỉnh ${i + 1}`); }
  await js("fechaPersonal()"); return [tabs >= 5 && exceptions.length === before, exceptions.slice(before)[0] || `${tabs} tab`];
});
// Các lỗi từng lọt, xem LESSONS.md
await step("Cuộc trò chuyện đã bị nén vẫn hiện đủ từ đầu", async () => {
  const sessionId = "44444444-4444-4444-8444-444444444444", cwd = fs.realpathSync(path.join(work, "project")), id = (i) => `55555555-5555-4555-8555-00000000000${i}`;
  const user = (content) => ({ type: "user", message: { role: "user", content } }), claude = (i, text) => ({ type: "assistant", message: { id: "msg_c" + i, type: "message", role: "assistant", model: "claude-gia", content: [{ type: "text", text }] } });
  const lines = [
    user("<command-message>batch</command-message>\n<command-name>/batch</command-name>\n<command-args>before the cut</command-args>"),
    claude(1, "early answer"),
    { type: "system", subtype: "compact_boundary", content: "Conversation compacted", parentUuid: null, logicalParentUuid: id(1), compactMetadata: { trigger: "auto", preTokens: 1 } },
    { ...user("summary written for Claude"), isCompactSummary: true },
    { type: "attachment", attachment: { type: "queued_command", commandMode: "prompt", prompt: "sent while busy", source_uuid: id(9) } },
    // chỉ có ghi chú cho Claude thì không phải tin của người dùng: không được hiện bong bóng trống
    { type: "attachment", attachment: { type: "queued_command", commandMode: "prompt", prompt: "<system-reminder>\nnote for Claude\n</system-reminder>", source_uuid: id(8) } },
    // U+2028 nằm giữa một dòng JSON, không phải chỗ xuống dòng
    claude(6, "late\u2028answer"),
  ].map((l, i) => S({ parentUuid: i ? id(i - 1) : null, isSidechain: false, userType: "external", cwd, sessionId, version: "2.1.999", uuid: id(i), timestamp: new Date(Date.now() + i * 1000).toISOString(), ...l }));
  fs.writeFileSync(path.join(work, "claude/projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"), sessionId + ".jsonl"), lines.join("\n") + "\n");
  await js(`abreSessao(${S(sessionId)}, "compacted")`); await until(async () => /late\sanswer/.test(await text("#col")));
  const got = (await js(`[...document.querySelectorAll("#col .msg")].map((e) => e.querySelector(".corpo")?.innerText.trim() || e.innerText.trim())`)).map((t) => t.replace(/\s+/g, " "));
  const want = ["/batch before the cut", "early answer", "sent while busy", "late answer"], at = want.map((w) => got.findIndex((g) => g.includes(w)));
  return [at.every((x, i) => x >= 0 && (!i || x > at[i - 1])) && !got.some((g) => !g || g.includes("summary written")), got];
});
await step("Tắt kính thì menu và thẻ xin quyền vẫn có nền đặc", async () => {
  const got = await js(`(async () => {
    const before = VIS.vidros, out = {}, card = document.createElement("div"); card.className = "perm"; document.getElementById("col").append(card);
    aplica(THEMES.findIndex((t) => !t.light));
    VIS.vidros = Object.fromEntries(Object.keys(VIDRO_PARTES).map((p) => [p, { estilo: "liquido", mostra: "nunca" }])); await aplicaVisual(); await new Promise((r) => setTimeout(r, 400));
    for (const [name, e] of [["menu", document.getElementById("menu")], ["theme", document.getElementById("picker")], ["xin_quyền", card]]) out[name] = getComputedStyle(e).backgroundColor;
    card.remove(); VIS.vidros = before; await aplicaVisual(); return out;
  })()`);
  return [Object.values(got).every((c) => /^rgb\(/.test(c)), got];
});
await step("Kính sáng hay tối đổi cả màu kính, và bong bóng tin làm mờ được hình nền", async () => {
  const got = await js(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), e = document.getElementById("composer"), before = VIS.cores, out = {};
    aplica(THEMES.findIndex((t) => !t.light)); e.style.transition = "none";
    for (const modo of ["claro", "escuro"]) {
      VIS.cores = { ...PALETAS[0][1], modo }; await aplicaVisual(); await wait(100);
      const c = getComputedStyle(e).backgroundColor, [r, g, b] = c.match(/[\\d.]+/g).map((x) => x * (c.startsWith("color(") ? 255 : 1));
      out[modo] = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
    }
    VIS.cores = before; e.style.transition = ""; await aplicaVisual(); await wait(500);
    // hoạt ảnh còn hiệu lực trên .msg thì backdrop-filter bên trong không thấy hình nền
    out.hoạt_ảnh_còn_giữ = [...document.querySelectorAll("#col .msg")].flatMap((m) => m.getAnimations()).length;
    return out;
  })()`);
  return [got.claro > 140 && got.escuro < 115 && got.hoạt_ảnh_còn_giữ === 0, got];
});
await step("Chọn sáng hay tối thì mọi bảng và menu đổi theo, chữ vẫn đọc được", async () => {
  const bad = await js(`(async () => {
    const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), out = [], before = VIS.cores, theme = aplicada;
    const paint = (c, under = [0, 0, 0]) => { for (const f of ["rgb(" + under + ")", c]) { cx.fillStyle = f; cx.fillRect(0, 0, 1, 1); } return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const light = (c) => c.map((v) => ((v /= 255) <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const check = (name, modo, back, text) => {
      const b = paint(back), l = light(b), t = light(paint(text, b)), contrast = (Math.max(l, t) + 0.05) / (Math.min(l, t) + 0.05);
      if (l > 0.5 !== (modo === "claro") || contrast < 4.5) out.push([name, modo, back, text, +contrast.toFixed(1)].join(" | "));
    };
    abrePersonal("cores"); await new Promise((r) => setTimeout(r, 300));
    for (const chave of [THEMES.find((t) => !t.light).id, ""]) {
      await aplicaChave(chave);
      for (const modo of ["claro", "escuro"]) {
        VIS.cores = { ...PALETAS[1][1], modo }; await aplicaVisual(); await new Promise((r) => setTimeout(r, 700));
        for (const s of [".personal-caixa", ".creditos-caixa", ".escolha-pop", ".som-pop", ".soltar div", ...(chave ? [] : ["body"])]) { const c = getComputedStyle(document.querySelector(s)); check(s, modo, c.backgroundColor, c.color); }
        const menu = document.querySelector("#personalCaixa select");
        check("menu chọn", modo, getComputedStyle(menu, "::picker(select)").backgroundColor, getComputedStyle(menu.querySelector("option:not(:checked)")).color);
      }
    }
    fechaPersonal(); VIS.cores = before; await aplicaChave(theme); await aplicaVisual(); return out;
  })()`);
  return [bad.length === 0, bad.length ? bad : "sạch"];
});
await step("Thông báo nằm trên bảng Tùy chỉnh, nút gửi không lòi ra ở cửa sổ nhỏ nhất", async () => {
  await cdp("Emulation.setDeviceMetricsOverride", { width: 940, height: 620, deviceScaleFactor: 0, mobile: false });
  try {
    await js("alternaInfo(true)"); await sleep(700);
    const r = await js(`(() => { const m = document.getElementById("modo"), f = document.getElementById("esforco"), before = [m.value, f.value]; m.value = "acceptEdits"; f.value = "xhigh"; ultracode = true; atualizaEscolhas(); const k = document.getElementById("medidor"); k.hidden = false; const c = document.getElementById("composer").getBoundingClientRect().right, b = document.getElementById("enviar").getBoundingClientRect().right; [m.value, f.value] = before; ultracode = false; atualizaEscolhas(); return Math.round(c - b); })()`);
    await js(`(async () => { await abrePersonal(); nota("on top"); })()`); await sleep(500);
    const top = await js(`(() => { const b = document.getElementById("banner").getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id; })()`);
    return [r > 0 && top === "banner", { nút_gửi_cách_mép: r, trên_cùng: top }];
  } finally { await js("fechaPersonal(); alternaInfo(false)"); await cdp("Emulation.clearDeviceMetricsOverride"); }
});
// Tải lại trang thay cho mở lại app: cùng một localStorage, mọi script chạy lại từ đầu
await step("Mở lại app: đúng các tab cũ, không có tab tạm, bảng đang đóng thì không chạy shell; cửa sổ ghim bản cũ thành tab", async () => {
  const got = {}, reload = async () => { await js("(window.OLD = 1, setTimeout(() => location.reload(), 50), 1)"); await until(() => js(`!window.OLD && document.readyState === "complete" && typeof entrada === "object" && !document.body.classList.contains("entrando")`).catch(() => false), 15000); await sleep(600); }, ids = () => js("[...guias.keys()].join()");
  await js("([...guias.keys()].forEach((i) => fechaGuia(i)), alternaInfo(false), abreGuia('uso'), abreGuia('mudancas'), abreGuia('terminal'), guia('mem:/x', { titulo: 'x.md', temporaria: true }), abreGuia('terminal'), 1)"); await until(() => js("terms.size === 1")); await js("([...terms.keys()].forEach((i) => vivo.termFecha(i)), terms.clear(), alternaLateral(), 1)");
  await reload(); got.đúng_tab = (await ids()) === "uso,mudancas,terminal" && (await js("guiaAtiva")) === "terminal"; got.chưa_chạy_gì = (await js("terms.size")) === 0 && !(await count(".lat-corpo > *")) && !(await count("body.lat-aberta"));
  await press("∫", "KeyB", 66, 5); got.mở_ra_mới_chạy = !!(await until(() => js("terms.size === 1"), 2000)); await js("([...terms.keys()].forEach((i) => { vivo.termFecha(i); tiraTerm(i); }), 1)");
  await js(`(localStorage.removeItem("lateral"), localStorage.setItem("jl:fixas", '["btw","alteracoes","tarefa","player"]'), 1)`); await reload(); got.ghim_cũ_thành_tab = (await ids()) === "btw,mudancas" && (await count("body.lat-aberta")) === 1 && (await js(`localStorage.getItem("jl:fixas")`)) === '["player"]'; got.nhạc_vẫn_nổi = !!(await until(() => count('.janelinha.on[data-id="player"]'), 3000)); got.không_giành_con_trỏ = await js("!lateral.contains(document.activeElement)");
  // file đang mở quay lại cùng dự án của nó, chỉ đọc khi được xem; file đã mất thì nói ra
  const dir = fs.realpathSync(path.join(work, "project")), f = (n) => path.join(dir, n); for (const n of ["one.md", "two.txt"]) fs.writeFileSync(f(n), `# ${n}\n`); await js("([...guias.keys()].forEach((i) => fechaGuia(i)), 1)"); await openFile("one.md"); await js("(abreArq('two.txt'), 1)"); await until(() => count(FILE + " textarea")); fs.rmSync(f("two.txt"));
  await reload(); got.file_quay_lại = (await js("caminhosArq().map((c) => c.split('/').pop()).join()")) === "one.md,two.txt" && !!(await until(async () => /isn't there any more/.test(await text(FILE)), 2000)); got.chưa_đọc_file_sau = (await js("document.querySelectorAll('.lat-corpo[data-id$=\"one.md\"] > *').length")) === 0; await click(".lat-guia [role='tab']"); got.xem_lại = !!(await until(async () => /one\.md/.test((await seen())?.chữ || ""), 2000)); await closeFiles(); fs.rmSync(f("one.md"));
  await js("(janelinhas.get('player')?.fecha(), [...guias.keys()].forEach((i) => fechaGuia(i)), 1)"); return [Object.values(got).every(Boolean), { ...got, tab: await ids() }];
});
// Để sau cùng: hộp hỏi của macOS còn nằm trên cửa sổ tới khi tắt app
await step("Link trong PDF không kéo cửa sổ app sang trang khác", async () => {
  const hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.end("other page"); }); await new Promise((r) => server.listen(0, "127.0.0.1", r)); const file = path.join(fs.realpathSync(path.join(work, "project")), "link.pdf"); fs.writeFileSync(file, mau.pdf(`http://127.0.0.1:${server.address().port}/`));
  try {
    await js(`(abreArq("link.pdf"), window.MARK = 1, 1)`); await until(() => count(FILE + " .ver-quadro")); await sleep(600);
    const box = await js(`(() => { const r = document.querySelector('${FILE} .ver-quadro').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`), here = () => js(`window.MARK === 1 && location.protocol === "file:"`).catch((e) => e.message);
    // phải thấy cú bấm tới được phần chặn, không thì bước này đúng giả; đừng chụp màn hình trước khi bấm, trình xem PDF sẽ lệch chỗ
    const asked = () => fs.readFileSync(path.join(work, "app.log"), "utf8").includes(`[link] http://127.0.0.1:${server.address().port}/`);
    await until(async () => { await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...box }); for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, ...box, button: "left", clickCount: 1 }); await sleep(500); return asked() || hits.length || (await here()) !== true; });
    await sleep(500); const stays = await here(), got = { có_hỏi: asked(), cửa_sổ_còn: stays, trang_kia: hits }; return [got.có_hỏi && stays === true && !hits.length, got];
  } finally { await closeFiles().catch(() => {}); fs.rmSync(file, { force: true }); server.closeAllConnections(); server.close(); }
});
await step("Không còn tiếng Bồ Đào Nha trên màn hình", async () => [leftovers.size === 0, leftovers.size ? [...leftovers.values()].slice(0, 15) : "sạch"]);
await step("App không ghi lỗi nào", async () => {
  // Font tải từ Google: mất mạng không phải lỗi của app
  // "ResizeObserver loop" là lời nhắc của Chromium: phần còn lại được vẽ ở khung hình sau
  const log = fs.readFileSync(path.join(work, "app.log")), kept = expected.reduceRight((b, [from, to]) => Buffer.concat([b.subarray(0, from), b.subarray(to)]), log), bad = kept.toString("utf8").split("\n").filter((l) => /^\[janela (error|caiu)|^\[janela\] (caiu|travou)|UnhandledPromise|Uncaught/.test(l) && !/fonts\.g(oogleapis|static)\.com|ResizeObserver loop/.test(l));
  return [!bad.length && !exceptions.length, [...bad, ...exceptions].slice(0, 5).map((l) => l.slice(0, 200)).join(" | ") || "sạch"];
});
console.log(failed ? `\n${failed} bước sai` : "\nMọi bước đều đúng");
ws.close(); process.exit(failed ? 1 : 0);
