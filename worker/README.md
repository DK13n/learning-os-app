# Worker của kho online (bản thử)

Tạo lớp trong Drive của chủ lớp từ `course_plan.json`, đọc file Gemini vừa ghi khi chủ lớp đã đóng trình duyệt, đăng bản hợp lệ lên kho và báo trạng thái cho Gemini qua `00_Write_Map.json`. Đặc tả: [docs/ONLINE_STORE_SPEC.md](../docs/ONLINE_STORE_SPEC.md), mục 9.

Worker này tách khỏi app đang chạy: có tên riêng, cơ sở dữ liệu riêng, và không được triển khai cùng app.

| Thư mục | Nội dung |
|---|---|
| `src/content/` | Phân tích, tự sửa cú pháp, kiểm tra bài học và `course_plan.json`; danh sách file của lớp và nội dung ban đầu |
| `src/classes.ts` | Xem trước, tạo, liệt kê và xóa lớp |
| `src/run.ts` | Một lượt chạy cho một lớp: khóa, đọc dữ liệu, chọn việc |
| `src/provision.ts` | Tạo file theo lô |
| `src/scan.ts` | Tìm file đã đổi, kiểm tra, đăng; áp dụng kế hoạch khóa mới |
| `src/workerFiles.ts` | Ghi `00_Write_Map.json` và manifest |
| `src/members.ts` | Link mời, thành viên, rời lớp |
| `src/learn.ts` | Registry và nội dung đã đăng cho thành viên |
| `src/progress.ts` | Nhận và trả tiến độ, ghi `learner_progress.json` |
| `src/feedback.ts` | Gửi và duyệt feedback, định hướng, ghi `feedback_inbox.json` |
| `src/warmUp.ts` | Chạy thử mọi schema lúc khởi động. Thêm schema thì phải thêm ở đây |
| `src/account.ts`, `src/google.ts` | Đăng nhập, refresh token đã mã hóa, gọi Google |
| `src/settings.ts` | Cài đặt thông báo và tạm dừng lớp |
| `src/import.ts` | Chuyển lớp cũ: chép từng file cũ, nhập tiến độ và giữ theo Gmail đến khi người đó vào lớp |
| `public/` | Trang tạo lớp, trạng thái file và chuyển lớp cũ (`oldClass.js`), mở ở `/owner/` |
| `dev/fakeGoogle.mjs` | Google giả lập cho kiểm thử |

## Chạy trên máy

1. Chép `.dev.vars.example` thành `.dev.vars` rồi điền giá trị. File này không được đưa lên git.
2. Dựng app vào `dist-cloud`, tạo cơ sở dữ liệu cục bộ, rồi chạy Worker. Phải dựng lại mỗi khi sửa `src/` hoặc `worker/public/`, kể cả trước khi triển khai:

```powershell
npm run build:cloud
```

```powershell
npx wrangler d1 migrations apply learning-os-phase1 --local -c worker/wrangler.jsonc
```

```powershell
npx wrangler dev -c worker/wrangler.jsonc --test-scheduled
```

3. Mở http://localhost:8787. Lịch nền không tự chạy trên máy; mở http://localhost:8787/cdn-cgi/handler/scheduled để chạy một lượt.

Kiểm thử: `npx vitest run worker`.
