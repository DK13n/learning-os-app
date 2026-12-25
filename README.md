# Learning OS

Ứng dụng web mở lớp học lưu trên Google Drive thành lộ trình theo tuần, bài học tương tác, kho bài tập và biểu đồ tiến độ. App chạy trên điện thoại và máy tính, cài được như ứng dụng, học được khi mất mạng và không cần máy chủ riêng.

- **Bài học** là các file JSON trong một thư mục Google Drive, do một agent AI có kết nối Google Workspace soạn.
- **Tiến độ** được ghi lại vào chính thư mục đó, nhiều học viên dùng chung một lớp được.
- **Công cụ học**: từ điển, dịch, đọc thành tiếng, luyện nói và gia sư AI (dùng khóa Gemini, OpenAI hoặc Claude của bạn).

| Bạn là | Đọc phần |
|---|---|
| Học viên | [Học với một lớp có sẵn](#học-với-một-lớp-có-sẵn) |
| Chủ lớp | [Tạo và chia sẻ lớp học](#tạo-và-chia-sẻ-lớp-học) |
| Người muốn tự chạy app | [Tự deploy](#tự-deploy) |

## Học với một lớp có sẵn

1. Mở link mời chủ lớp gửi, dạng `https://dia-chi-app/?addFolder=ID_THU_MUC`. Bạn cũng có thể bấm **Thêm lớp học** rồi dán link thư mục Drive.
2. Học ngay, không cần đăng nhập. Tiến độ lúc này chỉ lưu trên máy bạn.
3. Muốn lưu tiến độ lên lớp và nhận email nhắc bài: bấm **Lưu tiến độ lên lớp**, đăng nhập Google rồi chọn file `learner_progress.json` trong cửa sổ hiện ra.

Phiên Google kéo dài khoảng một giờ. Khi hết hạn, bạn vẫn học bình thường; bấm **Kết nối lại** để gửi phần tiến độ đang chờ.

Để cài app: trên Android hoặc máy tính, chọn **Cài đặt ứng dụng** trong menu trình duyệt; trên iPhone, chọn **Chia sẻ** rồi **Thêm vào MH chính**.

> **Quyền riêng tư:** khi đồng bộ, Gmail, tên và kết quả học của bạn nằm trong file tiến độ của lớp. Ai mở được file đó đều xem được. Chi tiết ở trang `/privacy` của app.

## Tạo và chia sẻ lớp học

### 1. Tạo nội dung bằng agent

Skill dành cho agent sẽ nằm trong thư mục `skills/` của repo này. **Phần này đang được bổ sung.**

Agent cần tạo thư mục Drive có cấu trúc sau:

```text
Tên lớp/
├── 00_Project_Manifest.json
├── 00_Registry_Index.json
├── 01_Weekly_Plans/
├── 02_Lessons/
├── 03_Visual_Exercises/
└── 04_Logs/
    └── learner_progress.json
```

Định dạng chính xác ở [docs/JSON_SCHEMAS.md](docs/JSON_SCHEMAS.md), schema kiểm tra ở [schemas/](schemas/) và hai lớp mẫu ở [fixtures/](fixtures/).

### 2. Chia sẻ trên Drive

| Mục | Quyền "Bất kỳ ai có đường liên kết" |
|---|---|
| Thư mục lớp | **Người xem** |
| `04_Logs/learner_progress.json` | **Người chỉnh sửa** |

> **Rủi ro cần biết:** ai có link lớp cũng tìm được file tiến độ, xem được Gmail của mọi học viên và sửa hoặc xóa dữ liệu. Nếu file bị hỏng, khôi phục bằng lịch sử phiên bản trên Drive. Với lớp có người lạ, hãy để file ở chế độ hạn chế và chỉ thêm Gmail của từng học viên làm Người chỉnh sửa.

### 3. Mời học viên

Gửi link `https://dia-chi-app/?addFolder=ID_THU_MUC`. `ID_THU_MUC` là phần sau `/folders/` trong link Drive, không lấy phần từ dấu `?`.

Chủ lớp quản lý danh sách nhận email trong app: mở phần quản lý lớp, đăng nhập, chọn file tiến độ rồi chọn `00_Project_Manifest.json`. App chỉ lưu danh sách; việc gửi email do agent của lớp thực hiện.

### Lớp riêng tư

App dùng chung chỉ mở được lớp công khai. Để mở thư mục riêng tư, mỗi người dùng cần tạo Client ID trong dự án Google Cloud của mình (xem [Thiết lập Google Cloud](#1-thiết-lập-google-cloud), dùng scope `drive` thay cho `drive.file`), rồi nhập vào **Cài đặt → Google Client ID**. App khi đó có quyền với toàn bộ Drive của tài khoản.

## Tự deploy

Cần [Node.js](https://nodejs.org) 24 và một tài khoản Google.

### 1. Thiết lập Google Cloud

Làm tất cả trong **một** dự án tại [Google Cloud Console](https://console.cloud.google.com).

1. **Bật API**: Google Drive API và Google Picker API.
2. **Data Access**: thêm `drive.file`, `userinfo.email`, `userinfo.profile`. Không thêm `drive`: đó là quyền hạn chế, app chưa xác minh sẽ bị cảnh báo và giới hạn 100 người dùng.
3. **Tạo OAuth client ID** loại *Web application*. Ở **Authorized JavaScript origins**, thêm `http://localhost:5173` và địa chỉ web của bạn, ví dụ `https://learning-os-app.ten-ban.workers.dev` (không có dấu `/` ở cuối).
4. **Tạo API key**, rồi giới hạn khóa:
   - *Websites*: `http://localhost:5173/*`, `https://dia-chi-app/*` và `https://docs.google.com/*`. Thiếu địa chỉ cuối, cửa sổ chọn file sẽ báo khóa không hợp lệ.
   - *API*: chỉ Google Drive API và Google Picker API.

Client ID và API key nằm công khai trong mã của trang web, nên việc giới hạn khóa ở bước 4 là bắt buộc.

### 2. Chạy trên máy

```bash
npm install
cp .env.example .env.local
npm run dev
```

Điền giá trị vào `.env.local` rồi mở `http://localhost:5173`.

| Biến | Ý nghĩa |
|---|---|
| `VITE_GOOGLE_CLIENT_ID` | OAuth client ID |
| `VITE_GOOGLE_API_KEY` | API key |
| `VITE_CONTACT_EMAIL` | Không bắt buộc. Email liên hệ, hiện công khai ở trang `/privacy` |

### 3. Đưa lên Cloudflare

1. Đưa repo lên GitHub.
2. Trong [Cloudflare](https://dash.cloudflare.com), vào **Workers & Pages → Create application**, chọn GitHub rồi chọn repo.
3. Điền:
   - Tên: `learning-os-app`, phải trùng `name` trong [wrangler.jsonc](wrangler.jsonc).
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
4. Thêm các biến ở bảng trên vào **Build variables**, không phải biến lúc chạy. Đổi biến thì phải build lại.
5. Deploy, rồi thêm địa chỉ nhận được vào bước 1.3 và 1.4.

Từ đó, mỗi lần push lên GitHub app sẽ tự cập nhật. Vercel cũng chạy được với [vercel.json](vercel.json) có sẵn, nhưng gói miễn phí chỉ dành cho mục đích phi thương mại.

### 4. Cho mọi người đăng nhập

Dự án Google mới ở chế độ **Testing**: chỉ Gmail trong **Test users** đăng nhập được. Để mở cho mọi người:

1. Vào **Branding**, điền tên app, email hỗ trợ, email nhà phát triển và:
   - Home page: `https://dia-chi-app/`
   - Privacy policy: `https://dia-chi-app/privacy`
   - Authorized domains: tên miền của app
2. Vào **Audience**, chọn *External* rồi bấm **Publish app**.

Google có thể yêu cầu chứng minh bạn sở hữu tên miền. Nếu địa chỉ `workers.dev` không được chấp nhận, hãy gắn tên miền riêng vào Cloudflare.

Trang `/privacy` mô tả cách app gốc hoạt động. Nếu bạn sửa app hoặc cách dùng dữ liệu, hãy sửa cả [trang đó](src/pages/PrivacyPage.tsx).

## Lỗi thường gặp

| Bạn thấy | Cách xử lý |
|---|---|
| `Error 403: access_denied` khi đăng nhập | App Google còn ở Testing. Thêm Gmail vào Test users hoặc publish app |
| `Error 400: origin_mismatch` | Thêm đúng địa chỉ web vào Authorized JavaScript origins |
| Cửa sổ chọn file báo 403 hoặc khóa không hợp lệ | Bật Google Picker API, và cho phép cả địa chỉ app lẫn `https://docs.google.com/*` trong API key |
| Cửa sổ chọn file trống | Mở file tiến độ một lần trên Drive bằng cùng tài khoản rồi chọn lại. Kiểm tra file đã cho phép chỉnh sửa |
| "Không mở được thư mục này" | Đặt thư mục ở chế độ "Bất kỳ ai có đường liên kết" |
| "Chỉ xem - Lưu tiến độ trên máy" | Bạn chưa chọn file tiến độ, hoặc tài khoản chưa có quyền chỉnh sửa file đó |
| Google cảnh báo app xin quyền toàn bộ Drive | Xóa trống ô Google Client ID trong Cài đặt nếu bạn không cần mở lớp riêng tư |

## Phát triển

React, TypeScript, Vite, Tailwind CSS, Dexie và Zod.

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Giấy phép

[MIT](LICENSE)
