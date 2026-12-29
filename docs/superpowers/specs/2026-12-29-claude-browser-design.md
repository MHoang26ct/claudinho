# Claude dùng tab Browser

Phần 2 trong 3 phần đã thống nhất: bảng tab → **Claude điều khiển Browser** → mỗi file một tab và xem Markdown.

## Vì sao
Claude sửa giao diện xong thì phải tự mở trang lên xem, bấm thử và đọc lỗi, thay vì nhờ người dùng chụp ảnh gửi vào. Không cần quyền điều khiển máy tính, không chiếm chuột.

**Hỏng nghĩa là:** Claude đọc hoặc bấm trên một trang mà người dùng chưa cho phép; chữ người dùng đang gõ bị ngắt hoặc rơi nhầm chỗ.

## Người dùng thấy gì
- Claude mở trang thì tab Browser hiện ra. Đang gõ dở trong một tab khác của bảng, hoặc đã đóng bảng trong khi trang còn mở, thì trang nằm phía sau, không giật tab.
- Trong lúc Claude dùng trang: khung trang có viền màu nhấn và dòng "Claude is using this page"; chỗ Claude vừa bấm nháy một vòng tròn. Hết lượt thì mất.
- Mỗi việc là một dòng trong cuộc trò chuyện như mọi công cụ khác: Opened page, Clicked, Typed…

### Quyền
| Trang | Claude được làm gì |
|---|---|
| Trên máy này: `localhost`, `*.localhost`, `127.x.x.x`, `[::1]`, `0.0.0.0` | Dùng tự do |
| Trang khác, kể cả máy trong mạng nhà (`192.168…`) | Hỏi một lần cho mỗi trang, bằng thẻ xin quyền sẵn có. Nhớ tới khi tắt app, không ghi ra đĩa |

- Hỏi **trước khi** tải, vì địa chỉ cũng có thể mang dữ liệu ra ngoài. Trang tự chuyển sang nơi khác thì lần đọc hay bấm kế tiếp sẽ hỏi lại.
- Từ chối thì Claude nhận câu trả lời là không, và không được tìm đường khác. Bấm Stop thì thẻ đang chờ biến mất và mọi việc còn xếp hàng dừng lại.
- Plan mode: được mở, đọc, chụp; không được bấm hay gõ.
- Nội dung trang đưa cho Claude luôn được ghi rõ là lời của trang, không phải của người dùng. Giá trị ô mật khẩu và ô thẻ không được đưa ra.

### Công cụ
`open` (địa chỉ, hoặc back / forward / reload), `read`, `click`, `type`, `key`, `scroll`, `screenshot`, `console`. Không có công cụ chạy JavaScript tùy ý.

## Cách làm
Đã thử ba cách trên một app Electron riêng:

1. **Thao tác ngay trong trang, ở một vùng JavaScript mà trang không thấy** (chọn). Con trỏ của người dùng không hề bị động tới: gõ 12 ký tự vào ô chat trong lúc Claude bấm và gõ 4 lần thì không mất ký tự nào. Chạy được cả khi tab ẩn hay cửa sổ thu nhỏ.
2. Giả chuột và phím thật (`Input.dispatch…`). Giống người thật hơn, nhưng mỗi cú bấm giật con trỏ khỏi ô chat (ngắt bộ gõ tiếng Việt), và **chữ Claude gõ rơi vào ô chat** nếu con trỏ đang ở đó.
3. Dùng Chrome của người dùng. Dính các tài khoản đang đăng nhập, và không phải Browser của app.

Cái giá của cách 1: trang nhận sự kiện có `isTrusted = false`, không có `:hover`, không kéo thả, không mở được bảng chọn ngày hay chọn file của hệ thống.

Ràng buộc:
- Quyền được xét trong main process ở **mỗi** lần gọi. Đoạn mã chạy trong trang tự so lại địa chỉ ngay trước khi làm, để trang chuyển đi giữa chừng cũng không lọt.
- Trước khi bấm: phần tử còn đó, không bị khóa, không bị thứ khác che. Mã phần tử không bao giờ dùng lại cho trang khác.
- Hộp thoại (`alert`, `confirm`) mở ra vì Claude bấm thì app tự trả lời: mặc định là Cancel, chỉ OK khi Claude nói rõ. Hộp thoại do người dùng tự bấm ra vẫn hiện bình thường.
- Tab ẩn thì trang vẫn được vẽ (trong suốt) khi Claude đang dùng, để chụp ảnh được.
- Không thêm kênh IPC hay gói npm.

## Không làm trong phần này
Nhiều tab trang web, đọc nội dung `iframe`, đổi cỡ màn hình giả điện thoại, xem các yêu cầu mạng, kéo thả, chọn file.

## Kiểm tra
`smoke.mjs` với Claude giả gọi công cụ qua đúng giao thức SDK: mở, đọc, gõ, bấm, chụp, đọc lỗi trên localhost; con trỏ và chữ trong ô chat còn nguyên; trang ngoài thì hỏi, từ chối thì không có yêu cầu mạng nào đi ra, cho phép thì lần sau không hỏi; trang tự chuyển sang nơi khác thì hỏi lại; plan mode không bấm được; chụp được khi bảng đóng. Rồi `check.sh full`, xem ảnh, `/code-review high` và `/security-review`.
