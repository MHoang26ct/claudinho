# Claudinho cho macOS

App Electron, JavaScript thuần, không build step: một giao diện khác cho Claude Code đã cài trên máy. Tách từ bản Windows của Lu1sR0; nhánh chính là `mac`.

## Lệnh
- `bash scripts/check.sh quick`: cú pháp, dây nối giữa preload và main process, chữ tiếng Bồ Đào Nha còn sót (hook tự chạy khi Claude dừng)
- `bash scripts/check.sh full`: thêm skill `verify`, mở app thật với Claude Code giả (giống CI). Luôn chạy trước khi báo xong.
- Sửa giao diện hoặc luồng gửi tin: dùng skill `verify` để thấy thay đổi trên app thật.

## Cách làm việc
- Báo "xong" thì kèm lệnh đã chạy và kết quả thật. Chưa kiểm tra được phần nào thì nói rõ.
- Sửa bug: thêm bước tái hiện lỗi vào `smoke.mjs` trước, sửa nguyên nhân gốc, rồi thêm một dòng vào `LESSONS.md`.
- Giữ thay đổi nhỏ, một mục đích. Không sửa lan sang code không liên quan.
- CI hỏng chỉ vì GitHub không cấp được máy macOS (job không chạy bước nào, báo "not acquired by Runner"): merge luôn, không hỏi lại, miễn là `check.sh full` đã qua trên máy với đúng commit đó. CI hỏng vì lý do khác thì sửa trước.
- Chỉ review khi nhánh đã xong và `check.sh full` đã qua. Chọn mức theo `REVIEW.md`, tối đa 2 vòng.

## Quy ước riêng
- Chữ người dùng thấy là tiếng Anh. Tên biến, kênh IPC, class CSS, khóa cấu hình và biến `VIVO_*` giữ tiếng Bồ Đào Nha: đổi tên là mất cấu hình đã lưu.
- Các script trong `index.html` dùng chung một phạm vi: tên ở mức ngoài cùng phải khác nhau giữa mọi file.
- Mỗi lúc chỉ mở một cửa sổ thử: nhiều bản Electron cùng chạy từng làm máy quá tải. Không gửi tin cho Claude thật khi thử, vì tốn hạn mức.
- PR mở vào `MHoang26ct/claudinho`, nhánh `mac`; không push hay mở PR sang repo gốc `Lu1sR0/claudinho`.
