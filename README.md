# Learning OS

Ứng dụng web mở lớp học lưu trên Google Drive thành lộ trình theo tuần, bài học tương tác, kho bài tập và biểu đồ tiến độ. App chạy trên điện thoại và máy tính, cài được như ứng dụng, học được khi mất mạng.

Có hai kiểu lớp: **lớp riêng tư**, nằm trong thư mục Drive của bạn và không cần máy chủ, và **lớp online**, vào bằng link mời.

- **Bài học** là các file JSON trong thư mục Google Drive **riêng tư** của bạn, do một agent AI có kết nối Google Workspace soạn.
- **Tiến độ** được ghi lại vào chính thư mục đó, để agent điều chỉnh bài tiếp theo.
- **Công cụ học**: từ điển, dịch, đọc thành tiếng, luyện nói và gia sư AI (dùng khóa Gemini, OpenAI hoặc Claude của bạn).

| Bạn muốn | Đọc phần |
|---|---|
| Tự tạo lớp cho riêng mình | [Cài skill cho Gemini](#cài-skill-cho-gemini), rồi [Lớp riêng tư](#lớp-riêng-tư) |
| Vào lớp của người khác, hoặc mở lớp cho học viên | [Lớp online](#lớp-online) |
| Tự chạy app | [Tự deploy](#tự-deploy) |

## Cài skill cho Gemini

Bài học do Gemini soạn bằng 6 skill trong [docs/gemini/skills/](docs/gemini/skills/). Cả lớp riêng tư và lớp online đều dùng bộ này. Chỉ cần cài một lần cho mỗi tài khoản Google.

| Skill | Việc |
|---|---|
| [learning-project-architect-v2](docs/gemini/skills/learning-project-architect-v2/SKILL.md) | Lập kế hoạch khóa học và tạo `course_plan.json` |
| [learning-weekly-planner-v2](docs/gemini/skills/learning-weekly-planner-v2/SKILL.md) | Soạn kế hoạch từng tuần theo tiến độ và góp ý |
| [learning-lesson-author-v2](docs/gemini/skills/learning-lesson-author-v2/SKILL.md) | Soạn hoặc sửa một bài học |
| [learning-exercise-builder-v2](docs/gemini/skills/learning-exercise-builder-v2/SKILL.md) | Thêm bài vào kho bài tập |
| [learning-qa-publisher-v2](docs/gemini/skills/learning-qa-publisher-v2/SKILL.md) | Kiểm định, đăng bài và gửi email nhắc học |
| [learning-pipeline-orchestrator-v2](docs/gemini/skills/learning-pipeline-orchestrator-v2/SKILL.md) | Soạn sẵn các lệnh để đặt lịch chạy tự động. Không bắt buộc |

1. Trên GitHub, bấm **Code → Download ZIP** rồi giải nén.
2. Mở [Gemini](https://gemini.google.com) trên máy tính, vào trang **Skills** và tải lên từng thư mục trong `docs/gemini/skills/`. Giữ nguyên tên thư mục. Ứng dụng Gemini trên điện thoại chưa tải skill lên được.
3. Kết nối Google Workspace trong Gemini để skill đọc và ghi được Drive.

Gemini có thể chưa mở Skills cho mọi tài khoản; xem [hướng dẫn của Google](https://support.google.com/gemini?p=pn_skills). Khi skill trong repo thay đổi, hãy tải lại bản mới lên Gemini.

## Lớp riêng tư

Lớp chỉ mình bạn học, bài do Gemini soạn. Bài học và kết quả nằm trong Drive và trên máy của bạn, không lên máy chủ của app.

1. [Cài skill](#cài-skill-cho-gemini), rồi gửi Gemini lệnh dưới đây. Duyệt kế hoạch xong, Gemini tạo một thư mục Drive riêng có `course_plan.json`.

   ```text
   Dùng skill learning-project-architect-v2 để lập khóa học:
   - Chủ đề và mục tiêu: ...
   - Trình độ hiện tại và cần đạt: ...
   - Số tuần, số buổi mỗi tuần, số phút mỗi buổi: ...
   - Ngôn ngữ giảng dạy: ...
   ```

2. Trong app, bấm **Thêm lớp học**, kết nối Google, bấm **Chọn thư mục lớp** và chọn thư mục có file đó. Sau đó chọn `course_plan.json` trong thư mục.
3. Xem lại số tuần và số buổi, rồi bấm **Tạo lớp**. App tạo các file còn lại ngay trong thư mục đã chọn. Giữ app mở đến khi tạo đủ file.
4. Ở trang lớp, mở **Soạn bài với Gemini**, bấm **Sao chép lệnh** và gửi cho Gemini.
5. Khi Gemini ghi xong, mở lớp hoặc bấm **Kiểm tra bài mới**.

- **App chỉ đọc bài mới và cập nhật danh sách cho Gemini khi bạn mở lớp.** Muốn cập nhật cả khi đóng app, dùng [lớp online](#lớp-online).
- **Mỗi lớp một thư mục.** App không sửa file có sẵn trong thư mục. Chọn thư mục đã có lớp thì app mở lớp đó, không tạo lại.
- Trên máy khác: bấm **Thêm lớp học**, kết nối cùng tài khoản Google rồi chọn lớp trong danh sách.
- Đừng chia sẻ thư mục lớp và đừng xóa `course_plan.json`.

Tiến độ tự lưu vào `04_Logs/learner_progress.json` trong thư mục lớp. Phiên Google kéo dài khoảng một giờ. Khi hết hạn, bạn vẫn học được bài đã tải; bấm **Kết nối lại** để gửi phần tiến độ đang chờ.

Để cài app: trên Android hoặc máy tính, chọn **Cài đặt ứng dụng** trong menu trình duyệt; trên iPhone, chọn **Chia sẻ** rồi **Thêm vào MH chính**.

## Lớp online

**Học viên** mở link mời của chủ lớp, đăng nhập Google rồi bấm **Vào lớp**. App không xin quyền Drive của học viên. Kết quả tự gửi khi có mạng. Chủ lớp xem được Gmail và kết quả của bạn; khi bạn rời lớp, kết quả bị xóa khỏi kho online.

**Chủ lớp** cần được người quản lý app cho phép tạo lớp. Đăng nhập, bấm **Tạo lớp online**, kết nối Drive, chọn thư mục lớp rồi chọn `course_plan.json` trong đó. App tạo các file còn lại trong thư mục này, Gemini ghi bài vào đó, máy chủ kiểm tra rồi đăng. Mời học viên, duyệt góp ý và đổi cài đặt ở phần **Quản lý lớp**.

- Skill cho Gemini: [Cài skill cho Gemini](#cài-skill-cho-gemini). Muốn chỉnh skill, đọc [docs/gemini/](docs/gemini/README.md).
- Ngắt quyền Drive hoặc xóa lớp ở trang **File của lớp**. File trên Drive vẫn được giữ.
- Tự chạy kho online: [worker/README.md](worker/README.md) và [docs/PHAT_HANH.md](docs/PHAT_HANH.md).

## Tự deploy

Phần này dựng app chỉ có lớp riêng tư.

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
| Cửa sổ chọn file trống | Kiểm tra tài khoản Google đang dùng và thư mục đã chọn có `course_plan.json` chưa |
| "File vừa chọn không nằm trong thư mục lớp" | Chuyển `course_plan.json` vào ngay trong thư mục lớp, hoặc chọn lại đúng thư mục |
| "Thư mục này đã có file của một lớp khác" | Tạo thư mục mới có `course_plan.json` rồi chọn thư mục đó |
| "Chỉ xem - Lưu tiến độ trên máy" | Tài khoản không ghi được file tiến độ. Kiểm tra tài khoản rồi bấm **Làm mới lớp học** |
| Google cảnh báo app xin quyền toàn bộ Drive | Xóa trống ô Google Client ID trong Cài đặt |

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
