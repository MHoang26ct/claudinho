// Claude Code giả cho verify: nói đúng giao thức mà Agent SDK dùng, không gọi mạng, không tốn hạn mức.
// Mọi thứ app gửi tới được ghi vào $VERIFY_LOG, mỗi dòng một JSON, để smoke so lại.
import fs from "node:fs";
import crypto from "node:crypto";
import readline from "node:readline";

const args = process.argv.slice(2), arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : (args.find((a) => a.startsWith(n + "=")) || "").slice(n.length + 1) || null; };
const log = (o) => fs.appendFileSync(process.env.VERIFY_LOG, JSON.stringify({ pid: process.pid, ...o }) + "\n");
const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
if (args.includes("--version")) { console.log("2.1.999 (Claude Code)"); process.exit(0); }
// claude --desktop --resume <id>: như bản thật, chỉ chạy khi có terminal, rồi in một dòng và thoát
if (args.includes("--desktop")) {
  log({ kind: "desktop", resume: arg("--resume"), tty: !!process.stdout.isTTY, cwd: process.cwd(), key: process.env.ANTHROPIC_API_KEY || null });
  if (!process.stdout.isTTY || arg("--resume").startsWith("3333")) { console.log(process.stdout.isTTY ? "--desktop requires signing in with a Claude account." : "--desktop opens the Claude Desktop app and can't run non-interactively"); process.exit(1); }
  console.log(`Opening session ${arg("--resume")} in Claude Desktop`); process.exit(0);
}
const session = arg("--resume") || arg("--session-id") || crypto.randomUUID();
log({ kind: "start", resume: arg("--resume"), mode: arg("--permission-mode"), model: arg("--model"), effort: arg("--effort"), settings: arg("--settings"), allowed: arg("--allowedTools"), wait: process.env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS ?? null, cwd: process.cwd(), key: process.env.ANTHROPIC_API_KEY || null });

// Tên model bịa ra để biết app lấy từ đây chứ không ghi sẵn. "overflow" là model cũ, Claude Code xếp vào "More models".
// Có file <VERIFY_LOG>.novo thì coi như Claude Code vừa cập nhật và có thêm model.
const LEVELS = ["low", "medium", "high", "xhigh", "max"];
const model = (value, resolvedModel, displayName, description, levels = LEVELS, more = {}) => ({ value, resolvedModel, displayName, description, ...(levels.length ? { supportsEffort: true, supportedEffortLevels: levels } : {}), ...more });
const models = [
  model("default", "claude-opus-9-1", "Default (recommended)", "Opus 9.1 · For complex work"),
  model("opus", "claude-opus-9-1", "Opus 9.1", "For complex work"),
  model("haiku", "claude-haiku-9", "Haiku 9", "Fastest for quick answers"),
  ...(fs.existsSync(process.env.VERIFY_LOG + ".novo") ? [model("sonnet", "claude-sonnet-9-9", "Sonnet 9.9", "Just released")] : []),
  model("claude-opus-8", "claude-opus-8", "Opus 8", "For complex work", ["low", "medium", "high", "max"], { overflow: true }),
  model("claude-haiku-7", "claude-haiku-7", "Haiku 7", "Fastest for quick answers", [], { overflow: true }),
];
// File <VERIFY_LOG>.padrao: cài đặt Claude Code của người dùng đã chọn sẵn Opus 8, dòng "default" thì vẫn ghi Opus 9.1 như bản thật
const chosen = fs.existsSync(process.env.VERIFY_LOG + ".padrao");
let background = false, endReply = null, turns = 0, stopTask = null;
// Những lệnh bản thật từ chối khi chạy qua SDK
const REFUSED = /^\/(btw|resume|diff|rewind|branch|plan|copy|help|desktop|tasks|memory)\b/;

const waiting = new Map();
const ask = (tool_name, input) => new Promise((resolve) => {
  const request_id = crypto.randomUUID();
  waiting.set(request_id, resolve);
  log({ kind: "asked", tool: tool_name });
  out({ type: "control_request", request_id, request: { subtype: "can_use_tool", tool_name, input, tool_use_id: "toolu_" + request_id, permission_suggestions: [] } });
});
// Gọi một công cụ của app (MCP server nằm trong app), đúng đường mà Claude Code thật dùng
const mcp = (server_name, method, params = {}) => new Promise((resolve) => {
  const request_id = crypto.randomUUID();
  waiting.set(request_id, (r) => resolve(r?.mcp_response?.result ?? { error: r?.mcp_response?.error }));
  out({ type: "control_request", request_id, request: { subtype: "mcp_message", server_name, message: { jsonrpc: "2.0", id: request_id, method, params } } });
});
let pageText = ""; // trang đọc được lần gần nhất: ref "~Save" nghĩa là ref của dòng có chữ đó
const base = () => ({ session_id: session, uuid: crypto.randomUUID(), parent_tool_use_id: null });
function say(text) {
  const ev = (event) => out({ type: "stream_event", event, ...base() });
  ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
  for (const part of text.match(/[\s\S]{1,12}/g)) ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: part } });
  ev({ type: "content_block_stop", index: 0 });
  out({ type: "assistant", message: { id: "msg_" + crypto.randomUUID(), type: "message", role: "assistant", model: "claude-gia", content: [{ type: "text", text }], usage: { input_tokens: 10, output_tokens: 5 } }, ...base() });
}
async function turn(text) {
  log({ kind: "message", text, session }); turns++;
  out({ type: "system", subtype: "init", cwd: process.cwd(), model: "claude-gia", permissionMode: arg("--permission-mode") || "default", tools: [], mcp_servers: [], slash_commands: [], apiKeySource: "none", output_style: "default", skills: [], plugins: [], claude_code_version: "2.1.999", ...base() });
  if (text.startsWith("verify:permission")) {
    const r = text.endsWith("long") ? await ask("Workflow", { script: "x".repeat(8000) + "END" }) : await ask("Bash", { command: "rm -rf /tmp/verify-khong-co-that" });
    log({ kind: "decision", text, behavior: r?.behavior });
    say(`decision: ${r?.behavior}`);
  } else if (text.startsWith("verify:question")) {
    const r = await ask("AskUserQuestion", { questions: [{ question: "Which one?", header: "Pick", multiSelect: false, options: [{ label: "Alpha", description: "first" }, { label: "Beta", description: "second" }] }] });
    log({ kind: "answer", behavior: r?.behavior, answers: r?.updatedInput?.answers });
    say("thanks");
  } else if (text.startsWith("verify:html")) say('**bold** <img src=x onerror="window.HACKED=1"> done');
  else if (REFUSED.test(text)) say(`${text.split(" ")[0]} isn't available in this environment.`);
  else if (text.startsWith("verify:hang")) return;
  else if (text.startsWith("verify:task")) { // một lệnh chạy nền, sống tới khi app bảo dừng
    const task = (subtype, o) => out({ type: "system", subtype, task_id: "task1", ...o, ...base() }), output_file = process.env.VERIFY_LOG + ".output";
    fs.writeFileSync(output_file, "line of output <b>x</b>\n");
    task("task_started", { description: "Watch <b>tests</b>", is_backgrounded: true, task_type: "local_bash" });
    out({ type: "system", subtype: "task_started", task_id: "quiet", description: "ambient thing", ambient: true, skip_transcript: true, task_type: "monitor", ...base() });
    // một agent xong rồi được gọi chạy lại, cùng id
    const again = (subtype, o) => out({ type: "system", subtype, task_id: "again", ...o, ...base() }), start = { description: "Resumed agent", task_type: "local_agent" };
    again("task_started", start); again("task_notification", { status: "completed", output_file: "", summary: "x" }); again("task_started", start);
    await new Promise((r) => (stopTask = r));
    task("task_updated", { patch: { status: "killed" } }); task("task_notification", { status: "stopped", output_file, summary: "Stopped by the user" }); say("task over");
  } else if (text.startsWith("verify:browser ")) { // verify:browser [["open",{"url":"…"}],["read",{}]]
    const server = "claudinho-browser";
    const hello = await mcp(server, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "gia", version: "1" } }), { tools } = await mcp(server, "tools/list");
    log({ kind: "tools", names: tools?.map((t) => t.name), instructions: hello?.instructions });
    const call = async ([name, args]) => {
      if (name === "mode") { out({ type: "system", subtype: "status", status: null, permissionMode: args.mode, ...base() }); log({ kind: "browser", tool: name, args, text: "", error: false, image: 0 }); return; } // Claude Code báo nó vừa đổi chế độ
      if (args.ref?.startsWith("~")) args.ref = pageText.split("\n").find((l) => l.startsWith("[") && l.includes(args.ref.slice(1)))?.match(/^\[(\S+)\]/)[1] || "e0_0";
      const id = "toolu_" + crypto.randomUUID();
      out({ type: "assistant", message: { id: "msg_" + crypto.randomUUID(), type: "message", role: "assistant", model: "claude-gia", content: [{ type: "tool_use", id, name: `mcp__${server}__${name}`, input: args }], usage: { input_tokens: 1, output_tokens: 1 } }, ...base() });
      const r = await mcp(server, "tools/call", { name, arguments: args }), t = (r?.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n"), img = r?.content?.find((c) => c.type === "image");
      if (name === "read" && !r.isError) pageText = t;
      if (img) fs.writeFileSync(process.env.VERIFY_LOG + ".png", Buffer.from(img.data, "base64"));
      log({ kind: "browser", tool: name, args, text: t || JSON.stringify(r), error: !!r?.isError, image: img ? img.data.length : 0 });
      out({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, is_error: !!r?.isError, content: t || "ok" }] }, ...base() });
    };
    for (const item of JSON.parse(text.slice(15))) await Promise.all((Array.isArray(item[0]) ? item : [item]).map(call)); // một mục là danh sách thì gọi cùng lúc
    say("browsed");
  } else if (text.startsWith("verify:plan")) {
    const id = "toolu_" + crypto.randomUUID();
    out({ type: "assistant", message: { id: "msg_" + crypto.randomUUID(), type: "message", role: "assistant", model: "claude-gia", content: [{ type: "tool_use", id, name: "ExitPlanMode", input: { plan: '# Ship it\n\n- first <img src=x onerror="window.HACKED=1">', planFilePath: "/nowhere/plan.md" } }], usage: { input_tokens: 1, output_tokens: 1 } }, ...base() });
    out({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] }, ...base() }); say("planned");
  }
  else if (text.startsWith("verify:background")) { // trả lời xong nhưng workflow còn chạy nền: không bao giờ báo "idle"
    background = true; out({ type: "system", subtype: "session_state_changed", state: "running", ...base() }); say("working in the background");
    if (text.endsWith("replying")) await new Promise((r) => (endReply = r)); // còn đang trả lời cho tới khi bị ngắt
  }
  else say(`echo ${text}`);
  out({ type: "result", subtype: "success", is_error: false, duration_ms: 5, duration_api_ms: 5, num_turns: 1, result: "ok", total_cost_usd: 0, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: {}, permission_denials: [], ...base() });
}

const answers = {
  initialize: { commands: [{ name: "compact", description: "Compact the conversation", argumentHint: "" }, { name: "fast", description: "Toggle fast mode", argumentHint: "[on|off]" }, { name: "export", description: "Export of this project", argumentHint: "" }], agents: [], output_style: "default", available_output_styles: ["default"], models, account: {}, pid: process.pid },
  get_settings: { applied: { model: chosen ? "claude-opus-8" : "claude-opus-9-1", effort: "medium", ultracode: false, ultracodeAvailable: !chosen } },
  mcp_status: { mcpServers: [{ name: "claudinho", status: "connected" }] },
  get_context_usage: { totalTokens: 21000, maxTokens: 200000, percentage: 10.5, model: "claude-gia", categories: [{ name: "Messages", tokens: 21000, color: "blue" }], memoryFiles: fs.existsSync("CLAUDE.md") ? [{ path: process.cwd() + "/CLAUDE.md", type: "Project", tokens: 42 }] : [] },
  get_usage: { subscription_type: "pro", rate_limits_available: true, rate_limits: { five_hour: { utilization: 42, resets_at: new Date(Date.now() + 5400e3).toISOString() }, seven_day: { utilization: 17, resets_at: new Date(Date.now() + 3 * 864e5).toISOString() } }, session: { total_cost_usd: 0, total_lines_added: 0, total_lines_removed: 0, total_api_duration_ms: 0 } },
};
let busy = Promise.resolve();
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (m.type === "control_request") {
    if (!["initialize", "mcp_message"].includes(m.request.subtype)) log({ kind: "control", subtype: m.request.subtype, ...(m.request.question ? { question: m.request.question, history: m.request.history || [] } : {}) });
    if (m.request.subtype === "side_question") {
      // "orphan": lượt đang chạy kết thúc trước khi kịp trả lời, nên câu hỏi không bao giờ có hồi âm từ tiến trình này
      if (m.request.question.includes("orphan") && turns) return;
      out({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: { response: `side: **${m.request.question}** <img src=x onerror="window.HACKED=1">`, synthetic: false } } });
      return;
    }
    out({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response: answers[m.request.subtype] || {} } });
    if (m.request.subtype === "stop_task" && m.request.task_id === "task1") stopTask?.();
    if (m.request.subtype === "interrupt") endReply?.();
    // như bản thật: bị ngắt lúc đang trả lời thì báo kết quả lỗi rồi thoát với mã 1. Có việc chạy nền thì không thoát, để thử app tự tắt nó
    if (m.request.subtype === "interrupt" && !background) process.stdout.write(JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, duration_ms: 5, duration_api_ms: 5, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: {}, permission_denials: [], errors: [], ...base() }) + "\n", () => process.exit(1));
  } else if (m.type === "control_response") {
    waiting.get(m.response.request_id)?.(m.response.response); waiting.delete(m.response.request_id);
  } else if (m.type === "user") {
    const c = m.message.content, text = typeof c === "string" ? c : c.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    busy = busy.then(() => turn(text));
  }
}).on("close", () => busy.then(() => process.exit(0)));
