---
name: verify
description: Dùng khi cần thấy thay đổi chạy đúng trên app Claudinho thật. Các trường hợp - vừa sửa giao diện, main.js, preload, luồng gửi tin, xin quyền, câu hỏi, danh sách trò chuyện, khóa API; sắp báo xong một thay đổi như vậy; được yêu cầu mở app, chụp màn hình hay tái hiện lỗi.
---

# Kiểm chứng trên app thật

Script mở app từ code hiện tại với home tạm, hồ sơ tạm, Keychain giả và một Claude Code giả (`claude-gia.mjs`). Không đụng cấu hình, cuộc trò chuyện hay hạn mức của người dùng. Đừng dùng `npm start` để thử: nó mở hồ sơ thật.

Mọi lệnh có dạng `bash .claude/skills/verify/verify.sh <lệnh>`:

| Lệnh | Việc |
|---|---|
| `all` | `up`, `smoke`, `down` liền một lượt (khoảng 20 giây) |
| `up` | Mở app với ba cuộc trò chuyện mẫu |
| `smoke` | Gửi tin, xin quyền, trả lời câu hỏi, xóa, khóa API, mở mọi màn hình; in ✓/✗ kèm giá trị thật |
| `eval "<js>"` | Chạy biểu thức trong cửa sổ, in kết quả. Hàm của trang là biến toàn cục: `abrePersonal()`, `abreUso()` |
| `shot <file.png>` | Chụp cửa sổ |
| `logs 80` | Log của app, và mọi thứ Claude giả nhận được |
| `down` | Tắt app, xóa thư mục tạm |

## Các bước
1. `up`, rồi `smoke`. Mỗi lần `smoke` cần một lần `up` mới, vì nó xóa một cuộc trò chuyện mẫu.
2. Thử đúng phần vừa sửa bằng `eval`, rồi `shot` và mở ảnh ra xem. `smoke` không thấy được chữ bị cắt hay lệch bố cục.
3. `down`. Mỗi lúc chỉ mở một app thử.

Tin nhắn mà Claude giả hiểu: `verify:permission`, `verify:question`, `verify:html`, `verify:browser [["open",{"url":"localhost:3000"}],["read",{}],["click",{"element":"Save","ref":"~Save"}]]` (gọi công cụ Browser của app, kết quả nằm trong log); tin khác thì nó lặp lại.

Báo lại: đã thử gì, kết quả thật, phần nào chưa kiểm chứng. Có dòng ✗ thì nêu ra, đừng sửa `smoke.mjs` cho qua; chỉ sửa nó khi hành vi mới là điều người dùng yêu cầu.

## Không kiểm chứng được ở đây
Claude Code thật (giao thức thật có thể đổi theo phiên bản), hộp chọn file, menu và phím toàn cục của macOS, âm thanh, thông báo, hoàn tác file, bản `.dmg`.
