# Bảng tab bên phải

Phần 1 trong 3 phần đã thống nhất: **bảng tab** → Claude điều khiển Browser → mỗi file một tab và xem Markdown. Tài liệu này chỉ nói về phần 1.

## Vì sao
Terminal, Usage, Files… đang mở thành cửa sổ nổi đè lên cuộc trò chuyện, trông thô và che chữ. Mục tiêu là gom chúng vào một bảng tab bên phải, quen tay với người đang dùng Claude Code.

**Hỏng nghĩa là:** mất shell, trang web hay bản nháp đang mở khi chuyển tab; khung chat bị ép đến mức khó đọc.

## Người dùng thấy gì

Đóng bảng tab, cột thông tin đang bật:

```
┌ chats ┐┌ Tên cuộc trò chuyện      ± ⌨ ▮▮▮ 🔇 [≡] [▯] ┐
│       ││                            │ Environment      │
│       ││   cuộc trò chuyện          │  This Mac        │
│       ││                            │  project  ~/…    │
│       ││                            │  branch          │
│       ││                            │  Memory        3 │
│       ││                            │ Context ›    68% │
│       ││                            │ Connectors › 4/5 │
│       ││   ┌ Message Claude ┐       │ Outputs          │
│       ││   └────────────────┘       │ Changes   +12 −3 │
```

Mở bảng tab, cột thông tin nhường chỗ:

```
┌ chats ┐┌ Tên…        ± ⌨ ▮▮▮ 🔇 [≡] ┐┌ ± Changes │ >_ Terminal ×│ +   ⤢ [▯] ┐
│       ││                            ┊│                                       │
│       ││   cuộc trò chuyện          ┊│   nội dung của tab đang chọn          │
│       ││                            ┊│                                       │
                                      └ kéo để đổi độ rộng
```

### Hai nút, một chỗ
- `[≡]` bật tắt cột thông tin, `[▯]` bật tắt bảng tab. Hai thứ dùng chung chỗ bên phải: mở cái này thì cái kia ẩn đi.
- Đóng bảng tab thì cột thông tin quay lại nếu trước đó đang bật.
- Đóng bảng tab không đóng các tab. Mở lại thì mọi thứ còn nguyên.

### Các tab
Nút `+` mở menu gồm bảy mục, mỗi mục chỉ có một tab. Mục đã mở thì chuyển tới tab đó. Bảng chưa có tab nào thì hiện luôn bảy mục này.

| Tab | Nội dung |
|---|---|
| Changes | Hai chế độ xem: **Uncommitted** (so với commit cuối, kèm PR) và **This conversation**. Bấm một file thì diff mở ngay bên dưới. Góp ý từng dòng và Send to Claude như hiện nay. |
| Browser | Như cửa sổ hiện nay |
| Files | Như cửa sổ hiện nay: cây thư mục và khung sửa. Bảng hẹp thì cây nằm trên, file nằm dưới. |
| Terminal | Như hiện nay, nhiều shell bên trong một tab. Đóng tab thì shell vẫn chạy. |
| Usage | Như hiện nay |
| Side chat | Như cửa sổ Side question hiện nay |
| Background tasks | Danh sách, bấm một việc thì chi tiết và kết quả mở ngay bên dưới, có nút Stop |

Plan và file hướng dẫn (CLAUDE.md, bộ nhớ) mở thành tab tạm: không có trong menu `+`, không mở lại ở lần chạy sau.

Nhiều tab quá thì hàng tab cuộn ngang, kèm nút `⌄` liệt kê các tab đang mở.

### Kích thước
- Rộng mặc định 560px, nhỏ nhất 360px, khung chat luôn còn ít nhất 420px. Độ rộng người dùng kéo được nhớ; cửa sổ hẹp thì bảng tạm co lại mà không ghi đè số đó.
- Không đủ chỗ thì danh sách trò chuyện bên trái tự ẩn, và hiện lại khi đóng bảng. Việc tự ẩn không ghi đè lựa chọn đã lưu của người dùng.
- Cửa sổ hẹp mà người dùng tự mở danh sách bên trái thì bảng tab đóng lại: cái mở sau được ưu tiên.
- `⤢` cho bảng phủ cả khung chat; bấm lần nữa để thu lại. Claude xin quyền hoặc hỏi thì bảng tự thu lại, để thẻ hỏi không bị che. App không nhớ trạng thái phủ này.

### Cột thông tin
Xếp lại theo Claude Code: các dòng phẳng, bỏ khung viền từng mục. Thứ tự là Environment (máy, thư mục, nhánh, Memory), Context, Connectors, Outputs, Changes. Background tasks và Plan chỉ hiện khi có. Bấm file trong Changes hoặc một việc nền thì mở tab tương ứng. Ba nút Files, Terminal, Browser ở đầu cột bỏ đi vì đã có menu `+`.

### Phím tắt

| Phím | Việc | Trước đây |
|---|---|---|
| ⌘J | Terminal; đang ở Terminal thì đóng bảng | Mở Details |
| ⇧⌘F | Files | ⇧⌘E, vẫn dùng được |
| ⇧⌘D | Changes | chưa có |
| ⌥⌘B | Bật tắt bảng tab | chưa có |
| ⇧⌘J | Bật tắt cột thông tin | ⌘J |
| ⌃\` , ⇧⌘P, ⌘; | Terminal, Browser, Side chat | giữ nguyên |
| ⌘W | Đóng shell hoặc tab đang dùng, rồi mới tới cửa sổ app | giữ nguyên |

Esc không đóng tab, để không mất chỗ khi đang gõ. Trong Terminal, Esc vẫn thuộc về shell.

### Lệnh `/`
`/files`, `/terminal`, `/browser`, `/btw`, `/diff`, `/tasks` mở tab tương ứng. `/diff` mở chế độ This conversation. `/memory` và `/status` mở cột thông tin.

### Cửa sổ nổi
Chỉ còn trình phát nhạc, giữ nguyên cách kéo và ghim. Danh sách việc của Claude (phía trên ô chat) khi tách ra sẽ thành tab tạm tên Steps, để không lẫn với tab Plan. Những cửa sổ đang ghim ở bản cũ được mở thành tab ở lần chạy đầu.

### Thanh trên
Dồn các biểu tượng sang phải; hiện chúng lơ lửng ở giữa. Dải vạch hoạt động đã bỏ.

## Cách làm

Đã cân nhắc:
1. **Thay khung cửa sổ nổi bằng tab, giữ nội dung bên trong** (chọn). Mọi cửa sổ đều đi qua một hàm `janelinha()`, nên phần lớn nội dung chuyển sang mà ít phải sửa.
2. Giữ cả hai kiểu, thêm nút gắn vào cạnh. Linh hoạt hơn, nhưng mỗi tính năng phải thử ở hai chế độ, và cửa sổ nổi chính là thứ đang muốn bỏ.
3. Mỗi tab là một trang riêng do main process quản lý. Tách biệt nhất, nhưng phải viết lại toàn bộ và thêm nhiều kênh IPC mà chưa được lợi gì.

Ràng buộc cho người làm:
- **Tab ẩn vẫn nằm trong trang.** Gỡ `<webview>` ra khỏi trang là tải lại. Đã thử trên app: ẩn bằng `visibility` hay `display: none` thì trang và chữ đang gõ còn nguyên, nhưng không chụp ảnh được.
- **Khung bên trong giữ độ rộng thật khi bảng đóng**, để trang web và terminal không bị ép về 0 rồi xếp lại chữ.
- **Tab chỉ dựng nội dung khi được xem lần đầu.** Mở app không tự chạy shell hay tải trang nếu bảng đang đóng.
- **Phần đang ẩn thì nghỉ:** hoạt hình và hẹn giờ của Usage, đo cỡ terminal. Ngược lại, đọc Git phải chạy khi cột thông tin *hoặc* tab Changes đang hiện; hiện nó chỉ xét cột thông tin.
- **Vẽ lại Changes hay Background tasks** không được làm mất mục đang mở, vị trí cuộn, góp ý đang gõ hay cú bấm chuột dở.
- **Kéo đổi độ rộng** phải tắt hoạt ảnh của lưới, và không để trang web nuốt sự kiện chuột (lỗi cũ, xem `LESSONS.md`).
- Trạng thái lưu trong `localStorage`: tab đang mở, tab đang chọn, bảng đóng hay mở, độ rộng. Các cửa sổ app dùng chung, bản ghi sau cùng thắng.
- Không thêm kênh IPC hay gói npm. Tên biến và class giữ tiếng Bồ Đào Nha, chữ trên màn hình là tiếng Anh.

## Không làm trong phần này
iOS Simulator, Remote Control, duyệt từ điện thoại, nút Create PR, kéo để sắp xếp tab, chia đôi bảng, tách tab ra cửa sổ riêng.

## Kiểm tra
Sửa các bước cũ của `smoke.mjs` đang tìm cửa sổ nổi, giữ nguyên điều chúng kiểm tra. Thêm các bước:
- Chuyển tab và đóng mở bảng: trang web không tải lại, chữ đang gõ trong trang còn, shell còn chạy, bản nháp còn.
- Cửa sổ 940×620: khung chat còn ít nhất 420px, danh sách trái tự ẩn rồi hiện lại, lựa chọn đã lưu không đổi.
- Mở lại app: đúng các tab cũ, không có tab tạm, bảng đang đóng thì không chạy shell nào.
- Cửa sổ ghim ở bản cũ thành tab.
- Bảng đang phủ khung chat mà Claude xin quyền: bảng thu lại, thẻ xin quyền hiện ra.
- Phím tắt trong bảng trên; ⌘W đóng đúng thứ tự.
- Changes: đang gõ góp ý mà Claude sửa file thì không mất chữ.

Rồi `check.sh full`, xem ảnh chụp sáng và tối ở hai cỡ cửa sổ, và `/code-review high` vì thay đổi đụng nhiều `innerHTML`.
