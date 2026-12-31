/** The skills in `skills/`, which the app offers as ZIP files at `/skills/`. */

/** The latest day in the table of changes in skills/README.md. */
export const SKILLS_UPDATED = '2026-12-31'

export const installedSkills = [
  { name: 'learning-guide-v2', about: 'Chỉ cho bạn bước tiếp theo' },
  { name: 'learning-project-architect-v2', about: 'Lập kế hoạch khóa học' },
  { name: 'learning-weekly-planner-v2', about: 'Soạn kế hoạch từng tuần' },
  { name: 'learning-lesson-author-v2', about: 'Soạn bài học' },
  { name: 'learning-exercise-builder-v2', about: 'Tạo bài tập' },
  { name: 'learning-qa-publisher-v2', about: 'Kiểm tra và đăng bài' },
  { name: 'learning-pipeline-orchestrator-v2', about: 'Soạn lịch chạy tự động' },
]

export const skillUrl = (name: string) => `/skills/${name}.zip`
export const PACK_URL = skillUrl('learning-os-skills')

export interface Course {
  topic: string
  level: string
  length: string
  days: string
  language: string
}

export const planPrompt = (course: Course) => `Dùng skill learning-project-architect-v2 để lập khóa học:
- Chủ đề và mục tiêu: ${course.topic || '...'}
- Trình độ hiện tại và cần đạt: ${course.level || '...'}
- Số tuần, số buổi mỗi tuần, số phút mỗi buổi: ${course.length || '...'}
- Các ngày học trong tuần: ${course.days || '...'}
- Ngôn ngữ giảng dạy: ${course.language || '...'}
Trình bày kế hoạch để tôi duyệt trước khi tạo file.`

export const guidePrompt = `Dùng skill learning-guide-v2.
Lớp: <tên lớp, hoặc "chưa có lớp">
Cho tôi biết đang ở bước nào và prompt cần gửi tiếp theo.`

export const overwriteTestPrompt = `Tạo một Google Docs tên "Thử ghi đè" với nội dung: {"lan": 1}
Sau đó ghi đè toàn bộ nội dung của chính file đó thành: {"lan": 2}
Không tạo file thứ hai. Đọc lại file, cho tôi link và nội dung hiện tại. Nếu không ghi đè được thì nói rõ.`

export const agentInstallPrompt = (origin: string) => `Cài bộ skill Learning OS vào máy này giúp tôi.
1. Tải ${origin}${PACK_URL} vào một thư mục tạm rồi giải nén.
2. Đọc README.md trong đó, phần "Cài".
3. Cho tôi xem danh sách file và thư mục skill cá nhân bạn sẽ chép vào. Đợi tôi đồng ý.
4. Chép 7 thư mục learning-*-v2, giữ nguyên tên. Nếu đã có bản cũ, hỏi tôi trước khi thay.
5. Kiểm tra bạn có đọc và ghi đè được một Google Docs có sẵn theo file_id không. Nếu chưa, nói tôi cần kết nối gì. Không yêu cầu tôi dán mật khẩu hay khóa vào cuộc trò chuyện.
6. Báo skill nào đã nhận và tôi có cần mở phiên mới không.`
