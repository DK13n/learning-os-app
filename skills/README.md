# Skill soạn lớp cho Learning OS

7 skill này dùng được với mọi agent đọc được `SKILL.md` và có kết nối Google Workspace: Gemini, Claude, hay agent chạy trên máy bạn qua MCP. Mỗi skill là một thư mục độc lập.

| Skill | Việc |
|---|---|
| [learning-guide-v2](learning-guide-v2/SKILL.md) | **Bắt đầu ở đây.** Xem lớp đang ở đâu, chỉ bước tiếp theo và đưa sẵn prompt |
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

Người mới nên mở trang **Hướng dẫn tạo lớp** trong app (`/guide`): có hình minh họa và file tải sẵn.

Lấy bộ skill bằng một trong hai cách, và giữ nguyên tên thư mục của từng skill:

- Trang `/guide` của app: một file `.zip` cho mỗi skill, hoặc file trọn bộ `learning-os-skills.zip`.
- Repo: **Code → Download ZIP** hoặc `git clone`, rồi dùng thư mục `skills/`.

| Agent | Cách cài |
|---|---|
| Gemini | Mở [Gemini](https://gemini.google.com) trên máy tính, vào **More → Customize → Skills → Create → Upload** (Thêm → Tuỳ chỉnh → Kỹ năng → Tạo → Tải lên), tải lên từng file `.zip` hoặc từng thư mục skill. Kết nối Google Workspace ở thẻ **Connectors** (Trình kết nối). Xem [hướng dẫn của Google](https://support.google.com/gemini?p=pn_skills) |
| Claude trên web | Bật chạy code, rồi tải lên từng file `.zip` ở **Plugins → Add → Upload plugin**. Thử khả năng ghi đè Google Docs trước khi dùng |
| Claude Code | Chép vào `~/.claude/skills/`. Chưa thấy skill thì gõ `/reload-skills` |
| Antigravity | Chép vào `~/.gemini/config/skills/`. Chưa thấy skill thì gõ `/skills reload` hoặc mở cuộc trò chuyện mới |
| Codex | Chép vào `~/.agents/skills/`. Chưa thấy skill thì mở lại Codex |
| Agent khác có hỗ trợ skill | Chép vào thư mục skill của agent đó |
| Agent không hỗ trợ skill | Thêm vào đầu lệnh: "Đọc và làm đúng theo file `<đường dẫn>/SKILL.md`" |

Dấu `~` là thư mục người dùng, trên Windows là `C:\Users\<tên>`. Lệnh chép, chạy trong thư mục chứa 7 skill. Đổi `.claude/skills` thành thư mục của agent bạn dùng. **Lệnh này thay các skill trùng tên**, nên sao lưu trước nếu bạn đã tự sửa chúng.

Windows (PowerShell):

```powershell
$dich = "$HOME/.claude/skills"
New-Item -ItemType Directory -Force $dich | Out-Null
Copy-Item -Recurse -Force learning-*-v2 $dich
```

macOS và Linux:

```bash
mkdir -p ~/.claude/skills
cp -R learning-*-v2 ~/.claude/skills/
```

Agent chạy trên máy còn cần một MCP Google Workspace có đủ khả năng ở bảng trên. Cách thêm MCP tùy từng agent. Kiểm tra bằng cách nhờ agent liệt kê các skill `learning-*-v2` và ghi đè thử một Google Docs nháp.

Khi skill thay đổi (xem bảng dưới), hãy cài lại bản mới ở **mọi** nơi bạn dùng. Gemini trên web giữ bản riêng, không tự cập nhật: mở skill, chọn **Replace skill** rồi tải lên bản mới. Agent trên máy thì chép đè thư mục cũ.

| Ngày | Skill cần cài lại | Thay đổi |
|---|---|---|
| 2026-12-31 | `learning-project-architect-v2`, `learning-lesson-author-v2`, `learning-exercise-builder-v2`, `learning-qa-publisher-v2` | Thêm khối `visual_lab` (mô hình giới hạn, dãy số, hội tụ đều). **Chỉ cài sau khi app có khối này đã phát hành** |
| 2026-12-31 | `learning-guide-v2` | Skill mới: hướng dẫn từng bước |
| 2026-12-31 | `learning-qa-publisher-v2`, `learning-exercise-builder-v2`, `learning-pipeline-orchestrator-v2` | Gộp các lịch B2 đến B5 và gửi email thành một lệnh chạy tiếp; mỗi lớp còn 4 lịch. Tắt bộ lịch cũ trước khi bật bộ mới |
| 2026-12-30 | `learning-lesson-author-v2`, `learning-exercise-builder-v2`, `learning-qa-publisher-v2` | Bài nói trả lời tự do phải có câu mẫu `sample_answers` |

## Không biết làm gì tiếp?

Gửi cho agent:

```text
Dùng skill learning-guide-v2.
Lớp: <tên lớp, hoặc "chưa có lớp">
Cho tôi biết đang ở bước nào và prompt cần gửi tiếp theo.
```

## Chạy theo lịch

Sau khi app tạo lớp, gửi cho agent lệnh sau. ID nằm giữa `/d/` và `/edit` trong link của `00_Write_Map.json`.

```text
Dùng skill learning-pipeline-orchestrator-v2.
Mở file 00_Write_Map.json trên Google Drive có ID: ...
Tôi sẽ đặt lịch bằng: ... (Gemini, Task Scheduler, cron, công cụ khác)
```

Skill trả về ngày, giờ và lệnh cho 4 lịch. Bạn tự đặt chúng vào công cụ lịch của mình. Trong Gemini: mở **Scheduled**, bấm nút hình bút và sổ, dán lệnh vào **Plan**, chọn **Repeat: Weekly**, ngày, giờ rồi bấm **Create**.

| Lịch | Ví dụ | Việc |
|---|---|---|
| A | Chủ nhật 20:00 | Soạn kế hoạch tuần |
| B | Ngày học 01:00 | Soạn một bài học |
| C1 | Ngày học 03:00 | Tạo bài tập, kiểm định, đăng bài, chấm bài tập, gửi email |
| C2 | Ngày học 05:00 | Cùng lệnh với C1, làm nốt phần còn dở |

Chạy lại lệnh C không tạo trùng bài tập hay gửi lại email. Nếu hai lượt chưa đủ, thêm lịch C3 với cùng lệnh.

- **Mỗi lớp chỉ một agent chạy lịch.** Hai agent chạy cùng lúc sẽ ghi đè bài của nhau.
- **Mỗi lịch là một phiên mới**, và các lịch cách nhau ít nhất 2 giờ để không chạy chồng lên nhau.
- **Gemini cho tối đa 10 lịch đang bật**, tức là 2 lớp nếu mỗi lớp dùng 4 lịch.
- **Lịch trên máy chỉ chạy khi máy bật và có mạng.**
- **Cho phép trước các công cụ cần dùng**, nếu không agent sẽ dừng lại chờ duyệt. Chỉ cho phép đọc và ghi Google Docs, thêm gửi email nếu cần. Không cho phép xóa hay chia sẻ file.
- Với lớp riêng tư, app chỉ cập nhật `00_Write_Map.json` khi bạn mở lớp. Các lịch vẫn chạy được vì đọc trạng thái từ chính file bài học; chỉ góp ý mới của bạn phải chờ đến lúc đó.

Chạy tay mỗi lệnh một lần và tự mở Drive kiểm tra trước khi bật lịch. Lệnh C gửi email thật nếu thông báo của lớp đang bật.
