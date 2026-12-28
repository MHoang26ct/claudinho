// Ba cuộc trò chuyện mẫu, đúng dạng file mà Claude Code ghi. Tên và nội dung có HTML để thử việc chèn mã.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const work = process.argv[2], cwd = fs.realpathSync(path.join(work, "project"));
const dir = path.join(work, "claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"));
fs.mkdirSync(dir, { recursive: true });
const evil = '<img src=x onerror="window.HACKED=1">';
[["11111111-1111-4111-8111-111111111111", "keep me", "first answer"], ["22222222-2222-4222-8222-222222222222", "delete me", "second answer"], ["33333333-3333-4333-8333-333333333333", `look ${evil} evil`, `${evil} evil answer`]].forEach(([sessionId, q, a], i) => {
  const common = { isSidechain: false, userType: "external", cwd, sessionId, version: "2.1.999", gitBranch: "" }, t = (s) => new Date(Date.now() - (10 - i) * 3600e3 + s * 1000).toISOString();
  const u = crypto.randomUUID();
  const lines = [
    { ...common, parentUuid: null, type: "user", message: { role: "user", content: q }, uuid: u, timestamp: t(0) },
    { ...common, parentUuid: u, type: "assistant", message: { id: "msg_" + i, type: "message", role: "assistant", model: "claude-gia", content: [{ type: "text", text: a }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }, uuid: crypto.randomUUID(), timestamp: t(1) },
  ];
  fs.writeFileSync(path.join(dir, sessionId + ".jsonl"), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
});
