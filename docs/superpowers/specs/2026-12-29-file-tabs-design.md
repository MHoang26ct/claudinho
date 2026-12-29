# Mỗi file một tab, xem được file Office

Phần 3 trong 3 phần đã thống nhất: bảng tab → Claude điều khiển Browser → **mỗi file một tab**. Người dùng yêu cầu thêm: không chỉ Markdown, phải xem được `doc`, `docx`, `xls`, `xlsx`, `ppt`, `pptx` và các loại phổ biến khác.

## Vì sao
Claude hay tạo ra báo cáo, bảng tính, slide. Muốn xem thì đang phải mở Word hay Excel. Mục tiêu là bấm vào là xem được ngay cạnh cuộc trò chuyện, và Claude sửa file thì bản đang xem tự cập nhật.

**Hỏng nghĩa là:** một file lạ chạy được mã hay gọi ra mạng khi chỉ mở để xem; mất bản nháp đang sửa; người dùng tưởng đã thấy cả file trong khi nó bị cắt bớt.

## Người dùng thấy gì
- Tab **Files** chỉ còn cây thư mục và ô tìm. Bấm một file thì file mở ở tab riêng; đã mở rồi thì chuyển tới tab đó. Hai file trùng tên thì tab ghi thêm tên thư mục.
- Mở lại app thì các file đang mở quay lại. Đổi sang thư mục khác thì file của thư mục cũ đóng, quay về thì mở lại. Bản nháp chưa lưu giữ tới khi tắt app, như trước; tab có chấm tròn.
- File vừa xem vừa sửa được (Markdown, CSV, SVG) có nút **Preview | Edit**, mặc định là Preview. Đang có bản nháp thì mở ở Edit.
- Dưới mỗi file có Attach và Show in Finder; khi đang xem thì thêm Open (mở bằng app của macOS). Khung soạn không có Open: với script, mở nghĩa là chạy.
- Mục Outputs ở cột thông tin: bấm file nằm trong thư mục dự án thì mở tab, file ngoài thì mở bằng app của macOS như cũ.

| Loại | Hiện thế nào |
|---|---|
| Markdown | Trình bày theo giao diện app, có ảnh trong dự án, mục lục bấm được, link sang file khác mở tab |
| `doc(x)`, `ppt(x)`, `rtf`, `odt` | Cả tài liệu, tự co theo độ rộng bảng |
| `xls(x)`, `csv`, `tsv` | Bảng, mỗi sheet một nút. Quá 4.096 dòng mỗi sheet (CSV: 5.000) thì **nói rõ là chỉ hiện phần đầu**. File do script tạo mà công thức chưa được tính thì nói rõ là đang hiện 0 |
| `pdf` | Trình xem có sẵn của Electron: tìm, phóng to, chọn chữ |
| Ảnh, kể cả `heic`, `tiff`, `psd`; video, âm thanh | Xem, nghe tại chỗ |
| `ods`, `odp`, `pages`, `numbers`, `key` | Chỉ ảnh nhỏ của trang đầu lưu sẵn trong file, và nói rõ như vậy |
| Còn lại | File chữ thì mở khung soạn như trước; không phải chữ thì có nút Open |

File Office chỉ để xem. Sửa thì bấm Open.

## Cách làm
Đã cân nhắc:
1. **Nhờ Quick Look của macOS (`qlmanage -p -o`) xuất ra HTML** (chọn). Có sẵn, không cần mạng, đọc được cả định dạng cũ, 0,1 đến 0,2 giây mỗi file. Cái giá: dàn trang đơn giản hơn Word thật, bảng tính lớn bị cắt.
2. Thư viện npm (`docx-preview`, SheetJS…). Word đẹp hơn, nhưng không có thư viện nào đọc được `doc` và `ppt` cũ, và thêm vài gói lớn.
3. LibreOffice chuyển sang PDF. Giống bản gốc nhất, nhưng phải cài 800 MB và mất vài giây mỗi file.

Ràng buộc:
- **Trang do file sinh ra không được tin.** Nó nằm trong `iframe` có `sandbox="allow-same-origin"` (không script, không form, không cửa sổ mới) và theo CSP của app (không ảnh, không trang nào từ mạng). Đã thử trên Electron: `<script>`, `onerror`, `javascript:`, ảnh theo dõi và `meta refresh` đều bị chặn. Bấm link thì app xử lý: `http(s)` mở trình duyệt, trong Markdown thì đường dẫn tương đối mở tab.
- HTML viết trong Markdown được dựng lại chỉ từ các thẻ và thuộc tính cho phép. Ảnh trên mạng không tự tải, chỉ hiện thành link.
- **PDF chạy trong trình xem của Chromium**, nơi link có thể kéo cả cửa sổ app đi. Main process chặn mọi lần chuyển trang của cửa sổ, và hỏi trước khi mở link ngoài.
- Đuôi file có thể nói sai, nên xem cả nội dung: HTML mang tên `.xls`/`.doc` thì hiện trong cùng khung đó, RTF mang tên `.doc` thì đọc bằng `textutil`, còn lại là chữ thì mở khung soạn (`.dot` của Graphviz, `.pot` của gettext).
- CSV do app tự đọc: Quick Look đọc sai bảng mã cũ của Windows.
- Đọc file vẫn qua `dentro()`: không ra ngoài thư mục dự án, kể cả qua symlink.
- HTML đưa vào bằng `blob:` chứ không phải `srcdoc`: Quick Look viết CSS không có đơn vị, chỉ chạy ở chế độ quirks.
- Phím tắt của bảng vẫn chạy khi con trỏ đang ở trong PDF hay trang xem.
- Đang kéo độ rộng bảng thì `iframe` không được nhận chuột.
- Một kênh IPC mới (`arquivo_ver`), không thêm gói npm.

## Không làm trong phần này
Sửa file Office, tìm chữ trong trang xem, chạy thử file HTML, tô màu cú pháp, ghim hay kéo sắp xếp tab.

## Kiểm tra
`smoke.mjs` với file mẫu thật của từng loại: mở đúng nội dung, nhiều sheet, thông báo khi bị cắt, file hỏng, tên file lạ, Claude sửa file thì bản xem đổi theo và giữ chỗ đang cuộn, file độc không chạy gì, bản nháp còn khi chuyển Preview và Edit, đổi thư mục và mở lại app. Rồi `check.sh full`, xem ảnh sáng và tối, review.
