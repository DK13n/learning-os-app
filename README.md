# Learning OS

Ứng dụng web mở lớp học lưu trên Google Drive thành lộ trình theo tuần, bài học tương tác, kho bài tập và biểu đồ tiến độ. App chạy trên điện thoại và máy tính, cài được như ứng dụng, học được khi mất mạng.

Có hai kiểu lớp: **lớp Drive**, mở thẳng từ thư mục của bạn và không cần máy chủ, và **lớp online**, vào bằng link mời.

- **Bài học** là các file JSON trong thư mục Google Drive **riêng tư** của bạn, do một agent AI có kết nối Google Workspace soạn.
- **Tiến độ** được ghi lại vào chính thư mục đó, để agent điều chỉnh bài tiếp theo.
- **Công cụ học**: từ điển, dịch, đọc thành tiếng, luyện nói và gia sư AI (dùng khóa Gemini, OpenAI hoặc Claude của bạn).

| Bạn muốn | Đọc phần |
|---|---|
| Tạo lớp học của mình | [Tạo lớp bằng agent](#tạo-lớp-bằng-agent) |
| Tự tạo lớp cho riêng mình | [Lớp riêng tư](#lớp-riêng-tư) |
| Học trên app | [Mở lớp trong app](#mở-lớp-trong-app) |
| Vào lớp của người khác, hoặc mở lớp cho học viên | [Lớp online](#lớp-online) |
| Tự chạy app | [Tự deploy](#tự-deploy) |

## Lớp riêng tư

Lớp chỉ mình bạn học, bài do Gemini soạn. Bài học và kết quả nằm trong Drive và trên máy của bạn, không lên máy chủ của app.

1. Nhờ Gemini soạn `course_plan.json` bằng bộ skill `-v2` trong [docs/gemini/](docs/gemini/README.md).
2. Trong app, bấm **Thêm lớp học**, kết nối Google rồi bấm **Chọn course_plan.json**.
3. Xem lại số tuần và số buổi, rồi bấm **Tạo lớp**. Giữ app mở đến khi tạo đủ file.
4. Ở trang lớp, mở **Soạn bài với Gemini**, bấm **Sao chép lệnh** và gửi cho Gemini.
5. Khi Gemini ghi xong, mở lớp hoặc bấm **Kiểm tra bài mới**.

- **App chỉ đọc bài mới và cập nhật danh sách cho Gemini khi bạn mở lớp.** Muốn cập nhật cả khi đóng app, dùng [lớp online](#lớp-online).
- Trên máy khác: bấm **Thêm lớp học**, kết nối cùng tài khoản Google rồi chọn lớp trong danh sách.
- Đừng chia sẻ thư mục lớp và đừng xóa `course_plan.json`.

## Tạo lớp bằng agent (kiểu cũ)

Kiểu lớp này dùng `00_Registry_Index.json` và vẫn mở được. Lớp mới nên tạo theo [Lớp riêng tư](#lớp-riêng-tư).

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

- **Để thư mục ở chế độ riêng tư.** Khi thư mục được chia sẻ, Gemini có thể phải chờ duyệt mỗi lần ghi file.
- **Sửa file có sẵn, không tạo lại file cùng tên.** File mới có ID mới, nên app phải xin phép mở lại.

## Mở lớp trong app

Phần này dành cho lớp kiểu cũ có `00_Registry_Index.json`.

1. Trên Drive, copy link thư mục lớp. Trong app, bấm **Thêm lớp học** rồi dán link.
2. Đăng nhập bằng tài khoản Google đã tạo lớp.
3. Bấm **Chọn file của lớp**. Trong cửa sổ Google, chọn `00_Registry_Index.json`.
4. Cửa sổ thứ hai liệt kê các file còn lại: chọn **tất cả**. Trên máy tính, bấm file đầu, giữ Shift rồi bấm file cuối.

Tiến độ tự lưu vào `04_Logs/learner_progress.json`. App chỉ mở được những file bạn đã chọn, không thấy phần còn lại của Drive.

**Khi agent soạn bài mới**, app hiện "Lớp có … file ứng dụng chưa được phép mở". Bấm **Cho phép mở file mới** rồi chọn các file hiện ra. Mỗi file chỉ cần cho phép một lần.

Phiên Google kéo dài khoảng một giờ. Khi hết hạn, bạn vẫn học được bài đã tải; bấm **Kết nối lại** để gửi phần tiến độ đang chờ.

Để cài app: trên Android hoặc máy tính, chọn **Cài đặt ứng dụng** trong menu trình duyệt; trên iPhone, chọn **Chia sẻ** rồi **Thêm vào MH chính**.

Lớp trên Drive chỉ dành cho bạn. Muốn dạy người khác, dùng [lớp online](#lớp-online).

### Không muốn cho phép từng bài mới

Tạo Client ID trong dự án Google Cloud của bạn (xem [Thiết lập Google Cloud](#1-thiết-lập-google-cloud), dùng scope `drive` thay cho `drive.file`), rồi nhập vào **Cài đặt → Google Client ID**. App khi đó có quyền với toàn bộ Drive của tài khoản.

## Lớp online

**Học viên** mở link mời của chủ lớp, đăng nhập Google rồi bấm **Vào lớp**. App không xin quyền Drive của học viên. Kết quả tự gửi khi có mạng. Chủ lớp xem được Gmail và kết quả của bạn; khi bạn rời lớp, kết quả bị xóa khỏi kho online.

**Chủ lớp** cần được người quản lý app cho phép tạo lớp. Đăng nhập, bấm **Tạo lớp online**, kết nối Drive rồi chọn `course_plan.json` do Gemini soạn. App tạo sẵn các file trong Drive của bạn, Gemini ghi bài vào đó, máy chủ kiểm tra rồi đăng. Mời học viên, duyệt góp ý và đổi cài đặt ở phần **Quản lý lớp**.

- Tài liệu cho Gemini: [docs/gemini/](docs/gemini/README.md). Chuyển một lớp Drive cũ: Prompt 12 trong [03_PROMPT.md](docs/gemini/03_PROMPT.md).
- Ngắt quyền Drive hoặc xóa lớp ở trang **File của lớp**. File trên Drive vẫn được giữ.
- Tự chạy kho online: [worker/README.md](worker/README.md) và [docs/PHAT_HANH.md](docs/PHAT_HANH.md).

## Tự deploy

Phần này dựng app chỉ có lớp Drive.

Cần [Node.js](https://nodejs.org) 24 và một tài khoản Google.

### 1. Thiết lập Google Cloud

Làm tất cả trong **một** dự án tại [Google Cloud Console](https://console.cloud.google.com).

1. **Bật API**: Google Drive API và Google Picker API.
2. **Data Access**: thêm `drive.file`, `userinfo.email`, `userinfo.profile`. Không thêm `drive`: đó là quyền hạn chế, app chưa xác minh sẽ bị cảnh báo và giới hạn 100 người dùng.
3. **Tạo OAuth client ID** loại *Web application*. Ở **Authorized JavaScript origins**, thêm `http://localhost:5173` và địa chỉ web của bạn, ví dụ `https://learningosapp.ten-ban.workers.dev` (không có dấu `/` ở cuối).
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
   - Tên: `learningosapp`, phải trùng `name` trong [wrangler.jsonc](wrangler.jsonc).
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
| Cửa sổ chọn file trống | Kiểm tra link và tài khoản Google đang dùng. File cũng có thể đã bị xóa |
| "Bạn chưa chọn hết file" | Bấm chọn lại và chọn tất cả file trong danh sách |
| "File vừa chọn không nằm trong thư mục này" | Bạn đã chọn registry của lớp khác. Chọn lại đúng thư mục |
| "Chỉ xem - Lưu tiến độ trên máy" | Bạn chưa chọn file tiến độ, hoặc tài khoản không có quyền chỉnh sửa file đó |
| Google cảnh báo app xin quyền toàn bộ Drive | Xóa trống ô Google Client ID trong Cài đặt để chỉ cho phép từng file |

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
