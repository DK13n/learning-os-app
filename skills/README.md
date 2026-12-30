# Skill soạn lớp cho Learning OS

6 skill này dùng được với mọi agent đọc được `SKILL.md` và có kết nối Google Workspace: Gemini, Claude, hay agent chạy trên máy bạn qua MCP. Mỗi skill là một thư mục độc lập.

| Skill | Việc |
|---|---|
| [learning-project-architect-v2](learning-project-architect-v2/SKILL.md) | Lập kế hoạch khóa học và tạo `course_plan.json` |
| [learning-weekly-planner-v2](learning-weekly-planner-v2/SKILL.md) | Soạn kế hoạch từng tuần theo tiến độ và góp ý |
| [learning-lesson-author-v2](learning-lesson-author-v2/SKILL.md) | Soạn hoặc sửa một bài học |
| [learning-exercise-builder-v2](learning-exercise-builder-v2/SKILL.md) | Thêm bài vào kho bài tập |
| [learning-qa-publisher-v2](learning-qa-publisher-v2/SKILL.md) | Kiểm định, đăng bài và gửi email nhắc học |
| [learning-pipeline-orchestrator-v2](learning-pipeline-orchestrator-v2/SKILL.md) | Soạn lịch và lệnh để chạy tự động. Không bắt buộc |

## Agent cần làm được gì

| Khả năng | Dùng cho |
|---|---|
| Đọc toàn bộ nội dung file Google Docs theo `file_id` | Mọi skill |
| **Ghi đè toàn bộ nội dung một Google Docs có sẵn**, giữ nguyên `file_id`, bằng văn bản thuần | Mọi skill |
| Tạo thư mục và Google Docs | Chỉ `learning-project-architect-v2` |
| Gửi email | Chỉ việc gửi email nhắc học |

Các MCP Google Workspace khác nhau nhiều. Có bản chỉ đọc, có bản chỉ tạo file mới: những bản đó không dùng được, vì app không đọc file do agent tạo thêm. Hãy thử trên một Google Docs nháp trước: nhờ agent ghi đè hai lần, rồi kiểm tra link không đổi và nội dung không bị thêm định dạng.

Đăng nhập MCP bằng tài khoản Google sở hữu thư mục lớp. Khóa và token của MCP để trong cấu hình trên máy, không đưa vào skill, thư mục lớp hay GitHub.

## Cài

Tải repo về bằng **Code → Download ZIP** hoặc `git clone`. Giữ nguyên tên thư mục của từng skill.

| Agent | Cách cài |
|---|---|
| Gemini | Mở [Gemini](https://gemini.google.com) trên máy tính, vào trang **Skills**, tải lên từng thư mục skill, rồi kết nối Google Workspace. Xem [hướng dẫn của Google](https://support.google.com/gemini?p=pn_skills) |
| Claude Code | Chép các thư mục skill vào `~/.claude/skills/`, rồi thêm MCP Google Workspace |
| Agent khác có hỗ trợ skill | Chép vào thư mục skill của agent đó |
| Agent không hỗ trợ skill | Thêm vào đầu lệnh: "Đọc và làm đúng theo file `<đường dẫn>/SKILL.md`" |

Khi skill trong repo thay đổi, hãy cài lại bản mới ở **mọi** nơi bạn dùng. Gemini trên web giữ bản riêng, không tự cập nhật theo repo: xóa skill cũ rồi tải lên lại thư mục mới. Agent trên máy thì chép đè thư mục cũ.

| Ngày | Skill cần cài lại | Thay đổi |
|---|---|---|
| 2026-12-30 | `learning-lesson-author-v2`, `learning-exercise-builder-v2`, `learning-qa-publisher-v2` | Bài nói trả lời tự do phải có câu mẫu `sample_answers` |

## Chạy theo lịch

Sau khi app tạo lớp, gửi cho agent lệnh sau. ID nằm giữa `/d/` và `/edit` trong link của `00_Write_Map.json`.

```text
Dùng skill learning-pipeline-orchestrator-v2.
Mở file 00_Write_Map.json trên Google Drive có ID: ...
Tôi sẽ đặt lịch bằng: ... (Gemini, Task Scheduler, cron, công cụ khác)
```

Skill trả về ngày, giờ và lệnh cho từng tác vụ. Bạn tự đặt chúng vào công cụ lịch của mình.

- **Mỗi lớp chỉ một agent chạy lịch.** Hai agent chạy cùng lúc sẽ ghi đè bài của nhau.
- **Mỗi tác vụ là một phiên mới**, chỉ làm một việc, và tác vụ sau chỉ chạy khi tác vụ trước đã xong.
- **Lịch trên máy chỉ chạy khi máy bật và có mạng.**
- **Cho phép trước các công cụ cần dùng**, nếu không agent sẽ dừng lại chờ duyệt. Chỉ cho phép đọc và ghi Google Docs, thêm gửi email nếu cần. Không cho phép xóa hay chia sẻ file.
- Với lớp riêng tư, app chỉ cập nhật `00_Write_Map.json` khi bạn mở lớp. Tác vụ dựa vào trạng thái mới có thể phải chờ đến lúc đó.

Chạy tay mỗi lệnh một lần và tự mở Drive kiểm tra trước khi bật lịch.
