# Lỗi đã lọt và cách chặn

Soát lần tới: 2027-01-28

Mỗi lỗi một dòng. "Khi sửa tới" ghi thứ nhìn diff là nhận ra được: đường dẫn, tên bảng, tên hàm. Khi review chỉ cần xem các dòng khớp với diff.
Lỗi lặp lại lần hai thì chuyển thành lint rule hoặc test, đừng chỉ ghi thêm.

| Ngày | Khi sửa tới | Lỗi đã lọt | Bước đáng lẽ phải bắt | Đã chặn bằng (test/lint/quy tắc) |
|---|---|---|---|---|
| 2026-12-28 | `historico`, `mensagens`, `getSessionMessages` trong `main.js` | Mở cuộc trò chuyện cũ chỉ thấy phần sau lần nén ngữ cảnh cuối; lệnh `/…` và tin mở đầu bằng đoạn dán cũng mất | Thử với cuộc trò chuyện dài, có thật | `smoke.mjs`: "Cuộc trò chuyện đã bị nén…" |
| 2026-12-28 | `forcaModo`, `VIS.cores`, `--composer` | Chọn kính sáng chỉ đổi màu chữ, kính vẫn đen | Chụp cả hai chế độ sáng và tối | `smoke.mjs`: "Kính sáng hay tối…" |
| 2026-12-28 | `animation` trên phần tử chứa `.glass` | `fill: both` giữ hoạt ảnh mãi, nên kính bên trong không làm mờ được hình nền | Nhìn ảnh chụp trên hình nền | `smoke.mjs`: "Kính sáng hay tối…" |
| 2026-12-28 | `#banner`, `.composer-base` | Thông báo nằm sau bảng Customize; nút gửi lòi ra ngoài ở cửa sổ 940×620 | Thử ở cửa sổ nhỏ nhất | `smoke.mjs`: "Thông báo nằm trên…" |
| 2026-12-28 | `safeStorage` | Chỉ mở Customize đã đụng Keychain; bản đóng gói đứng im chờ hộp thoại của macOS | Mở thử bản đóng gói | Chưa có test: app thử dùng Keychain giả. Chỉ gọi `safeStorage` khi lưu hoặc dùng khóa |
| 2026-12-28 | `feImage`, `lente` trong `vidro.js` | Ảnh vẽ trong bộ lọc bị vẽ lại mỗi khung hình: 118 còn 43 khung hình/giây | Đo tốc độ khi mọi phần đều bật kính | Chưa có test: ánh viền để ở `background`, ngoài bộ lọc |
| 2026-12-28 | `mensagens` trong `main.js`, `readFile` ở main process | Đọc cả file lịch sử một lượt làm mọi cửa sổ khựng tới 0,4 giây khi tìm kiếm | Đo với file lịch sử lớn | Chưa có test: đọc từng đoạn bằng `createReadStream`, chỉ cắt ở `\n` |
| 2026-12-28 | `out.push({ papel: "eu"` trong `historico` | Tin xếp hàng chỉ có ghi chú nội bộ hiện thành bong bóng trống | Review | `smoke.mjs`: "Cuộc trò chuyện đã bị nén…" |
| 2026-12-28 | `semVidro`, `VIDRO_PARTES` trong `vidro.js` | Tắt kính làm menu và thẻ xin quyền trong suốt, chữ chồng lên nhau | Review | `smoke.mjs`: "Tắt kính thì…" |
| 2026-12-28 | Màu ghi cứng trong `app.css`, `.personal-caixa`, `.escolha-pop`, `::picker(select)` | Chọn Light mà Customize, Credits, các menu chọn vẫn đen; menu xổ xuống chữ sáng trên nền trắng; không có hình nền thì Light không có tác dụng | Mở từng bảng ở cả hai chế độ | `smoke.mjs`: "Chọn sáng hay tối thì mọi bảng…". Trong bảng đặc chỉ dùng biến (`--ui`, `--campo`, `--line`…) |
| 2026-12-28 | `<select id="modelo">` trong `index.html`, `MODELOS` trong `app.js`, tên model `claude-…` ghi cứng | Danh sách model ghi sẵn trong code nên Claude Code có model mới mà app vẫn hiện model cũ | Hỏi Claude Code (`supportedModels`) thay vì chép tên | `smoke.mjs`: "Model lấy từ Claude Code…", "Model đã lưu từ bản trước…" |
| 2026-12-28 | `ipcMain.handle("parar"` trong `main.js` | Claude trả lời xong nhưng còn việc chạy nền thì nút Stop không dừng được | Thử Stop sau khi có `result` | `smoke.mjs`: "Nút Stop dừng được việc còn chạy nền…" |
| 2026-12-28 | `query({` chỉ để hỏi thông tin (`modelos` trong `main.js`) | Mở menu model là chạy hook SessionStart của người dùng | Review | `smoke.mjs`: "Default ghi đúng model…". Hỏi mà không gửi tin thì tắt hook (`disableAllHooks`) |
| 2026-12-28 | Dòng `default` của `supportedModels` | Default ghi sai model khi cài đặt Claude Code đã chọn sẵn model khác | Review | `smoke.mjs`: "Default ghi đúng model…". Model thật nằm ở `getSettings().applied` |
| 2026-12-28 | `j.sessionId =` trong `main.js`, `desligaUltracode` | Nhân bản cuộc khác thì Ultracode vẫn bật | Review | `smoke.mjs`: "Nhân bản cuộc khác…" |
| 2026-12-28 | `.slice(` trong `permissao` của `app.js` | Thẻ xin quyền cắt nội dung dài mà không báo | Review | `smoke.mjs`: "Thẻ xin quyền hiện đủ…" |
| 2026-12-28 | `catch (err)` trong `turno` của `main.js`, `case "fim"` trong `app.js` | Bấm Stop lúc Claude đang trả lời thì hiện hai dòng lỗi đỏ | Thử với Claude Code thật | `smoke.mjs`: "Bấm Stop lúc Claude đang trả lời…". Bị ngắt thì Claude Code báo lỗi rồi thoát mã 1: xem `parando` trước khi báo lỗi |
| 2026-12-28 | `envia` trong `app.js`, lệnh `/…` gửi thẳng cho Claude Code | `/btw`, `/diff`, `/resume`… bị trả lời "isn't available in this environment": chạy qua SDK thì Claude Code từ chối các lệnh cần terminal | So từng lệnh với Claude Code thật | `smoke.mjs`: "/btw hỏi phụ…", "Lệnh / mà app đã có…" |
| 2026-12-28 | `await espera; })()` trong `main.js` (lặp lại lỗi hook ở `modelos`) | Gõ `/`, mở Details, xem mức dùng hay hoàn tác cũng chạy hook SessionStart của người dùng | Review | `static-check.mjs wiring`: query chỉ để hỏi phải có `disableAllHooks` |
| 2026-12-28 | `claudinho` tạo phiên qua SDK, `titulosDoApp` | Phiên tạo ở đây không hiện trong app Claude: app đó chỉ liệt kê phiên có trong sổ riêng của nó | Mở app Claude sau khi tạo phiên | `smoke.mjs`: "Open in Claude…". Chỉ `claude --desktop --resume` (cần terminal) mới đưa phiên sang được |
| 2026-12-28 | `ACOES_LOCAIS` trong `app.js`, `abreBtw` | Lệnh `/` của app nuốt chữ gõ thêm, giành tên lệnh của dự án, `/rewind` chọn nhầm tin cũ hơn, `/branch` bỏ phần sau câu trả lời cuối | Review | `smoke.mjs`: "Lệnh / của app không nuốt chữ…" |
| 2026-12-28 | `atualizaMudancas`, `desenhaInfo`, `abreMemoria`, `j.memoria` | Bảng bên phải: hai lần đọc Git chồng nhau gọi nhau mãi, vẽ lại giữa lúc nhấn chuột làm mất cú bấm, bản nháp cũ đè file mới, góp ý theo sang dự án khác | Review | `smoke.mjs`: "Bảng bên phải: không đọc Git lặp mãi…" |
| 2026-12-28 | `node-pty` trong `package.json` | Gói npm của `node-pty` để `spawn-helper` thiếu quyền chạy: mở terminal báo "posix_spawnp failed" | Đọc gói trước khi thêm | `postinstall` cấp quyền; `smoke.mjs`: "Terminal: shell thật…" |
| 2026-12-28 | `janelinha`, `cabeNaTela` trong `os.js` | Mở bảng bên phải thì cửa sổ nổi rộng bị che mất nút đóng | Chụp ảnh app khi bảng đang mở | `smoke.mjs`: "Cửa sổ nổi luôn nằm trọn trong vùng chat…" |
| 2026-12-28 | `menu.js`, cửa sổ Terminal và Files | Menu mặc định của Electron có Reload (⌘R) và Close (⌘W): bấm nhầm là mất mọi shell và bản nháp | Thêm trạng thái sống trong trang thì soát lại menu và phím tắt có sẵn | `smoke.mjs`: "Cửa sổ nổi: kéo ngang trang web…" |
| 2026-12-28 | `<webview>` trong `web.js` | Trang web nuốt sự kiện chuột khi kéo nhanh cửa sổ khác ngang qua; gọi `loadURL` trước `dom-ready` thì ném lỗi ngay, `.catch` không đỡ được | Thử bằng chuột thật (CDP), không gọi thẳng hàm | như trên |
| 2026-12-28 | `montaEditor` trong `arquivos.js` | Lưu file trộn CRLF và LF làm đổi kiểu xuống dòng của cả file | So từng byte sau khi lưu | `smoke.mjs`: "Files: giữ kiểu xuống dòng…" |
