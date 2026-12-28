# Hướng dẫn review

Thất bại ở dự án này nghĩa là: Claude chạy lệnh hoặc sửa file mà người dùng chưa cho phép, mất cuộc trò chuyện, lộ khóa API, nội dung lạ chạy thành mã trong cửa sổ.

## Mức rủi ro (theo thay đổi, không theo người viết; phân vân thì chọn mức cao hơn)

| Mức | Ví dụ | Cách review |
|---|---|---|
| Thấp | Docs, nội dung chữ, CSS, theme | CI xanh, tự lướt diff |
| Vừa | Tính năng, sửa bug thông thường | Thêm một lượt `/code-review medium` |
| Cao | Xin quyền (`canUseTool`, `permissao`, `responder`), gửi và nối cuộc trò chuyện (`turno`, `sessionId`), xóa và hoàn tác (`apagar`, `desfazer`), khóa API (`conta_salvar`, `query`), `preload.cjs`, CSP và `innerHTML`, mở link hay file, đóng gói, và chính bộ kiểm tra (`scripts/`, `.claude/`) | `/code-review high`, `/security-review`, kết quả `check.sh full`, và người đọc từng dòng |

## Luôn kiểm tra
- Đọc `LESSONS.md`. Dòng nào có cột "Khi sửa tới" khớp với diff thì xem lỗi cũ đó có quay lại không.

## Báo cáo
- Mở đầu bằng số lỗi tìm được. Không có thì nói thẳng là không có.
- Mỗi lỗi cần: file và dòng, tình huống cụ thể gây lỗi, hậu quả. Không đoán từ tên hàm.
- Xếp theo mức nghiêm trọng. Lỗi có sẵn từ trước thì ghi rõ là có sẵn.
- Cùng một loại lỗi thì gộp lại và liệt kê mọi chỗ bị.
- Tối đa 3 góp ý nhỏ. Bỏ qua style mà linter đã lo.
- Review lại thì chỉ xem phần vừa sửa, không nhắc lại lỗi đã báo.

## Bỏ qua
Lockfile, file sinh tự động, `dist/`, `src/renderer/wallpapers/magia-indice.js`, ảnh.
