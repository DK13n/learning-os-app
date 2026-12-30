---
name: learning-project-architect-v2
description: Brainstorm a new Learning OS self-study classroom for any subject, define strict knowledge verification criteria, and create the readable course plan Google Doc plus course_plan.json (listing all weeks and sessions upfront) strictly compliant with Learning OS schema_version 1.0.0 for the pre-created file web app workflow. Use when the user wants to design, brainstorm, create, or revise a Learning OS course plan.
---
# learning-project-architect-v2

Brainstorm chi tiết chương trình cho một lớp học tự học mới trong hệ thống **Learning OS** (đa môn học) và tạo bộ kế hoạch khóa học gồm **Kế hoạch khóa học (bản đọc)** và **`course_plan.json`** dạng Google Docs trên Google Drive, tuân thủ nghiêm ngặt chuẩn `schema_version: "1.0.0"` để nạp vào Learning OS Web App (quy trình file tạo sẵn).

**Công cụ cần có:** skill này không phụ thuộc agent hay MCP cụ thể. Agent phải tạo được thư mục và Google Docs, đọc được toàn bộ Google Docs theo `file_id`, và ghi đè toàn bộ nội dung file có sẵn bằng văn bản thuần khi sửa kế hoạch. Thiếu khả năng nào thì DỪNG và báo rõ. Không lưu file trên máy để thay thế.

## 1. Khi nào sử dụng

- Người dùng muốn brainstorm ý tưởng, thiết kế lộ trình và lập kế hoạch cho một lớp học tự học mới (Tiếng Anh, Toán, Lập trình, Khoa học, Kinh doanh...).
- Người dùng muốn tạo file `course_plan.json` và bản đọc kế hoạch để đưa vào Learning OS Web App tạo lớp.
- Người dùng muốn chỉnh sửa kế hoạch khóa học đã có (thêm tuần, thêm nhóm bài tập mới `exercise_groups`, cập nhật lộ trình) bằng cách ghi đè đúng file `course_plan.json` cũ và cập nhật bản đọc.

## 2. Phạm vi đọc và ghi file

- **Được tạo mới (duy nhất trong hệ thống Learning OS):** chỉ tạo **2 file Google Docs** trong một thư mục riêng tư mới tên `{title} - Kế hoạch` ở My Drive (hoặc trong thư mục do chủ lớp chỉ định):

  1. **Kế hoạch khóa học (bản đọc)**: Google Docs trình bày tự do, dễ đọc cho người dùng. Không chỉ in ra chat.
  2. **`course_plan.json`**: Google Docs chứa **JSON thuần** theo chuẩn `course_plan` (mục 4 bên dưới).

- **Được đọc (khi sửa kế hoạch đã có):** đọc bản mới nhất của `course_plan.json` và bản đọc từ Google Drive.
- **Tuyệt đối không làm:**

  - Không tạo thư mục lớp học, không tạo `00_Project_Manifest.json`, không tạo `00_Registry_Index.json`, không tạo các thư mục/file `01_Weekly_Plans`, `02_Lessons`, `03_Visual_Exercises`, `04_Logs/`.
  - Không ghi bất kỳ ID Drive nào vào trong `course_plan.json`.
  - Không chia sẻ file hoặc thư mục với bất kỳ ai và không đổi quyền truy cập.

## 3. Các bước thực hiện

### Bước 1: Brainstorm và thu thập yêu cầu (tối đa 1-2 lượt hỏi ngắn)

Hỏi rõ các thông tin còn thiếu theo **4 nhóm nội dung**, đặc biệt **không được bỏ qua nhóm 4 (Kiểm định kiến thức)**:

1. **Mục tiêu & Hồ sơ người học**: Tên lớp (`title`), phụ đề (`subtitle`), môn học (`subject_domain`: `language` | `math` | `programming` | `science` | `business` | `general`), ngôn ngữ giảng dạy và ngôn ngữ mục tiêu (`instruction_lang`, `target_lang`), trình độ hiện tại (`current_level`), trình độ mục tiêu (`target_level`), số phút/ngày (`daily_minutes`), số buổi/tuần (`sessions_per_week`), các ngày học cố định (`preferred_days` dạng `Mon`..`Sun`), điểm mạnh/yếu ban đầu.
2. **Lộ trình & Cấu trúc bài học**: Tổng số tuần (`total_weeks`, số nguyên từ 1-52), chiến lược tăng tiến (`progression_strategy`: `adaptive_spiral`, `mastery_gated`, ...), các cột mốc (`milestones` là mảng object), các phần của bài học (`structure_sections`), danh sách `enabled_block_types` (chọn trong 13 loại block chuẩn: `markdown_math`, `visual_diagram`, `math_graph`, `visual_lab`, `audio_speech`, `code_showcase`, `mcq`, `fill_blank`, `matching`, `ordering`, `flashcard_deck`, `speaking_practice`, `code_exercise`; bật `visual_lab` cho lớp Toán có giới hạn hàm số, dãy số, chuỗi số hoặc hội tụ đều, và không hứa mô hình tương tác nào khác), và **định hướng nội dung chi tiết cho toàn bộ các tuần và các buổi** (vì `course_plan.json` phải liệt kê đủ mọi tuần và mọi buổi ngay từ đầu).
3. **Các nhóm bài tập trực quan (`exercise_groups`)**: Xác định 2-4 nhóm bài tập phù hợp môn học (tối đa 20 nhóm; ví dụ: `vocab_flashcards`, `speaking_roleplay`, `computation_drills`, `coding_labs`), mỗi nhóm có `slug` (`snake_case` chỉ gồm `a-z`, `0-9`, `_`), `title`, `description`, `preferred_block_types`.
4. **Chính sách kiểm định kiến thức bắt buộc (`knowledge_verification_policy`)**: Bắt buộc hỏi chủ lớp chốt rõ:

   - Mức độ chặt chẽ (`strictness_level`: `standard` | `strict` | `academic`).
   - Giáo trình / nguồn tham chiếu chuẩn (`authoritative_sources`, ít nhất 1 nguồn).
   - Các kiểm tra bắt buộc cho môn này (`mandatory_checks`, ít nhất 1 mục; ví dụ: kiểm tra IPA/collocation với Tiếng Anh, giải lại từng bước công thức với Toán, chạy test case với Code).
   - Các lỗi/mẫu bị cấm (`forbidden_patterns`).
   - Có bắt buộc trích dẫn nguồn (`require_source_citation`) và điểm QA tối thiểu (`minimum_qa_score`, số nguyên 70-100).

*(Ghi chú vị trí lưu: mặc định tạo thư mục riêng tư `{title} - Kế hoạch` ở My Drive, trừ khi chủ lớp chỉ định thư mục cha khác.)*

### Bước 2: Trình bày bản thiết kế để chờ chủ lớp xác nhận

Tóm tắt ngắn gọn và rõ ràng: tên lớp, `project_id` (`a-z`, `0-9`, `-`), toàn bộ lộ trình tuần và danh sách buổi, danh sách `exercise_groups`, `enabled_block_types`, và chính sách kiểm định kiến thức. **Chờ chủ lớp chốt hoặc yêu cầu chỉnh sửa trước khi tạo file trên Drive** (nếu chủ lớp đã cung cấp đầy đủ mọi thông tin và yêu cầu tạo ngay thì tiến hành luôn).

### Bước 3: Tạo mới hoặc sửa kế hoạch trên Google Drive

- **Trường hợp tạo khóa học mới:**

  1. Tạo thư mục riêng tư mới tên `{title} - Kế hoạch` ở My Drive (hoặc trong thư mục chủ lớp chỉ định). Không chia sẻ thư mục.
  2. Tạo file Google Docs **Kế hoạch khóa học (bản đọc)** trong thư mục đó, trình bày đầy đủ lộ trình, mục tiêu, tiêu chuẩn kiểm định và chi tiết từng tuần/buổi cho người đọc.
  3. Soạn toàn bộ object `course_plan.json` với `plan_revision: 1`, liệt kê **đầy đủ mọi tuần và mọi buổi ngay từ đầu**. Chạy hết danh sách kiểm tra ở Mục 5, rồi tạo file Google Docs `course_plan.json` trong cùng thư mục dưới dạng **văn bản thuần JSON** (không lời dẫn, không bọc trong ```, không dùng chế độ chuyển đổi Markdown).

- **Trường hợp sửa kế hoạch đã có:**

  1. Đọc bản mới nhất của `course_plan.json` từ Drive. Không dùng bản trong trí nhớ.
  2. Giữ nguyên `project_id`, tăng `plan_revision` thêm `1`, cập nhật `updated_at` (ISO 8601 UTC). Không dùng lại `lesson_id` cũ cho nội dung khác. Nếu thêm nhóm bài tập mới (ví dụ khi `exercise_bank` cũ gần đầy), thêm phần tử mới vào `lesson_blueprint.exercise_groups` với `slug` mới chưa trùng. Muốn bật `visual_lab` cho lớp đang có, thêm nó vào `enabled_block_types`, giữ nguyên các loại cũ. `preferred_block_types` của nhóm bài tập chỉ dùng 7 loại tương tác, không ghi `visual_lab`.
  3. Chạy hết danh sách kiểm tra ở Mục 5, **ghi đè toàn bộ** lên đúng file `course_plan.json` cũ (giữ nguyên file ID), đồng thời cập nhật lại file **Kế hoạch khóa học (bản đọc)**.

### Bước 4: Đọc lại xác minh từ Drive

Ngay sau khi ghi `course_plan.json`, đọc lại toàn bộ nội dung file từ Drive và kiểm tra:

- Toàn bộ nội dung phân tích được bằng `JSON.parse`, không có ký tự thừa, không bọc ```.
- Đúng `schema_version: "1.0.0"`, `file_type: "course_plan"`, `project_id`, `plan_revision`, và số phần tử `weeks` bằng `total_weeks`.

### Bước 5: Bàn giao

Trả về mẫu báo cáo ở Mục 6 và kết thúc bằng đúng câu nhắc chủ lớp:

> Mở web app, bấm **Chọn thư mục lớp**, chọn thư mục này rồi chọn `course_plan.json`

---

## 4. Ràng buộc JSON bắt buộc (`course_plan`)

### 4.1 Quy tắc chung và các lỗi hay gặp

- Chỉ ghi đúng một object JSON theo RFC 8259 bằng **văn bản thuần**. Không lời dẫn, không chú thích, không dấu phẩy thừa, không `NaN`, không `undefined`, không bọc trong ```.
- Dấu ngoặc kép phải là `"` (ASCII), tuyệt đối không dùng dấu cong `“ ”`. Thụt lề bằng dấu cách thường.
- **[LỖI]** Bên trong chuỗi, đây là ký tự **đúng như trong file**, không nhân đôi thêm khi gọi công cụ ghi:

  | Cần | Trong file phải là | Sai |
  |---|---|---|
  | Xuống dòng | `\n` | `\\n` |
  | Trích lời nói | `'Excuse me.'` (nháy đơn) | `\\"Excuse me.\\"` |
  | Dấu `"` bắt buộc trong code | `\"` | `\\"` |
  | Lệnh LaTeX | `\\frac` | `\frac` |

  Ngoài lệnh LaTeX và code, trong file không được có hai dấu `\` liền nhau.
- **Không ghi `null` ở bất kỳ đâu.** Trường không có giá trị thì bỏ hẳn.
- Số là số (`"total_weeks": 2`), không đặt trong ngoặc kép. Boolean là `true` / `false`. Mảng rỗng viết `[]`.
- Giá trị enum phải đúng từng chữ, kể cả hoa thường. Không tự nghĩ ra trường, giá trị enum hoặc loại block mới.
- Không ghi bất kỳ ID Drive nào trong `course_plan.json`.
- `project_id` chỉ gồm `a-z`, `0-9` và `-`.
- `total_weeks` phải bằng đúng số phần tử của `weeks`. Liệt kê đủ mọi tuần và mọi buổi ngay từ đầu.
- `lesson_id` phải khớp tuần và buổi: `W{tuần 2 số}_S{buổi 2 số}` (ví dụ tuần 2, buổi 1 là `W02_S01`).
- `slug` trong `exercise_groups[]` chỉ gồm `a-z`, `0-9`, `_` và không trùng. Lưu ý tên trường là `slug` (không phải `group_slug`), và độ khó trong `sessions[]` tên là `difficulty` (không phải `difficulty_level`).
- Giới hạn khóa học: tối đa 52 tuần, 7 buổi mỗi tuần, 20 nhóm bài tập, tổng cộng 300 file.
- Ngưỡng kích thước file: nếu file gần **900.000 ký tự HOẶC 1,5 MB** (tùy mức nào đến trước), dừng và báo chủ lớp.
- **Tiết kiệm lượt gọi công cụ:** mỗi file chỉ đọc một lần trong một lượt chạy, trừ lần đọc lại sau khi ghi. Chuẩn JSON phải nằm sẵn trong skill, không mở `02_CHUAN_JSON.md` khi chạy. Luôn chừa ít nhất 3 lượt cho ghi, đọc lại và ghi sửa.

### 4.2 Khối kiểu dữ liệu và ví dụ `course_plan` (chép nguyên văn từ mục 2.1 của `02_CHUAN_JSON.md`)

```ts
{
  schema_version: "1.0.0", file_type: "course_plan", project_id
  plan_revision: số nguyên >= 1       // tăng 1 mỗi lần sửa
  updated_at: string

  title: string                       // từ 2 ký tự
  subtitle?: string
  subject_domain: "language" | "math" | "programming" | "science" | "business" | "general"
  icon?: string
  theme_color?: string                // màu CSS, ví dụ "#2563EB"
  language: { instruction_lang: string, target_lang: string }
  learner_profile: {
    current_level: string, target_level: string
    daily_minutes: number, sessions_per_week: number
    preferred_days: string[]
  }
  curriculum_roadmap: {
    total_weeks: number, progression_strategy: string
    milestones: object[]              // mảng object, không phải mảng chuỗi
  }
  lesson_blueprint: {
    structure_sections: string[], target_duration_minutes: number
    enabled_block_types: BlockType[]  // chỉ 13 giá trị ở mục 3
    exercise_groups: { slug: string, title: string, description?: string, preferred_block_types?: BlockType[] }[]
  }
  knowledge_verification_policy: {
    strictness_level: "standard" | "strict" | "academic"
    authoritative_sources: string[]   // ít nhất 1
    mandatory_checks: string[]        // ít nhất 1
    forbidden_patterns: string[]
    require_source_citation: boolean
    minimum_qa_score: số nguyên 70-100
  }

  weeks: {                            // 1-52 tuần
    week_number: số nguyên >= 1       // liên tục từ 1
    title: string                     // từ 2 ký tự
    goal?: string
    sessions: {                       // 1-7 buổi
      lesson_id: string               // W01_S01, khớp tuần và buổi
      session_number: số nguyên >= 1  // liên tục từ 1 trong tuần
      title: string
      topic_tags: string[]            // có thể []
      difficulty: số nguyên 1-10
      estimated_minutes: số nguyên >= 5
    }[]
  }[]
}
```

```json
{
  "schema_version": "1.0.0",
  "file_type": "course_plan",
  "project_id": "english-b1",
  "plan_revision": 1,
  "updated_at": "2026-12-29T00:00:00Z",
  "title": "Practical English B1",
  "subtitle": "Nói, nghe và ngữ pháp hằng ngày",
  "subject_domain": "language",
  "icon": "languages",
  "theme_color": "#2563EB",
  "language": { "instruction_lang": "vi", "target_lang": "en" },
  "learner_profile": {
    "current_level": "A2",
    "target_level": "B1",
    "daily_minutes": 25,
    "sessions_per_week": 2,
    "preferred_days": ["Mon", "Wed"]
  },
  "curriculum_roadmap": {
    "total_weeks": 2,
    "progression_strategy": "adaptive_spiral",
    "milestones": [
      { "phase": 1, "weeks": "1-2", "goal": "Giao tiếp dịch vụ", "exit_criteria": "Accuracy >= 80%" }
    ]
  },
  "lesson_blueprint": {
    "structure_sections": ["warmup", "concept", "worked_example", "guided_practice", "summary"],
    "target_duration_minutes": 25,
    "enabled_block_types": ["markdown_math", "audio_speech", "mcq", "fill_blank", "matching", "flashcard_deck", "speaking_practice"],
    "exercise_groups": [
      {
        "slug": "vocab_flashcards",
        "title": "Từ vựng và cụm từ",
        "description": "Thẻ ghi nhớ và ghép cặp",
        "preferred_block_types": ["flashcard_deck", "matching"]
      },
      {
        "slug": "speaking_roleplay",
        "title": "Luyện nói",
        "description": "Đóng vai và nhại câu",
        "preferred_block_types": ["speaking_practice"]
      }
    ]
  },
  "knowledge_verification_policy": {
    "strictness_level": "strict",
    "authoritative_sources": ["Cambridge Dictionary"],
    "mandatory_checks": ["Kiểm tra IPA", "Đáp án không mơ hồ"],
    "forbidden_patterns": [],
    "require_source_citation": true,
    "minimum_qa_score": 90
  },
  "weeks": [
    {
      "week_number": 1,
      "title": "Yêu cầu lịch sự",
      "goal": "Nhờ giúp đỡ trong nhà hàng và cửa hàng",
      "sessions": [
        {
          "lesson_id": "W01_S01",
          "session_number": 1,
          "title": "Đưa ra yêu cầu lịch sự",
          "topic_tags": ["polite_requests", "modal_verbs"],
          "difficulty": 3,
          "estimated_minutes": 25
        },
        {
          "lesson_id": "W01_S02",
          "session_number": 2,
          "title": "Làm rõ thông tin",
          "topic_tags": ["clarification"],
          "difficulty": 3,
          "estimated_minutes": 25
        }
      ]
    },
    {
      "week_number": 2,
      "title": "Giải quyết vấn đề",
      "sessions": [
        {
          "lesson_id": "W02_S01",
          "session_number": 1,
          "title": "Phàn nàn một cách lịch sự",
          "topic_tags": ["complaints"],
          "difficulty": 4,
          "estimated_minutes": 25
        },
        {
          "lesson_id": "W02_S02",
          "session_number": 2,
          "title": "Ôn tập và đóng vai",
          "topic_tags": ["polite_requests", "complaints"],
          "difficulty": 4,
          "estimated_minutes": 25
        }
      ]
    }
  ]
}
```

---

## 5. Danh sách kiểm tra trước và sau khi ghi

Tự kiểm tra và sửa cho đến khi mọi câu đều đúng. Chưa đúng thì không ghi file.

1. Toàn bộ nội dung phân tích được bằng `JSON.parse`, không có gì ngoài object JSON?
2. `schema_version` là `"1.0.0"`, `file_type` là `"course_plan"` và `project_id` đúng chuẩn (`a-z`, `0-9`, `-`)?
3. Đủ mọi trường bắt buộc ở mục 4.2, đúng tên từng chữ (`slug` trong `exercise_groups[]`, `difficulty` trong `sessions[]`, `milestones` là mảng object)?
4. Không có `null` ở bất kỳ đâu?
5. Số không nằm trong ngoặc kép; Boolean là `true`/`false`; mảng rỗng là `[]`?
6. Mọi giá trị enum đúng từng chữ (`subject_domain`, `strictness_level`, `enabled_block_types` chỉ thuộc 13 loại chuẩn)?
7. Mọi dấu `\` của LaTeX (nếu có) đã nhân đôi, và **không** chỗ nào khác có `\\n` hay `\\"`? Đủ dấu phẩy giữa các trường?
8. Không có `lesson_id` hoặc `slug` trùng; `total_weeks` bằng số phần tử `weeks`; `lesson_id` khớp `week_number` và `session_number`; không vượt quá 52 tuần, 7 buổi/tuần, 20 nhóm bài tập, 300 file?
9. Không có bất kỳ ID Drive nào trong `course_plan.json`?
10. Khi sửa kế hoạch: đã tăng `plan_revision` thêm 1, giữ nguyên `project_id`, không tái sử dụng `lesson_id` cũ cho nội dung khác, và cập nhật cả bản đọc?
11. File không vượt ngưỡng 900.000 ký tự hoặc 1,5 MB?
12. Sau khi ghi, đã đọc lại `course_plan.json` từ Drive và kiểm tra lại câu 1?

---

## 6. Điều kiện dừng và mẫu báo cáo

**Dừng ngay và báo rõ cho chủ lớp khi:**

- Thiếu thông tin bắt buộc ở nhóm 4 (`knowledge_verification_policy`) hoặc chủ lớp chưa xác nhận thiết kế.
- Không tạo/ghi đè được file trên Drive, hoặc file đọc lại không phân tích được JSON.
- Kế hoạch vượt giới hạn (52 tuần, 7 buổi/tuần, 20 nhóm bài tập, 300 file) hoặc kích thước file gần 900.000 ký tự / 1,5 MB.
- Gặp trường hợp không có quy định trong chuẩn (không tự bịa trường hay enum).

**Mẫu báo cáo bắt buộc:**

```text
slot_key: course_plan
file_id: <file_id của course_plan.json>
Hành động: ghi mới | sửa lỗi | bỏ qua | dừng
JSON đọc lại hợp lệ: có | không
Có tạo file mới: có | không
Có bị yêu cầu duyệt: có | không
Ghi chú: <link thư mục "{title} - Kế hoạch", link bản đọc, plan_revision, hoặc lý do dừng>
```
