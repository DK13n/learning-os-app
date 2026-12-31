# Đưa lớp online vào trang chính

Trang chính: `https://learningosapp.hoangduykien0312.workers.dev` (Worker `learningosapp`). Cloudflare tự dựng lại trang mỗi khi có thay đổi được đẩy lên GitHub.

Trang chính chỉ đổi khi làm bước 4 và 5. Đẩy code lên mà chưa làm bước 4 thì lớp online vẫn tắt, nhưng các thay đổi khác của app vẫn lên trang chính.

| | Hiện tại | Sau khi phát hành |
|---|---|---|
| Cấu hình | `wrangler.jsonc` | `worker/wrangler.production.jsonc` |
| Build command | `npm run build` | `npm run build:cloud` |
| Deploy command | `npx wrangler deploy` | `npx wrangler deploy -c worker/wrangler.production.jsonc` |
| Cơ sở dữ liệu | Không có | D1 `learningosapp`, tách khỏi bản thử |

Lớp trên trang thử không tự chuyển sang. Tạo lại lớp trên trang chính từ `course_plan.json`.

## Các bước

**1. Tạo cơ sở dữ liệu** (đã làm ngày 2026-12-30; không ảnh hưởng trang chính)

```powershell
npx wrangler d1 create learningosapp
```

Chép `database_id` vào `worker/wrangler.production.jsonc`, thay `CHUA_TAO`, rồi:

```powershell
npx wrangler d1 migrations apply learningosapp --remote -c worker/wrangler.production.jsonc
```

**2. Google Cloud** (chủ dự án)

1. **Clients**: mở client mà trang chính đang dùng (bắt đầu bằng `658526013261-mk356g8r`, khác client của trang thử). Ở **Authorized redirect URIs**, thêm `https://learningosapp.hoangduykien0312.workers.dev/api/drive/callback`.
2. Cũng ở client đó, tạo client secret mới và cất ở nơi an toàn. Không gửi vào chat, không đặt tên bắt đầu bằng `VITE_`.
3. **Audience**: trạng thái phải là **In production**. Ở trạng thái Testing, quyền Drive hết hạn sau 7 ngày.

**3. Chuẩn bị các khóa** (chủ dự án)

| Tên | Giá trị |
|---|---|
| `GOOGLE_CLIENT_SECRET` | Client secret vừa tạo |
| `GOOGLE_API_KEY` | API key trang chính đang dùng |
| `TOKEN_ENC_KEY` | Khóa ngẫu nhiên mới: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Mất khóa này thì chủ lớp phải kết nối lại Drive |
| `OWNER_EMAILS` | Gmail của những người được tạo lớp, cách nhau bằng dấu phẩy |

Worker chỉ có file tĩnh không nhận được khóa, nên các khóa này nhập ở bước 6.

**4. Đổi lệnh dựng** (chủ dự án): Cloudflare → Worker `learningosapp` → **Settings → Build**, đổi hai lệnh như bảng trên. Giữ nguyên các biến `VITE_*`.

**5. Đẩy code lên GitHub.** Cloudflare dựng và đưa bản mới lên. Nếu bước deploy báo thiếu quyền D1, thêm quyền D1 cho API token ở mục Build rồi chạy lại.

**6. Nhập bốn khóa** ở **Settings → Variables and Secrets**, loại **Secret**. Trong vài phút trước khi nhập xong, đăng nhập lớp online báo lỗi; lớp cũ vẫn chạy bình thường.

**7. Kiểm tra**

- [ ] Trên trình duyệt đã dùng app từ trước: các lớp cũ, tiến độ và phần đang chờ gửi còn nguyên. App có thể cần mở lại một, hai lần mới nhận bản mới.
- [ ] Lớp cũ đồng bộ được với Drive.
- [ ] Đăng nhập lớp online, tạo một lớp từ `course_plan.json`, đủ file.
- [ ] Tài khoản thứ hai vào lớp bằng link mời và nộp được bài.
- [ ] Trang `/privacy` có phần lớp học online.

## Mỗi lần có bảng dữ liệu mới

Khi `worker/migrations/` có file mới, chạy lệnh này **trước** khi đẩy code lên GitHub. Lệnh deploy không tự làm việc này, và code mới báo lỗi khi thiếu bảng.

```powershell
npx wrangler d1 migrations apply learningosapp --remote -c worker/wrangler.production.jsonc
```

Chờ áp dụng: `0007_notices.sql` (chuông thông báo). File này chỉ thêm bảng và cột, bản đang chạy không bị ảnh hưởng.

## Quay lại bản cũ

1. Cloudflare → Worker `learningosapp` → **Deployments**, chọn bản ngay trước khi phát hành → **Rollback**.
2. Đổi hai lệnh ở **Settings → Build** về như cũ. Nếu không, lần đẩy code sau sẽ đưa bản mới lên lại.
3. Xóa Cron Trigger ở **Settings → Triggers**.

Lớp cũ không bị ảnh hưởng. Dữ liệu lớp online vẫn nằm trong D1 và trên Drive, dùng lại được khi phát hành lại. Không xóa D1 hay các khóa.

## Đã thử trên máy (2026-12-30)

- Dùng bản đang chạy (dựng từ code đã commit), nâng cấp lên bản mới rồi quay lại bản cũ, trên cùng một hồ sơ Chrome: lớp, bài đã tải, kết quả chờ gửi và cài đặt đều còn nguyên; mở được bài học của lớp cũ.
- Quay lại bản cũ khi trên máy đã có lớp online: app vẫn mở, lớp cũ còn nguyên.
- Chưa nhập khóa: app và lớp cũ vẫn mở được.

Chưa thử được trên máy: đồng bộ lớp cũ với Drive thật trong bản mới, và nút Rollback của Cloudflare.
