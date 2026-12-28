// Điều khiển app đang chạy qua cổng gỡ lỗi của Chromium: bấm chuột và gõ phím thật, rồi so với những gì Claude giả ghi lại.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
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
  const win = '.janelinha[data-id="btw"]', asked = (from, q) => until(() => log().slice(from).find((l) => l.kind === "control" && l.subtype === "side_question" && l.question === q)), shows = (q) => until(async () => (await text(win))?.includes(`side: ${q}`));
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
  await click(`${win} header .fechar`); await sleep(300);
  return [!!seen && start?.resume === KEEP && /"disableAllHooks":true/.test(start?.settings) && S(two?.history?.map((h) => h.question)) === S(["what is this"]) && !leaked && !!busySeen && busy?.pid === messages(busyFrom)[0]?.pid && queued === 0 && !!retried && hacked === null && cleared,
    { trả_lời: !!seen, nối_vào: start?.resume?.slice(0, 8), hook: start?.settings, câu_trước: two?.history?.length, lọt_vào_chat: leaked, lúc_bận: !!busySeen, xếp_hàng: queued, lượt_xong_giữa_chừng: !!retried, mã_đã_chạy: hacked, cuộc_mới_thì_trống: cleared }];
});
await step("Lệnh / mà app đã có chức năng thì chạy ngay, không gửi cho Claude Code", async () => {
  await idle(); await js(`abreSessao(${S(KEEP)}, "keep me")`); await until(async () => (await text("#col"))?.includes("first answer"));
  const from = log().length, got = {}, run = async (t, check) => { await type(t); await enter(); got[t] = !!(await until(check, 3000)); };
  await run("/diff", () => count('.janelinha.on[data-id="alteracoes"]')); await click('.janelinha[data-id="alteracoes"] header .fechar');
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
  const win = '.janelinha[data-id="btw"]', banner = (t) => until(() => js(`document.getElementById("banner").textContent.includes(${S(t)})`), 3000), got = {};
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
  await click(".perm .btn", -1); await idle(); await click(`${win} header .fechar`); await sleep(300);
  // khung ghim tự mở lại thì không giành con trỏ
  await js(`(entrada.focus(), ABRE_JANELINHA.btw())`); got.giữ_con_trỏ = await js(`document.activeElement === entrada`); await click(`${win} header .fechar`); await sleep(300);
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
  const dir = path.join(work, "project"), sec = '#info [data-sec="mudancas"]', win = '.janelinha[data-id="dif"]', got = {};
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
  await js(`entrada.value = "my draft"`); await js(`[...document.querySelectorAll(${S(win + " .l.mais")})][0].click()`);
  await until(() => count(win + " textarea")); await js(`document.querySelector(${S(win + " textarea")}).focus()`); await cdp("Input.insertText", { text: "say it better" }); await click(win + ' [data-a="junta"]');
  const from = log().length; await click(win + ' [data-a="envia"]'); const msg = await until(() => messages(from)[0]);
  got.góp_ý = !!msg && /a\.txt/.test(msg.text) && /line 2/.test(msg.text) && /say it better/.test(msg.text); got.giữ_nháp = await js(`entrada.value === "my draft"`); await js(`entrada.value = ""`); await idle();
  await js(`[...document.querySelectorAll(${S(sec + " [data-dif]")})].find((b) => b.textContent.includes("new")).click()`); got.file_mới = !!(await until(async () => (await text(win))?.includes("n2")));
  got.không_chạy_lệnh_repo = !fs.existsSync(path.join(work, "ran-external")) && (await js("window.HACKED ?? null")) === null;
  await click(win + " header .fechar"); await sleep(300);
  for (const f of [".git", "a.txt", "new ệ file.txt"]) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  return [Object.values(got).every(Boolean), got];
});
await step("Bảng bên phải: tác vụ nền dừng được, kế hoạch đọc được, sửa được file hướng dẫn", async () => {
  const sec = (id) => `#info [data-sec="${id}"]`, got = {}, file = path.join(fs.realpathSync(path.join(work, "project")), "CLAUDE.md");
  got.mục_mới_được_nhớ = await js(`JSON.parse(localStorage.getItem("infoAbertas") || "[]").includes("mudancas")`);
  await idle(); await js("alternaInfo(true)"); const from = await send("verify:task");
  got.đang_chạy = !!(await until(async () => { const t = await text(sec("tarefas")); return t?.includes("Watch <b>tests</b>") && /running/i.test(t); })); got.chạy_lại = !!(await until(async () => /2 running/.test(await text(sec("tarefas"))), 2000)); got.bỏ_việc_ngầm = !(await text(sec("tarefas")))?.includes("ambient thing");
  await click(sec("tarefas") + ' [data-para="task1"]'); got.dừng = !!(await until(() => log().slice(from).find((l) => l.subtype === "stop_task"))) && !!(await until(async () => /stopped/i.test(await text(sec("tarefas"))))); await idle();
  await click(sec("tarefas") + ' [data-tarefa="task1"]'); got.kết_quả = !!(await until(async () => (await text('.janelinha[data-id="tarefa"]'))?.includes("line of output <b>x</b>"))); await click('.janelinha[data-id="tarefa"] header .fechar'); await sleep(300);
  await send("verify:plan"); await click(sec("plano") + " [data-plano]"); got.kế_hoạch = !!(await until(async () => { const t = await text('.janelinha[data-id="planoTexto"]'); return t?.includes("Ship it") && t.includes("first"); })) && (await js("window.HACKED ?? null")) === null;
  await click('.janelinha[data-id="planoTexto"] header .fechar'); await sleep(300); await idle();
  fs.writeFileSync(file, "old rule\n"); await type("/memory"); await enter(); await until(() => count(sec("memoria") + " [data-memoria]"), 1500) || await click('#info [data-a="atualiza"]');
  await click(sec("memoria") + " [data-memoria]"); const area = '.janelinha.on textarea.mem-texto'; await until(() => js(`document.querySelector(${S(area)})?.value === "old rule\\n"`));
  const save = async (t) => { await js(`document.querySelector(${S(area)}).value = ${S(t)}`); await click('.janelinha.on [data-a="salva"]'); await sleep(400); return fs.readFileSync(file, "utf8"); };
  got.lưu = (await save("new rule\n")) === "new rule\n"; fs.writeFileSync(file, "changed elsewhere\n"); fs.utimesSync(file, new Date(), new Date(Date.now() + 5000)); got.không_đè = (await save("mine\n")) === "changed elsewhere\n";
  got.chỉ_file_hướng_dẫn = !!(await js(`vivo.memoriaLer("/etc/hosts").then((r) => r.erro)`)) && !!(await js(`vivo.memoriaSalvar(${S(path.join(work, "claude.log"))}, "x", 0).then((r) => r.erro)`));
  await click('.janelinha.on header .fechar'); await sleep(300); fs.rmSync(file); await js("alternaInfo(false)"); await js("novaConversa()"); got.cuộc_mới_thì_trống = await js("tarefas.size === 0");
  return [Object.values(got).every(Boolean), got];
});
await step("Bảng bên phải: không đọc Git lặp mãi, không mất chữ hay cú bấm, không lẫn dự án", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), file = path.join(dir, "CLAUDE.md"), slow = path.join(work, "home/.local/bin/git"), area = '.janelinha.on textarea.mem-texto', got = {};
  const value = () => js(`document.querySelector(${S(area)})?.value`), put = (t) => js(`(() => { const a = document.querySelector(${S(area)}); a.value = ${S(t)}; a.oninput(); })()`), save = async () => { await click('.janelinha.on [data-a="salva"]'); await sleep(350); return fs.readFileSync(file, "utf8"); }, close = async () => { await click(".janelinha.on header .fechar"); await sleep(300); };
  await idle(); await js("alternaInfo(true)");
  // git chậm, hai lần làm mới chồng nhau: phải tự dừng
  execFileSync("git", ["init", "-q"], { cwd: dir }); fs.writeFileSync(path.join(dir, "n.txt"), "n1\n"); fs.writeFileSync(slow, `#!/bin/sh\necho x >> "${work}/git.log"\nsleep 0.05\nexec /usr/bin/git "$@"\n`, { mode: 0o755 });
  const runs = () => fs.readFileSync(path.join(work, "git.log"), "utf8").length; await js("(atualizaMudancas(), setTimeout(atualizaMudancas, 60), setTimeout(atualizaMudancas, 120), 1)"); await sleep(2500); const before = runs(); await sleep(1200); got.git_tự_dừng = runs() === before && before < 100; fs.rmSync(slow);
  // góp ý của dự án này không theo sang dự án khác
  await js(`(async () => { await abreDif({ caminho: "n.txt", mais: 1, menos: 0 }); comentarios.push({ caminho: "n.txt", s: "+", linha: 1, codigo: "n1", texto: "t" }); alternaInfo(false); const p = $("pasta").title; mostraPasta("/elsewhere"); mostraPasta(p); })()`); await sleep(300);
  got.không_lẫn_dự_án = await js(`comentarios.length === 0 && !document.querySelector('.janelinha.on[data-id="dif"]')`); await js("(janelinhas.get('dif')?.fecha(), alternaInfo(true), 1)"); await sleep(300);
  // vẽ lại bảng giữa lúc nhấn và nhả chuột
  const at = await js(`(() => { const r = document.querySelector('#info [data-sec="mudancas"] .info-cab').getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`), isOpen = () => js(`document.querySelector('#info [data-sec="mudancas"]').classList.contains("aberta")`), was = await isOpen();
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 }); await js("(desenhaInfo(), 1)"); await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 }); await sleep(150); got.bấm_vẫn_ăn = (await isOpen()) !== was; await js(`(abertas.add("mudancas"), 1)`);
  // CRLF giữ nguyên; đổi dự án vẫn lưu được; bản nháp cũ không lặng lẽ đè bản mới
  const open = async () => { await js(`abreMemoria(${S(file)})`); await until(() => count(area)); };
  fs.writeFileSync(file, "a\r\nb\r\n"); fs.utimesSync(file, 1e9, 1e9); await js("atualizaInfo()"); await until(() => js("dados?.contexto?.memoria?.length === 1")); await open();
  const old = fs.readFileSync(file); fs.rmSync(file); await js("atualizaInfo()"); await until(() => js("dados?.contexto?.memoria?.length === 0")); fs.writeFileSync(file, old); fs.utimesSync(file, 1e9, 1e9);
  await js(`(document.querySelector(${S(area)}), 1)`); await put("a\nc\n"); const saved = await save(); got.lưu_sau_khi_đổi_dự_án = saved.includes("c"); got.giữ_CRLF = saved === "a\r\nc\r\n";
  await put("my draft\n"); await close(); fs.writeFileSync(file, "newer\n"); fs.utimesSync(file, new Date(), new Date(Date.now() + 9000)); await js("atualizaInfo()"); await sleep(500); await open();
  got.báo_bản_mới = (await value()) === "my draft\n" && !!(await count('.janelinha.on .mem-aviso:not([hidden])')); if (got.báo_bản_mới) { await click('.janelinha.on [data-a="disco"]'); await sleep(200); got.lấy_bản_mới = (await value()) === "newer\n"; }
  await close(); for (const f of [".git", "n.txt", "CLAUDE.md"]) fs.rmSync(path.join(dir, f), { recursive: true, force: true }); await js("alternaInfo(false)");
  return [Object.values(got).every(Boolean), got];
});
await step("Files: duyệt, tìm, sửa file dự án; không ra ngoài thư mục, không mất chữ", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), W = '.janelinha.on[data-id="arquivos"]', area = W + " textarea.mem-texto", got = {}, f = (n) => path.join(dir, n), seen = [];
  const put = (n, t) => { fs.mkdirSync(path.dirname(f(n)), { recursive: true }); fs.writeFileSync(f(n), t); seen.push(n.split("/")[0]); }, value = () => js(`document.querySelector(${S(area)})?.value ?? null`);
  put("src/deep/note.txt", "a\r\nb\r\n"); put("src/x<img src=q onerror=window.HACKED=1>.txt", "odd"); put("pic.bin", Buffer.from([1, 0, 2])); put("latin.txt", Buffer.from([0x63, 0xe9])); fs.symlinkSync("/etc/hosts", f("outside")); seen.push("outside");
  try {
    await idle(); await type("/files"); await enter(); await until(() => count(W + ' [data-dir="src"]'));
    await click(W + ' [data-dir="src"]'); await click(W + ' [data-dir="src/deep"]'); await click(W + ' [data-arq="src/deep/note.txt"]');
    got.mở_file = (await until(value)) === "a\nb\n"; got.tên_lạ_an_toàn = (await text(W + " .arq-arvore")).includes("<img") && (await js("window.HACKED ?? null")) === null;
    // gõ thật ở cuối file rồi ⌘S; file CRLF giữ nguyên kiểu xuống dòng
    await js(`(() => { const a = document.querySelector(${S(area)}); a.focus(); a.setSelectionRange(9, 9); })()`); await cdp("Input.insertText", { text: "c\n" }); got.chấm_nháp = !!(await count(W + " .rasc"));
    for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key: "s", code: "KeyS", windowsVirtualKeyCode: 83, modifiers: 4 });
    got.lưu = !!(await until(() => fs.readFileSync(f("src/deep/note.txt"), "utf8") === "a\r\nb\r\nc\r\n", 2000)) && !!(await until(async () => !(await count(W + " .rasc")), 1000));
    // Claude sửa file đang mở: chưa gõ gì thì hiện bản mới, đang viết dở thì chỉ báo
    put("src/deep/note.txt", "by claude\n"); await js("dispatchEvent(new Event('focus'))"); got.thấy_bản_mới = !!(await until(async () => (await value()) === "by claude\n", 2000));
    await js(`(() => { const a = document.querySelector(${S(area)}); a.focus(); a.setSelectionRange(0, 0); })()`); await cdp("Input.insertText", { text: "mine " }); put("src/deep/note.txt", "again\n"); fs.utimesSync(f("src/deep/note.txt"), new Date(), new Date(Date.now() + 5000));
    await click(W + ' [data-a="salva"]'); got.không_đè = !!(await until(() => count(W + " .mem-aviso:not([hidden])"), 2000)) && fs.readFileSync(f("src/deep/note.txt"), "utf8") === "again\n" && (await value()) === "mine by claude\n";
    const shows = async (n, re) => { await click(`${W} [data-arq="${n}"]`); return !!(await until(async () => re.test(await text(W + " .arq-ver")), 2000)); };
    got.nhị_phân = await shows("pic.bin", /isn’t text/); got.không_phải_utf8 = await shows("latin.txt", /isn’t text/); got.link_ra_ngoài = await shows("outside", /outside the project/);
    got.không_ra_ngoài = (await js(`Promise.all([vivo.arquivoLer("../claude.log"), vivo.arquivoLer("/etc/hosts"), vivo.pastaLista(".."), vivo.arquivoSalvar("../claude.log", "x", 1)]).then((l) => l.every((r) => /outside/.test(r.erro)))`));
    await js(`document.querySelector('${W} .arq-lado input').focus()`); await cdp("Input.insertText", { text: "NOTE" }); await until(() => js("arqAchados?.length === 1")); await enter(); got.tìm = !!(await until(async () => (await value()) === "mine by claude\n", 2000));
    await click(W + ' [data-a="anexa"]'); got.đính_kèm = await js(`anexos.length === 1 && anexos[0].caminho === ${S(f("src/deep/note.txt"))}`); await js("(anexos = [], desenhaAnexos())");
    // sang dự án khác thì file cũ không còn mở để lưu nhầm
    await js(`(() => { const p = $("pasta").title; mostraPasta("/elsewhere"); mostraPasta(p); })()`); got.đổi_dự_án = !(await count(area)) && (await js("arqAtual === null"));
  } finally { await js("(rascunhos.clear(), janelinhas.get('arquivos')?.fecha(), 1)"); for (const n of new Set(seen)) fs.rmSync(f(n), { recursive: true, force: true }); await sleep(300); }
  return [Object.values(got).every(Boolean), got];
});
await step("Terminal: shell thật đúng thư mục, đúng cỡ, Esc không đóng cửa sổ, đóng tab thì hết tiến trình", async () => {
  const dir = fs.realpathSync(path.join(work, "project")), W = '.janelinha.on[data-id="terminal"]', got = {};
  const screen = () => js(`(() => { const b = terms.get(termAtual)?.x.buffer.active; return b ? Array.from({ length: b.length }, (_, i) => b.getLine(i).translateToString(true)).join("\\n") : ""; })()`);
  const key = async (key, code, vk, modifiers = 0) => { for (const type of ["rawKeyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: vk, modifiers }); };
  const run = async (cmd, re, ms = 4000) => { await cdp("Input.insertText", { text: cmd }); await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" }); await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); return !!(await until(async () => re.test(await screen()), ms)); };
  await idle(); await key("`", "Backquote", 192, 2); await until(async () => /[$#%] ?$/m.test(await screen()));
  got.chạy_lệnh = await run("echo sum=$((40+2))", /^sum=42$/m); got.đúng_thư_mục = await run("pwd -P", new RegExp("^" + dir.slice(0, 40).replace(/[/.]/g, "\\$&"), "m"));
  const size = async () => js("[terms.get(termAtual).x.rows, terms.get(termAtual).x.cols].join(' ')");
  got.đúng_cỡ = await run("stty size", new RegExp("^" + (await size()) + "$", "m")); const old = await size(); await js(`(document.querySelector('${W}').style.width = "480px", 1)`); await sleep(400); got.đổi_cỡ = (await size()) !== old && (await run("stty size", new RegExp("^" + (await size()) + "$", "m")));
  got.sạch_biến = await run("env | grep -c '^VIVO_\\|^ELECTRON_'; echo done1", /^0\ndone1/m);
  await run("cat -v", /cat -v/); await key("Escape", "Escape", 27); await cdp("Input.insertText", { text: "z" }); got.esc_vào_shell = !!(await until(async () => /\^\[z|\^\[/.test(await screen()), 2000)) && (await count(W)) === 1; await key("c", "KeyC", 67, 2);
  got.xả_nhiều = await run("yes 0123456789 | head -c 4000000 | tail -c 5; echo flood-end", /flood-end\n(?!.*echo)[^]*[$#%]/, 15000);
  await run("printf '\\033]0;<img src=q onerror=window.HACKED=1>\\007'", /printf/); got.tên_tab_an_toàn = !!(await until(async () => (await text(W + " .term-abas")).includes("<img"), 2000)) && (await js("window.HACKED ?? null")) === null;
  await run("clear; echo to-claude", /^to-claude/m); await click(W + ' [data-a="manda"]'); got.đưa_vào_tin = await js(`entrada.value.includes("to-claude") && entrada.value.startsWith("From the terminal:")`); await js(`(entrada.value = "", ajustaAltura(), atualizaEnviar())`);
  // đang chạy việc: bấm × lần đầu chỉ hỏi; đóng cửa sổ thì shell vẫn sống
  await js("terms.get(termAtual).x.focus()"); await run("sleep 98765", /sleep 98765/); const alive = () => { try { return !!execFileSync("pgrep", ["-f", "sleep 98765"], { encoding: "utf8" }).trim(); } catch { return false; } };
  await until(alive, 2000); await js("(janelinhas.get('terminal').fecha(), 1)"); await sleep(350); got.đóng_cửa_sổ_vẫn_chạy = alive() && (await js("terms.size")) === 1; await js("abreTerminal()"); await until(() => count(W + " .xterm"));
  got.mở_lại_còn_chữ = /sleep 98765/.test(await screen()); await click(W + " [data-fecha]"); await sleep(300); got.hỏi_trước = alive() && /sleep is running/.test(await text("#banner")); await click(W + " [data-fecha]"); got.hết_tiến_trình = !!(await until(() => !alive(), 3000)) && (await js("terms.size")) === 0;
  return [Object.values(got).every(Boolean), got];
});
await step("Browser: mở trang trên máy, trang bị cô lập, ảnh và lỗi console đưa được vào tin", async () => {
  const W = '.janelinha.on[data-id="web"]', got = {}, hits = [], server = http.createServer((q, r) => { hits.push(q.url); r.setHeader("content-type", "text/html"); r.end(q.url === "/b" ? "<title>B</title>page b" : `<title>A</title><h1>page a</h1><a href="/b" target="_blank">b</a><script>console.error("boom <b>x</b>")</script>`); });
  const listen = (p) => new Promise((r) => server.listen(p, "127.0.0.1", r)); await listen(0); const port = server.address().port, base = `http://localhost:${port}`;
  const guest = (code) => js(`document.querySelector('${W} webview').executeJavaScript(${S(code)}, true).catch((e) => "ERR " + e.message)`), shows = (t) => until(async () => (await guest("document.body?.innerText ?? ''").catch(() => "")).includes(t), 5000);
  try {
    await idle(); await type(`/browser localhost:${port}`); await enter(); await until(() => count(W + " webview"), 3000); got.mở_trang = !!(await shows("page a"));
    got.cô_lập = (await guest("[typeof window.vivo, typeof require, typeof process, typeof module].join()")) === "undefined,undefined,undefined,undefined";
    got.không_quyền = (await guest("Notification.requestPermission()")) === "denied" && /NotAllowed|denied|NotFound/i.test(await guest("navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'camera on', (e) => e.name)"));
    got.đếm_lỗi = !!(await until(async () => /^1 error$/.test(await text(W + ' [data-a="erros"]')), 2000)); await click(W + ' [data-a="erros"]'); got.lỗi_vào_tin = await js(`entrada.value.includes("boom <b>x</b>") && entrada.value.includes(${S(base)})`); await js(`(entrada.value = "", ajustaAltura(), atualizaEnviar())`);
    await click(W + ' [data-a="foto"]'); got.ảnh = !!(await until(() => js(`anexos.length === 1 && anexos[0].mime === "image/png" && anexos[0].dados.length > 2000`), 3000)); await js("(anexos = [], desenhaAnexos())");
    await guest(`location.href = "file:///etc/hosts"`); await sleep(400); got.chặn_file = (await js(`document.querySelector('${W} webview').getURL()`)) === base + "/";
    await guest("document.querySelector('a').click()"); got.cửa_sổ_mới_mở_tại_chỗ = !!(await shows("page b")) && !(await js("document.querySelector('.janelinha[data-id=web] [data-a=volta]').disabled")); await click(W + ' [data-a="volta"]'); got.quay_lại = !!(await shows("page a"));
    // ⌘R trong trang chỉ tải lại trang đó, không tải lại cả app
    await js("(window.MARK = 1, document.querySelector('.janelinha[data-id=web] webview').focus(), 1)"); const before = hits.length; await js(`document.querySelector('${W} webview').sendInputEvent({ type: "keyDown", keyCode: "R", modifiers: ["meta"] })`); got.tải_lại_trang = !!(await until(() => hits.length > before, 3000)) && (await js("window.MARK")) === 1;
    // webview tự chế: hồ sơ khác hay file trên máy thì không gắn được
    got.chỉ_đúng_hồ_sơ = await js(`Promise.all([["persist:web", "file:///etc/hosts"], ["persist:other", ${S(base)}], ["", ${S(base)}]].map(([p, u]) => new Promise((ok) => { const w = document.createElement("webview"); if (p) w.setAttribute("partition", p); w.src = u; w.addEventListener("dom-ready", () => { w.remove(); ok(false); }); document.body.append(w); setTimeout(() => { w.remove(); ok(true); }, 900); }))).then((l) => l.every(Boolean))`);
    server.closeAllConnections(); await new Promise((r) => server.close(r)); await click(W + ' [data-a="recarrega"]'); got.báo_server_tắt = !!(await until(async () => /Nothing answers there/.test(await text(W + " .web-falha")), 3000)); await listen(port); await click(W + " .web-falha .btn"); got.thử_lại = !!(await until(async () => (await count(W + " .web-falha:not([hidden])")) === 0 && (await shows("page a")), 4000));
    got.địa_chỉ = await js(`JSON.stringify(["3000", "localhost:3000/x", "192.168.1.5:80", "example.com/a", "javascript:alert(1)", "file:///etc/hosts", "two words", "data:text/html,x"].map(enderecoWeb))`) === JSON.stringify(["http://localhost:3000/", "http://localhost:3000/x", "http://192.168.1.5/", "https://example.com/a", null, null, null, null]);
  } finally { await js("(janelinhas.get('web')?.fecha(), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every(Boolean), got];
});
await step("Files: giữ kiểu xuống dòng của dòng không sửa, ⌥↑ thuộc về khung soạn", async () => {
  const file = path.join(fs.realpathSync(path.join(work, "project")), "mixed.txt"), area = '.janelinha.on[data-id="arquivos"] textarea.mem-texto', got = {};
  const save = async (from, to) => { await js(`(() => { const a = document.querySelector(${S(area)}); a.value = a.value.replace(${S(from)}, ${S(to)}); a.oninput(); document.querySelector('.janelinha[data-id="arquivos"] [data-a="salva"]').click(); })()`); await until(() => js("rascunhos.size === 0"), 1500); return fs.readFileSync(file, "utf8"); };
  fs.writeFileSync(file, "a\r\nb\nc\r\nd\re\r\n");
  try {
    await js(`(abreArquivos(), abreArq("mixed.txt"))`); await until(() => count(area));
    const one = await save("b", "B"); got.sửa_một_dòng = one === "a\r\nB\nc\r\nd\re\r\n" || S(one); const two = await save("c", "c\nnew"); got.thêm_một_dòng = two === "a\r\nB\nc\r\nnew\r\nd\re\r\n" || S(two); const three = await save("a\n", ""); got.xóa_dòng_đầu = three === "B\nc\r\nnew\r\nd\re\r\n" || S(three);
    got.vừa_xóa_vừa_thêm = await js(`JSON.stringify([comQuebras("a\\r\\nB\\nc\\r\\nd", "B\\nc\\nnew\\nd"), comQuebras("a\\r\\nb\\r\\n", "a\\nx\\ny\\n"), comQuebras("", "a\\nb"), comQuebras("a\\r\\nb\\n", "")])`) === S(["B\nc\r\nnew\r\nd", "a\r\nx\r\ny\r\n", "a\nb", ""]);
    const up = (sel) => js(`(() => { const c = document.querySelector(${S(sel)}); c.focus(); const e = new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true, cancelable: true }); c.dispatchEvent(e); return e.defaultPrevented; })()`);
    got.phím_của_khung_soạn = !(await up(area)); got.ô_tin_vẫn_nhảy = await up("#entrada");
  } finally { await js("(rascunhos.clear(), janelinhas.get('arquivos')?.fecha(), 1)"); fs.rmSync(file, { force: true }); await sleep(300); }
  return [Object.values(got).every((v) => v === true), got];
});
await step("Cửa sổ nổi: kéo ngang trang web không kẹt, ⌘W đóng cái đang dùng, địa chỉ gõ sớm vẫn mở", async () => {
  const got = {}, server = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(`<body style="height:2000px">page ${q.url}`); }); await new Promise((r) => server.listen(0, "127.0.0.1", r)); const base = `http://localhost:${server.address().port}`;
  const mouse = (type, x, y, buttons = 1) => cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 }), on = (id) => count(`.janelinha.on[data-id="${id}"]`);
  try {
    await js(`(abreWeb("${base}/a"), vaiWeb("${base}/b"), 1)`).catch(() => {}); got.địa_chỉ_gõ_sớm = !!(await until(() => js(`document.querySelector("webview")?.getURL() === "${base}/b"`).catch(() => false), 3000));
    await js(`(abreTerminal(), 1)`); await until(() => js("terms.size === 1 && !!termAtual")); await sleep(500);
    await js(`(() => { Object.assign(janelinhas.get("web").el.style, { left: "10px", top: "10px", width: "640px", height: "480px" }); Object.assign(janelinhas.get("terminal").el.style, { left: "200px", top: "330px", width: "400px", height: "250px" }); })()`); await sleep(300);
    const at = await js(`(() => { const r = document.querySelector('.janelinha[data-id="terminal"] header').getBoundingClientRect(); return { x: r.x + 90, y: r.y + 15 }; })()`), top = () => js(`janelinhas.get("terminal").el.offsetTop`), old = await top();
    await mouse("mousePressed", at.x, at.y); for (let i = 1; i <= 10; i++) { await mouse("mouseMoved", at.x, at.y - 20 * i); await sleep(16); } await mouse("mouseReleased", at.x, at.y - 200, 0); await sleep(150);
    got.kéo_được = Math.abs(old - (await top()) - 200) < 5; got.thả_là_thôi = (await count(".movendo")) === 0 && (await js(`getComputedStyle(document.querySelector("webview")).pointerEvents`)) !== "none";
    await js(`(novoTerm(), 1)`); await until(() => js("terms.size === 2")); await sleep(500); const w = () => js("(terms.get(termAtual) && (terms.get(termAtual).avisado = true), fechaDaFrente(), 1)");
    await w(); got.đóng_một_tab = !!(await until(() => js("terms.size === 1"), 1500)) && (await on("terminal")) === 1; got.con_trỏ_ở_lại = await js(`!!document.activeElement.closest('[data-id="terminal"]')`); if (!got.con_trỏ_ở_lại) return [false, got]; await w(); got.tab_cuối_đóng_cửa_sổ = !!(await until(async () => !(await on("terminal")), 1500));
    await js(`(document.querySelector("webview").focus(), 1)`); await w(); got.đóng_trình_duyệt = !!(await until(async () => !(await on("web")), 1500));
    const menu = fs.readFileSync(path.join(process.cwd(), "src/menu.js"), "utf8"); got.menu = !/viewMenu|reload/i.test(menu.replace(/\/\/.*/g, "")) && /Command\+W"/.test(menu);
  } finally { await js("([...terms.keys()].forEach((i) => { vivo.termFecha(i); tiraTerm(i); }), janelinhas.get('web')?.fecha(), localStorage.removeItem('webUrl'), 1)"); server.closeAllConnections(); server.close(); await sleep(300); }
  return [Object.values(got).every(Boolean), got];
});
await step("Cửa sổ nổi luôn nằm trọn trong vùng chat, cả khi mở bảng bên phải, và vẫn nhớ cỡ cũ", async () => {
  const fits = () => js(`(() => { const a = document.querySelector('.janelinha.on[data-id="arquivos"]').getBoundingClientRect(), m = document.querySelector("main").getBoundingClientRect(); return { trái: a.left - m.left, phải: m.right - a.right, rộng: a.width }; })()`), got = {};
  await js("(alternaInfo(false), abreArquivos(), 1)"); await sleep(700); const a = await fits(); await js("alternaInfo(true)"); await sleep(1000); const b = await fits(); await js("alternaInfo(false)"); await sleep(1000); const c = await fits();
  got.lúc_đầu = a.trái >= 0 && a.phải >= 0; got.mở_bảng = b.trái >= 0 && b.phải >= 0 && b.rộng < a.rộng; got.nhớ_cỡ = c.rộng === a.rộng; await js("(janelinhas.get('arquivos').fecha(), 1)"); await sleep(300);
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
const screens = [["chính", "null", "#composer"], ["theme", 'abrePicker("claudinho")', "#cards .tc"], ["thư viện", 'abrePicker("biblioteca")', "#bibGrade > *"], ["của tôi", 'abrePicker("meus")', "#importar"], ["đóng picker", "fechaPicker()", "#composer"], ["phím tắt", "abreAtalhos()", "#creditosCaixa > *"], ["credits", "abreCreditos()", "#creditosCaixa > *"], ["đóng credits", "fechaCreditos()", "#composer"], ["mức dùng", "abreUso()", "body"], ["chi tiết", "alternaInfo(true)", "body.info-aberta"], ["thay đổi", "abreAlteracoes()", "body"], ["nhạc", "abrePlayer()", "body"], ["menu tròn", "abreRadial(500, 400)", "body"], ["đóng menu tròn", "fechaRadial()", "body"], ["tùy chỉnh", "abrePersonal()", "#personalCaixa > *"]];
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
await step("Không còn tiếng Bồ Đào Nha trên màn hình", async () => [leftovers.size === 0, leftovers.size ? [...leftovers.values()].slice(0, 15) : "sạch"]);
await step("App không ghi lỗi nào", async () => {
  // Font tải từ Google: mất mạng không phải lỗi của app
  // "ResizeObserver loop" là lời nhắc của Chromium: phần còn lại được vẽ ở khung hình sau
  const bad = fs.readFileSync(path.join(work, "app.log"), "utf8").split("\n").filter((l) => /^\[janela (error|caiu)|^\[janela\] (caiu|travou)|UnhandledPromise|Uncaught/.test(l) && !/fonts\.g(oogleapis|static)\.com|ResizeObserver loop/.test(l));
  return [!bad.length && !exceptions.length, [...bad, ...exceptions].slice(0, 5).map((l) => l.slice(0, 200)).join(" | ") || "sạch"];
});
console.log(failed ? `\n${failed} bước sai` : "\nMọi bước đều đúng");
ws.close(); process.exit(failed ? 1 : 0);
