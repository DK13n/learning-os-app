# Chuẩn JSON của Learning OS cho các skill Gemini (schema_version 1.0.0)

Tài liệu này là chuẩn duy nhất cho mọi skill Gemini có tạo hoặc sửa file JSON của lớp học. Nội dung được lấy từ bộ kiểm tra thật trong web app (`src/schemas/`) và từ cách app hiển thị, chấm điểm, đồng bộ.

Ký hiệu:

- **[LỖI]**: vi phạm thì app từ chối **cả file**, không chỉ phần sai.
- **[HỎNG]**: file vẫn được nhận nhưng hiển thị sai, chấm sai hoặc không cập nhật.
- Trong các khối kiểu dữ liệu, `?` sau tên trường nghĩa là được phép bỏ trường đó. Trường không có `?` là bắt buộc.

---

## 1. Quy tắc chung cho mọi file

### 1.1 Định dạng

1. **[LỖI]** File chỉ chứa đúng một object JSON theo RFC 8259. Không có lời dẫn, chú thích, dấu phẩy thừa ở cuối, `NaN`, `undefined`. Không bọc trong ``` (app chỉ tự gỡ được trong vài trường hợp).
2. **[LỖI]** Dấu ngoặc kép bao tên trường và chuỗi phải là `"` (ASCII). Dấu cong `“ ”` làm hỏng file. Thụt lề bằng dấu cách thường, không dùng dấu cách không ngắt (U+00A0).
3. Ghi vào Google Docs dưới dạng **văn bản thuần**. Không nhập qua chế độ chuyển đổi Markdown, vì nó làm mất `**`, `#`, `_` và `\`.
4. Trong chuỗi, xuống dòng viết là `\n`, dấu `"` viết là `\"`, dấu `\` viết là `\\`.
5. **LaTeX phải nhân đôi mọi dấu `\`**: viết `"$\\frac{1}{2}$"`, không viết `"$\frac{1}{2}$"`.
   - `\s`, `\c`, `\l`, `\p`, `\a`... (như `\sqrt`, `\cdot`, `\left`, `\pi`) viết một dấu `\` thì **[LỖI]** cả file.
   - `\f`, `\t`, `\n`, `\r`, `\b` (như `\frac`, `\times`, `\neq`, `\right`, `\beta`) viết một dấu `\` thì **[HỎNG]**: file vẫn đọc được nhưng công thức bị biến dạng mà không có báo lỗi.
6. Một Google Doc chứa khoảng 1 triệu ký tự. Bộ bài tập quá lớn thì tách thành nhóm mới.

### 1.2 Kiểu dữ liệu

1. **[LỖI] Trường không có giá trị thì bỏ hẳn, không ghi `null`.** Chỉ 5 trường được phép `null`:
   - `registry_index`: `weeks[].lessons[].file_id`
   - `weekly_plan`: `sessions[].lesson_file_id`
   - `learner_progress`: `lesson_logs[].completed_at`, `lesson_logs[].inline_accuracy_pct`, `lesson_logs[].confidence_rating`
2. **[LỖI]** Số là số, không đặt trong ngoặc kép: `"week_number": 1`, không phải `"1"`.
3. **[LỖI]** Đáp án và kết quả luôn là chuỗi, kể cả khi là số: `"accepted_answers": ["2"]`, `"expected_output": "1"`.
4. **[LỖI]** Boolean là `true` / `false`, không phải `"true"`, `"yes"` hay `1`.
5. **[LỖI]** Mảng rỗng viết `[]`. Không bỏ trường bắt buộc, không thay bằng `null` hay `""`. Mảng một phần tử vẫn là mảng.
6. **[LỖI]** Giá trị liệt kê (enum) phải đúng từng chữ, kể cả hoa thường: `"published"`, không phải `"Published"`.
7. Được phép thêm trường ngoài chuẩn; app giữ nguyên và bỏ qua. Trường thêm không thay được trường bắt buộc.

### 1.3 Ba trường mở đầu mọi file

```text
schema_version: "1.0.0"        [LỖI] nếu khác, kể cả 1.0 hoặc "1.0"
file_type: một trong 9 giá trị ở mục 2
project_id: string             giống hệt nhau trong mọi file của lớp
```

`project_id` chỉ gồm `a-z`, `0-9` và `-`. **[HỎNG]** Nếu `project_id` trong `learner_progress.json` khác manifest, tiến độ sẽ không đồng bộ được.

### 1.4 Ngày giờ, ngôn ngữ, định danh

| Loại | Quy ước | Ví dụ |
|---|---|---|
| Mốc thời gian (`*_at`) | ISO 8601, UTC | `"2026-12-26T00:05:00Z"` |
| Ngày (`date_range`) | `YYYY-MM-DD` | `"2026-12-28"` |
| Thứ trong tuần | `Mon` `Tue` `Wed` `Thu` `Fri` `Sat` `Sun` | `"Mon"` |
| Ngôn ngữ để đọc và nghe (`lang`, `tts_lang`, `audio_lang`) | BCP 47 có vùng | `"en-US"`, `"vi-VN"` |
| Thẻ khái niệm (`topic_tags`, `concept_tags`...) | `snake_case`, tiếng Anh, không dấu | `"polite_requests"` |
| `lesson_id` | `W{tuần 2 số}_S{buổi 2 số}` | `"W01_S01"` |
| `group_slug` | `snake_case` | `"vocab_flashcards"` |
| `exercise_id` | `EX_{group_slug}_{lesson_id}_{số thứ tự 2 số}` | `"EX_vocab_flashcards_W01_S01_01"` |
| File ID (`*_file_id`, `file_id`) | ID thật của Google Drive | Không dùng link, tên file, chuỗi rỗng hay ID tự đặt |

Tính duy nhất **[HỎNG nếu trùng]**:

- `lesson_id` duy nhất trong cả lớp.
- `exercise_id` duy nhất trong cả lớp, trên mọi bộ bài tập.
- `block_id` duy nhất trong cả bài học, tính chung `sections` và `inline_exercises`. App dùng nó để lưu kết quả bài tập.
- `id` của lựa chọn, chỗ trống, cặp, mục, thẻ, test duy nhất trong block của nó.
- Khi sửa bài đã đăng, **giữ nguyên** các ID này. Đổi ID là mất liên kết với kết quả cũ của người học.

Dùng cùng một thẻ cho cùng một khái niệm ở mọi file. App tính điểm mạnh, yếu theo chuỗi thẻ, nên `polite_request` và `polite_requests` bị coi là hai khái niệm.

### 1.5 Trường nào hiểu Markdown và công thức

| Hiểu Markdown, `$...$`, `$$...$$` | Chỉ là chữ thường (không dùng `**`, `$`, `` ` ``) |
|---|---|
| `markdown`, `prompt`, `prompt_template`, `instruction` | mọi `title`, `subtitle`, `group_title`, `caption`, `alt_text` |
| `options[].content`, `options[].feedback` | `learning_objectives`, `objectives`, `adaptation_notes`, `description` của nhóm và bộ bài tập |
| `items[].content`, `pairs[].left/right` | `word_bank`, `accepted_answers` |
| `cards[].front/back/example` | `cards[].front_sub`, `phonetic_ipa`, `translation` |
| `hint`, `hints[]`, `explanation` | `text`, `target_transcript`, `key_phrases`, `rubric_criteria` |
| `annotations[].note`, `test_cases[].description` | `points[].label`, `vectors[].label`, `speaker` |

- Công thức đứng riêng: đặt `$$` trên dòng riêng, viết là `"...\n\n$$\nx^2\n$$\n\n..."`. Viết `$$x^2$$` giữa dòng thì công thức hiện nhỏ trong dòng.
- Ký hiệu tiền phải viết `\\$` trong JSON: `"Giá \\$5"`. Hai dấu `$` trong một đoạn bị hiểu là công thức.
- **Danh sách:** luôn để một dòng trống (`\n\n`) trước danh sách và mỗi mục một dòng, viết là `"**Nhóm 2**\n\n7. **meeting**: cuộc họp\n8. **schedule**: lịch trình"`. Thiếu dòng trống thì danh sách không bắt đầu từ số 1 bị dồn thành một đoạn.
- Thẻ HTML trong Markdown không được dựng, chỉ hiện thành chữ.

---

## 2. Cấu trúc thư mục và 9 loại file

```text
[Thư mục lớp]/
├── 00_Project_Manifest.json      project_manifest
├── 00_Registry_Index.json        registry_index
├── 01_Weekly_Plans/W01_plan.json                 weekly_plan
├── 02_Lessons/W01/W01_S01_lesson.json            lesson
├── 03_Visual_Exercises/{group_slug}_bank.json    exercise_bank
└── 04_Logs/
    ├── content_ledger.json       content_ledger
    ├── learner_progress.json     learner_progress
    ├── qa_audit_log.json         qa_audit_log
    └── pipeline_config.json      pipeline_config
```

- `00_Registry_Index.json` phải nằm **ngay trong thư mục gốc** của lớp, đúng tên này. App tìm nó theo tên và tìm mọi file khác theo ID ghi trong nó.
- Không để lại bản sao trùng tên. Nếu có nhiều registry, app dùng bản sửa gần nhất.

### 2.1 `project_manifest`

```ts
{
  schema_version, file_type: "project_manifest", project_id
  title: string                       // từ 2 ký tự
  subtitle?: string
  subject_domain: "language" | "math" | "programming" | "science" | "business" | "general"
  icon?: string
  theme_color?: string                // màu CSS, ví dụ "#2563EB"
  drive_root_folder_id: string
  folder_ids: { weekly_plans: string, lessons: string, visual_exercises: string, logs: string }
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
  notification_config: {
    enabled: boolean, channel: string, style: string
    recipient_email?: string, recipient_emails?: string[]
    auto_sync_drive_permissions?: boolean, auto_collect_learner_emails?: boolean
    excluded_emails?: string[], app_url?: string
  }
}
```

- `total_weeks` và `sessions_per_week` là số, không phải `"8 tuần"`. App nhân hai số này để tính phần trăm khóa học.
- Web app cũng sửa `notification_config`. Khi cập nhật manifest phải **đọc bản mới nhất trên Drive**, chỉ đổi phần cần đổi và giữ nguyên `recipient_emails`, `excluded_emails`, `app_url`.

```json
{
  "schema_version": "1.0.0",
  "file_type": "project_manifest",
  "project_id": "english-b1",
  "title": "Practical English B1",
  "subtitle": "Nói, nghe và ngữ pháp hằng ngày",
  "subject_domain": "language",
  "icon": "languages",
  "theme_color": "#2563EB",
  "drive_root_folder_id": "DRIVE_ID_THU_MUC_GOC",
  "folder_ids": {
    "weekly_plans": "DRIVE_ID_01",
    "lessons": "DRIVE_ID_02",
    "visual_exercises": "DRIVE_ID_03",
    "logs": "DRIVE_ID_04"
  },
  "language": { "instruction_lang": "vi", "target_lang": "en" },
  "learner_profile": {
    "current_level": "A2",
    "target_level": "B1",
    "daily_minutes": 25,
    "sessions_per_week": 4,
    "preferred_days": ["Mon", "Wed", "Fri", "Sun"]
  },
  "curriculum_roadmap": {
    "total_weeks": 8,
    "progression_strategy": "adaptive_spiral",
    "milestones": [
      { "phase": 1, "weeks": "1-4", "goal": "Giao tiếp dịch vụ và công việc", "exit_criteria": "Accuracy >= 80%" }
    ]
  },
  "lesson_blueprint": {
    "structure_sections": ["warmup", "concept", "worked_example", "guided_practice", "summary"],
    "target_duration_minutes": 25,
    "enabled_block_types": ["markdown_math", "visual_diagram", "audio_speech", "mcq", "fill_blank", "matching", "ordering", "flashcard_deck", "speaking_practice"],
    "exercise_groups": [
      {
        "slug": "vocab_flashcards",
        "title": "Từ vựng và cụm từ",
        "description": "Thẻ ghi nhớ",
        "preferred_block_types": ["flashcard_deck", "matching"]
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
  "notification_config": {
    "enabled": true,
    "channel": "gmail",
    "recipient_email": "owner@example.com",
    "recipient_emails": ["owner@example.com"],
    "auto_sync_drive_permissions": true,
    "auto_collect_learner_emails": true,
    "excluded_emails": [],
    "style": "short_study_alert",
    "app_url": ""
  },
  "created_at": "2026-12-26T00:00:00Z",
  "updated_at": "2026-12-26T00:00:00Z"
}
```

### 2.2 `registry_index`

Đây là file quan trọng nhất: file này sai thì cả lớp không mở hoặc không cập nhật được.

```ts
{
  schema_version, file_type: "registry_index", project_id
  revision: số nguyên >= 1
  updated_at: string
  manifest_file_id: string
  current_week: số nguyên >= 0
  weeks: {
    week_number: số nguyên >= 1
    plan_file_id: string              // bắt buộc, không được null
    plan_updated_at?: string
    title?: string
    lessons: {
      lesson_id: string
      session_number: số nguyên >= 1
      title: string
      file_id: string | null          // bắt buộc có mặt; null khi chưa có bài
      status: string                  // "planned" | "draft" | "published"
      updated_at?: string
      difficulty?: number             // tên là difficulty, không phải difficulty_level
      estimated_minutes?: number
    }[]
  }[]
  exercise_banks: {
    group_slug: string
    title: string                     // tên là title, không phải group_title
    file_id: string                   // bắt buộc, không được null
    updated_at?: string
    item_count?: số nguyên >= 0
  }[]
  logs: {
    content_ledger_file_id: string, learner_progress_file_id: string
    qa_audit_log_file_id: string, pipeline_config_file_id: string
  }
}
```

- `file_type` là `"registry_index"`, không phải `"registry"`.
- Chỉ thêm tuần vào `weeks` khi đã có file kế hoạch, chỉ thêm bộ vào `exercise_banks` khi đã có file bộ bài tập. Lớp mới có thể để cả hai là `[]`.
- Mỗi `week_number` chỉ xuất hiện một lần.
- **[HỎNG]** Bài chỉ mở được khi có `file_id` **và** `status` khác `planned`, `draft`. Bài đã đăng luôn ghi `"published"`.
- **[HỎNG]** Quy tắc cập nhật, xem mục 4.2: không đổi `updated_at` thì app giữ mãi bản cũ.

```json
{
  "schema_version": "1.0.0",
  "file_type": "registry_index",
  "project_id": "english-b1",
  "revision": 2,
  "updated_at": "2026-12-26T00:05:00Z",
  "manifest_file_id": "DRIVE_ID_MANIFEST",
  "current_week": 1,
  "weeks": [
    {
      "week_number": 1,
      "plan_file_id": "DRIVE_ID_W01_PLAN",
      "plan_updated_at": "2026-12-26T00:01:00Z",
      "title": "Yêu cầu lịch sự",
      "lessons": [
        {
          "lesson_id": "W01_S01",
          "session_number": 1,
          "title": "Đưa ra yêu cầu lịch sự",
          "file_id": "DRIVE_ID_W01_S01",
          "updated_at": "2026-12-26T00:05:00Z",
          "status": "published",
          "difficulty": 3,
          "estimated_minutes": 20
        },
        {
          "lesson_id": "W01_S02",
          "session_number": 2,
          "title": "Làm rõ thông tin",
          "file_id": null,
          "status": "planned"
        }
      ]
    }
  ],
  "exercise_banks": [
    {
      "group_slug": "vocab_flashcards",
      "title": "Từ vựng và cụm từ",
      "file_id": "DRIVE_ID_BANK_VOCAB",
      "updated_at": "2026-12-26T00:05:00Z",
      "item_count": 1
    }
  ],
  "logs": {
    "content_ledger_file_id": "DRIVE_ID_LEDGER",
    "learner_progress_file_id": "DRIVE_ID_PROGRESS",
    "qa_audit_log_file_id": "DRIVE_ID_QA",
    "pipeline_config_file_id": "DRIVE_ID_PIPELINE"
  }
}
```

### 2.3 `weekly_plan`

```ts
{
  schema_version, file_type: "weekly_plan", project_id
  week_number: số nguyên >= 1
  title: string                       // từ 2 ký tự
  date_range?: { start?: string, end?: string }
  difficulty_level: số nguyên 1-10
  adaptation_notes: string            // một chuỗi, không phải mảng
  remedial_focus: string[]
  sessions: {                         // ít nhất 1 buổi
    lesson_id: string
    session_number: số nguyên >= 1
    scheduled_day: string
    title: string
    objectives: string[]              // tên là objectives, không phải learning_objectives
    topic_tags: string[]
    is_remedial: boolean
    estimated_minutes: số nguyên >= 5
    status: "planned" | "published" | "completed"
    lesson_file_id?: string | null
  }[]
  exercise_targets: {
    group_slug: string
    target_new_items: số nguyên >= 0
    focus_concepts: string[]
    preferred_block_types: BlockType[]
  }[]
  created_at: string, updated_at: string
}
```

- `lesson_id` phải khớp với registry và file bài học.
- **[HỎNG]** Gemini không ghi `status: "completed"`. App sẽ hiện buổi đó là đã học với **mọi** người học. App tự biết ai học xong từ `learner_progress.json`.

```json
{
  "schema_version": "1.0.0",
  "file_type": "weekly_plan",
  "project_id": "english-b1",
  "week_number": 1,
  "title": "Yêu cầu lịch sự",
  "date_range": { "start": "2026-12-28", "end": "2027-01-03" },
  "difficulty_level": 3,
  "adaptation_notes": "Tuần đầu đặt ở mức 3, tập trung vào mẫu câu yêu cầu.",
  "remedial_focus": ["polite_requests"],
  "sessions": [
    {
      "lesson_id": "W01_S01",
      "session_number": 1,
      "scheduled_day": "Mon",
      "title": "Đưa ra yêu cầu lịch sự",
      "objectives": ["Dùng đúng 'Would you mind + V-ing'"],
      "topic_tags": ["polite_requests", "modal_verbs"],
      "is_remedial": false,
      "estimated_minutes": 20,
      "status": "published",
      "lesson_file_id": "DRIVE_ID_W01_S01"
    },
    {
      "lesson_id": "W01_S02",
      "session_number": 2,
      "scheduled_day": "Wed",
      "title": "Làm rõ thông tin",
      "objectives": ["Hỏi lại một cách lịch sự"],
      "topic_tags": ["clarification"],
      "is_remedial": false,
      "estimated_minutes": 25,
      "status": "planned",
      "lesson_file_id": null
    }
  ],
  "exercise_targets": [
    {
      "group_slug": "vocab_flashcards",
      "target_new_items": 2,
      "focus_concepts": ["polite_requests"],
      "preferred_block_types": ["flashcard_deck", "matching"]
    }
  ],
  "created_at": "2026-12-26T00:01:00Z",
  "updated_at": "2026-12-26T00:05:00Z"
}
```

### 2.4 `lesson`

```ts
{
  schema_version, file_type: "lesson", project_id
  lesson_id: string
  week_number: số nguyên >= 1
  session_number: số nguyên >= 1
  title: string
  subtitle?: string
  status: "draft" | "published"
  difficulty_level: số nguyên 1-10
  estimated_minutes: number
  topic_tags: string[]
  prerequisites?: string[]
  learning_objectives: string[]       // tên là learning_objectives, không phải objectives
  sections: {                         // ít nhất 1 phần
    section_id: string
    title: string
    section_type: string              // warmup | concept | worked_example | guided_practice | summary
    blocks: Block[]                   // cả 13 loại block, mục 3
  }[]
  inline_exercises: Block[]           // nên chỉ dùng 7 loại tương tác
  references: { title: string, source?: string, url?: string, note?: string }[]
  qa_metadata: {
    verified_at: string, qa_score: number, checks_passed: string[], verifier_note?: string
  }
}
```

- `inline_exercises` chứa **trực tiếp** các block, không bọc trong `{ "block": ... }` như bộ bài tập.
- `references` là mảng object, không phải mảng chuỗi. `url` phải bắt đầu bằng `http://` hoặc `https://`.
- `qa_metadata` bắt buộc ngay cả với bản nháp. Khi chưa kiểm định: `qa_score` là `0`, `checks_passed` là `[]`, `verified_at` là thời điểm tạo.
- `topic_tags` của bài là thẻ khái niệm cho mọi bài tập trong bài, nên phải đủ và chính xác.
- Một block sai làm hỏng **cả bài học**.

```json
{
  "schema_version": "1.0.0",
  "file_type": "lesson",
  "project_id": "english-b1",
  "lesson_id": "W01_S01",
  "week_number": 1,
  "session_number": 1,
  "title": "Đưa ra yêu cầu lịch sự",
  "status": "published",
  "difficulty_level": 3,
  "estimated_minutes": 20,
  "topic_tags": ["polite_requests", "modal_verbs"],
  "prerequisites": [],
  "learning_objectives": ["Dùng đúng 'Would you mind + V-ing'"],
  "sections": [
    {
      "section_id": "sec_concept",
      "title": "Thang độ lịch sự",
      "section_type": "concept",
      "blocks": [
        {
          "block_id": "b1",
          "block_type": "markdown_math",
          "callout": "grammar",
          "markdown": "Sau **Would you mind** luôn dùng **V-ing**.\n\n- Đúng: *Would you mind waiting?*"
        }
      ]
    }
  ],
  "inline_exercises": [
    {
      "block_id": "ex1",
      "block_type": "mcq",
      "prompt": "Chọn câu đúng ngữ pháp:",
      "options": [
        { "id": "a", "content": "Would you mind to wait?", "feedback": "Không dùng 'to V'." },
        { "id": "b", "content": "Would you mind waiting?", "feedback": "Chính xác." }
      ],
      "correct_ids": ["b"],
      "explanation": "Cấu trúc là 'Would you mind + V-ing'."
    }
  ],
  "references": [
    { "title": "Cambridge Dictionary: mind", "source": "Cambridge University Press", "url": "https://dictionary.cambridge.org/" }
  ],
  "qa_metadata": {
    "verified_at": "2026-12-26T00:05:00Z",
    "qa_score": 98,
    "checks_passed": ["schema_valid", "factual_accuracy", "anti_duplication", "level_aligned"]
  }
}
```

### 2.5 `exercise_bank`

```ts
{
  schema_version, file_type: "exercise_bank", project_id
  group_slug: string                  // trùng slug trong manifest và registry
  group_title: string                 // tên là group_title, không phải title
  description: string                 // bắt buộc
  updated_at: string
  items: {
    exercise_id: string
    source_lesson_id: string
    week_number: số nguyên >= 1
    difficulty_level: số nguyên 1-10
    concept_tags: string[]
    created_at: string
    qa_score?: số nguyên 0-100
    block: Block                      // chỉ 7 loại tương tác
  }[]
}
```

- 7 loại được phép: `mcq`, `fill_blank`, `matching`, `ordering`, `flashcard_deck`, `speaking_practice`, `code_exercise`. **[LỖI]** với loại khác.
- Nội dung bài tập nằm trong `block`, không đặt ngang hàng với `exercise_id`.
- Thêm bài mới thì **nối vào cuối** `items`, giữ các bài cũ.

```json
{
  "schema_version": "1.0.0",
  "file_type": "exercise_bank",
  "project_id": "english-b1",
  "group_slug": "vocab_flashcards",
  "group_title": "Từ vựng và cụm từ",
  "description": "Thẻ ghi nhớ và ghép cặp",
  "updated_at": "2026-12-26T00:05:00Z",
  "items": [
    {
      "exercise_id": "EX_vocab_flashcards_W01_S01_01",
      "source_lesson_id": "W01_S01",
      "week_number": 1,
      "difficulty_level": 3,
      "concept_tags": ["polite_requests"],
      "created_at": "2026-12-26T00:05:00Z",
      "qa_score": 98,
      "block": {
        "block_id": "fc_01",
        "block_type": "flashcard_deck",
        "title": "Mở đầu lời yêu cầu",
        "cards": [
          { "id": "c1", "front": "Would you mind + V-ing?", "back": "Bạn có phiền...?", "tts_lang": "en-US" }
        ]
      }
    }
  ]
}
```

### 2.6 `content_ledger`

```ts
{
  schema_version, file_type: "content_ledger", project_id
  updated_at: string
  covered_weeks: (số nguyên >= 1)[]   // [1, 2], không phải ["W01"]
  lessons_index: {
    lesson_id: string, week_number: số nguyên >= 1, title: string
    topic_tags: string[], published_at: string
    file_id?: string                  // không được null: chưa có thì bỏ trường
  }[]
  exercises_index: {
    exercise_id: string, group_slug: string
    block_type: một trong 7 loại tương tác
    concept_tags: string[], created_at: string
    prompt_fingerprint?: string
  }[]
}
```

```json
{
  "schema_version": "1.0.0",
  "file_type": "content_ledger",
  "project_id": "english-b1",
  "updated_at": "2026-12-26T00:05:00Z",
  "covered_weeks": [1],
  "lessons_index": [
    {
      "lesson_id": "W01_S01",
      "week_number": 1,
      "title": "Đưa ra yêu cầu lịch sự",
      "topic_tags": ["polite_requests", "modal_verbs"],
      "file_id": "DRIVE_ID_W01_S01",
      "published_at": "2026-12-26T00:05:00Z"
    }
  ],
  "exercises_index": [
    {
      "exercise_id": "EX_vocab_flashcards_W01_S01_01",
      "group_slug": "vocab_flashcards",
      "block_type": "flashcard_deck",
      "concept_tags": ["polite_requests"],
      "prompt_fingerprint": "would_you_mind_starters",
      "created_at": "2026-12-26T00:05:00Z"
    }
  ]
}
```

### 2.7 `qa_audit_log`

```ts
{
  schema_version, file_type: "qa_audit_log", project_id
  updated_at: string
  entries: {
    audit_id: string, audited_at: string
    target_type: "lesson" | "exercise_bank" | "weekly_plan"
    target_id: string
    decision: "PASS" | "REVISED_PASS" | "REJECTED"
    total_score: số nguyên 0-100      // bằng tổng 4 điểm dưới đây
    layer_scores: {
      schema_syntax: số nguyên 0-25
      factual_accuracy: số nguyên 0-45
      anti_duplication: số nguyên 0-15
      level_fit: số nguyên 0-15
    }
    issues_found?: string[], revisions_applied?: string[]
    verifier_note?: string
  }[]
}
```

```json
{
  "schema_version": "1.0.0",
  "file_type": "qa_audit_log",
  "project_id": "english-b1",
  "updated_at": "2026-12-26T00:05:00Z",
  "entries": [
    {
      "audit_id": "QA_W01_S01",
      "audited_at": "2026-12-26T00:05:00Z",
      "target_type": "lesson",
      "target_id": "W01_S01",
      "decision": "PASS",
      "total_score": 98,
      "layer_scores": { "schema_syntax": 25, "factual_accuracy": 44, "anti_duplication": 15, "level_fit": 14 },
      "issues_found": [],
      "revisions_applied": [],
      "verifier_note": "Đã đối chiếu Cambridge Dictionary."
    }
  ]
}
```

### 2.8 `pipeline_config`

```ts
{
  schema_version, file_type: "pipeline_config", project_id
  updated_at: string
  status: "pending_orchestration" | "active" | "paused"
  core_skills: string[], custom_skills: string[]   // mảng tên skill, không phải mảng object
  scheduled_tasks: {
    task_id: string, name: string, cadence: string, enabled: boolean
    days?: string[], prompt_summary?: string
  }[]
}
```

```json
{
  "schema_version": "1.0.0",
  "file_type": "pipeline_config",
  "project_id": "english-b1",
  "updated_at": "2026-12-26T00:05:00Z",
  "status": "active",
  "core_skills": ["learning-weekly-planner", "learning-lesson-author", "learning-exercise-builder", "learning-qa-publisher"],
  "custom_skills": [],
  "scheduled_tasks": [
    {
      "task_id": "task_weekly_plan",
      "name": "[LearningOS] Kế hoạch tuần",
      "cadence": "weekly",
      "days": ["Sun"],
      "prompt_summary": "Chạy learning-weekly-planner",
      "enabled": true
    }
  ]
}
```

### 2.9 `learner_progress`

**File này do web app ghi.** Gemini chỉ tạo bản trống khi lập lớp, sau đó **chỉ đọc**.

```ts
{
  schema_version, file_type: "learner_progress", project_id
  revision: số nguyên >= 1
  updated_at: string
  registered_learners?: {
    email: string, name?: string, notify?: boolean, role?: "owner" | "learner"
    joined_at?: string, last_active_at?: string
  }[]
  summary: {
    total_sessions_completed: số nguyên >= 0
    total_exercises_attempted: số nguyên >= 0
    average_accuracy_pct: 0-100
    current_streak_days: số nguyên >= 0
    recommended_difficulty: số nguyên 1-10
    mastery_by_concept: { [thẻ]: { score_pct: 0-100, attempts: số nguyên >= 0, last_practiced_at: string } }
    weak_concepts: string[]
  }
  lesson_logs: {
    lesson_id: string, week_number: số nguyên >= 1
    status: "in_progress" | "completed"
    started_at: string, completed_at?: string | null
    time_spent_seconds: số nguyên >= 0
    inline_accuracy_pct?: 0-100 | null, confidence_rating?: số nguyên 1-5 | null
    notes?: string, learner_email?: string, session_id?: string, log_id?: string
  }[]
  exercise_attempts: {
    attempt_id: string, exercise_id: string
    source_type: "inline_lesson" | "exercise_bank"
    source_id: string                 // lesson_id hoặc group_slug
    block_type: một trong 7 loại tương tác
    concept_tags: string[], is_correct: boolean, score_pct: 0-100
    time_spent_seconds: số nguyên >= 0, attempted_at: string
    self_rating?: "again" | "hard" | "good" | "easy", learner_email?: string
  }[]
}
```

- Không tạo lại, thay thế hay đổi file ID. Quyền ghi của người học gắn với đúng file đó, và tạo lại sẽ xóa kết quả của cả lớp.
- Nếu buộc phải sửa: đọc bản mới nhất, chỉ đổi phần cần đổi, giữ mọi bản ghi và mọi email, tăng `revision` thêm 1, rồi ghi ngay. Không bao giờ ghi lại từ trí nhớ.
- Không ghi bản ghi thử (`connection-test`, `attempt_id` bắt đầu bằng `test-`).
- Khi đọc để soạn tuần mới: dùng `summary.weak_concepts`, `summary.mastery_by_concept`, `summary.recommended_difficulty`. Bỏ qua bản ghi thử. Bản ghi không có `learner_email` là của chủ lớp.

Bản trống khi lập lớp (`mastery_by_concept` là `{}`, không phải `[]`):

```json
{
  "schema_version": "1.0.0",
  "file_type": "learner_progress",
  "project_id": "english-b1",
  "revision": 1,
  "updated_at": "2026-12-26T00:00:00Z",
  "registered_learners": [],
  "summary": {
    "total_sessions_completed": 0,
    "total_exercises_attempted": 0,
    "average_accuracy_pct": 0,
    "current_streak_days": 0,
    "recommended_difficulty": 3,
    "mastery_by_concept": {},
    "weak_concepts": []
  },
  "lesson_logs": [],
  "exercise_attempts": []
}
```

---

## 3. 13 loại block

Mọi block có `block_id: string`, `block_type` và `title?: string`. **[LỖI]** với `block_type` ngoài 13 loại dưới đây. Các trường nằm trực tiếp trong block, không bọc trong `content` hay `data`.

### 3.1 `markdown_math` (hiển thị)

```ts
markdown: string
callout?: "tip" | "warning" | "formula" | "grammar" | "note"    // block thường thì bỏ trường
```

```json
{
  "block_id": "m1",
  "block_type": "markdown_math",
  "callout": "formula",
  "markdown": "Hoành độ đỉnh của $f(x) = ax^2 + bx + c$ với $a \\neq 0$:\n\n$$\nx_I = -\\frac{b}{2a}\n$$"
}
```

### 3.2 `visual_diagram` (hiển thị)

```ts
diagram_engine: "mermaid" | "svg" | "chart_json"
alt_text: string                      // bắt buộc
code?: string                         // cần có với mermaid và svg
chart_spec?: {                        // cần có với chart_json
  chart_type: "bar" | "line" | "pie" | "radar"
  data: { [cột]: string | number }[]  // không null, không boolean, không lồng object
  x_key: string
  series: { data_key: string, label: string, color?: string }[]
}
caption?: string
```

- `mermaid`: `code` chỉ là cú pháp Mermaid, không bọc ```` ```mermaid ````. Nhãn có ký tự đặc biệt như `( ) : ,` thì đặt trong ngoặc kép: `A[\"Would you mind (V-ing)\"]`.
- `svg`: `code` là một thẻ `<svg ...>` hoàn chỉnh có `viewBox`. Không dùng `<style>`, `<script>`; màu đặt bằng thuộc tính `fill`, `stroke`.
- `chart_json`: `x_key` và mọi `data_key` phải là tên cột có thật trong `data`. `pie` chỉ dùng `series` đầu tiên.

```json
{
  "block_id": "d1",
  "block_type": "visual_diagram",
  "diagram_engine": "mermaid",
  "code": "flowchart LR\n  A[\"Can you...?\"] --> B[\"Could you...?\"]\n  B --> C[\"Would you mind + V-ing?\"]",
  "alt_text": "Ba mức độ lịch sự tăng dần"
}
```

```json
{
  "block_id": "d2",
  "block_type": "visual_diagram",
  "diagram_engine": "chart_json",
  "chart_spec": {
    "chart_type": "bar",
    "data": [{ "month": "T1", "sales": 12 }, { "month": "T2", "sales": 18 }],
    "x_key": "month",
    "series": [{ "data_key": "sales", "label": "Doanh số" }]
  },
  "alt_text": "Doanh số tháng 2 cao hơn tháng 1"
}
```

### 3.3 `math_graph` (hiển thị)

```ts
x_domain: [number, number]            // [nhỏ, lớn]
y_domain: [number, number]
functions: { expr: string, label: string, color?: string }[]
points?: { x: number, y: number, label?: string }[]
vectors?: { from: [number, number], to: [number, number], label?: string }[]
sliders?: { param: string, min: number, max: number, step: number, default: number }[]
caption?: string
```

Quy tắc của `expr` **[HỎNG nếu sai: đường không được vẽ]**:

- Biến là `x`. Mọi chữ cái khác phải có slider cùng tên trong `sliders`.
- Viết rõ dấu nhân: `a * x^2`, `x * (x + 1)`. `ax^2` và `x(x+1)` đều lỗi. Chỉ số đứng trước chữ mới được bỏ dấu nhân, như `2x`.
- Hàm phải có ngoặc: `sin(x)`, không phải `sin x`. Giá trị tuyệt đối là `abs(x)`, không phải `|x|`. Căn là `sqrt(x)`.
- `log(x)` và `ln(x)` đều là log tự nhiên. Log cơ số 10 là `log10(x)`.
- Mỗi `expr` là một hàm theo `x`, không phải phương trình ẩn như `x^2 + y^2 = 1`.
- `step` lớn hơn 0; `default` nằm trong `[min, max]`. `points` đứng yên khi kéo slider.

```json
{
  "block_id": "g1",
  "block_type": "math_graph",
  "x_domain": [-6, 6],
  "y_domain": [-5, 10],
  "functions": [{ "expr": "a * x^2 - 2 * x", "label": "f(x)" }],
  "points": [{ "x": 1, "y": -1, "label": "Đỉnh khi a = 1" }],
  "sliders": [{ "param": "a", "min": -3, "max": 3, "step": 0.5, "default": 1 }],
  "caption": "Kéo a để xem parabol thay đổi."
}
```

### 3.4 `audio_speech` (hiển thị)

```ts
lang: string
text: string                          // bắt buộc, kể cả khi có dialogue_turns
phonetic_ipa?: string
translation?: string
slow_rate?: number                    // mặc định 0.75
audio_url?: string                    // chỉ khi có link http(s) thật, không bịa
dialogue_turns?: { speaker: string, text: string, translation?: string }[]
```

- Có `dialogue_turns` thì app hiện và đọc hội thoại thay cho `text`.

```json
{
  "block_id": "a1",
  "block_type": "audio_speech",
  "lang": "en-US",
  "text": "Could you wait a moment? Sure, no problem.",
  "dialogue_turns": [
    { "speaker": "Anna", "text": "Could you wait a moment?", "translation": "Bạn chờ một chút được không?" },
    { "speaker": "Ben", "text": "Sure, no problem.", "translation": "Được chứ." }
  ]
}
```

### 3.5 `code_showcase` (hiển thị)

```ts
language: string                      // javascript, typescript, python, sql, html, css, json...
code: string
annotations?: { line: number, note: string }[]    // dòng đầu tiên là 1
```

```json
{
  "block_id": "c1",
  "block_type": "code_showcase",
  "language": "python",
  "code": "def area(r):\n    return 3.14 * r ** 2",
  "annotations": [{ "line": 2, "note": "`**` là lũy thừa." }]
}
```

### 3.6 `mcq` (tương tác)

```ts
prompt: string
options: { id: string, content: string, feedback?: string }[]
correct_ids: string[]                 // luôn là mảng
explanation: string
multi_select?: boolean
hint?: string
media_block?: Block                   // chỉ visual_diagram, math_graph, visual_lab, audio_speech, code_showcase
```

- **[HỎNG]** `correct_ids` có ít nhất 1 phần tử và mọi phần tử phải là `id` có trong `options`. Không dùng chỉ số hay nội dung đáp án.
- **[HỎNG]** Có từ 2 đáp án đúng thì `multi_select` phải là `true` hoặc bỏ trường. Đặt `false` thì không ai đạt 100%.
- App không trộn thứ tự `options`, nên hãy đổi vị trí đáp án đúng giữa các câu.

```json
{
  "block_id": "q1",
  "block_type": "mcq",
  "prompt": "Những số nào là nghiệm của $x^2 = 4$?",
  "multi_select": true,
  "options": [
    { "id": "a", "content": "$2$" },
    { "id": "b", "content": "$4$", "feedback": "$4^2 = 16$" },
    { "id": "c", "content": "$-2$" }
  ],
  "correct_ids": ["a", "c"],
  "hint": "Bình phương của số âm là số dương.",
  "explanation": "$2^2 = (-2)^2 = 4$."
}
```

### 3.7 `fill_blank` (tương tác)

```ts
prompt_template: string               // chỗ trống viết {{b1}}, {{b2}}
blanks: { id: string, accepted_answers: string[], case_sensitive?: boolean, math_equivalent?: boolean }[]
explanation: string
word_bank?: string[]
hint?: string
```

- **[HỎNG]** Mỗi `{{id}}` trong đề có đúng một phần tử trong `blanks` và ngược lại; mỗi `{{id}}` xuất hiện một lần. Không dùng `___`.
- **[HỎNG]** Đặt chỗ trống **ngoài** cặp `$...$`: `"$x =$ {{b1}}"`. Chỗ trống nằm trong `\\frac{...}` hay `^{...}` làm vỡ công thức.
- `accepted_answers` có ít nhất 1 phần tử; phần tử đầu là đáp án được hiện khi làm sai. Liệt kê đủ các cách viết hợp lệ, như `"don't"` và `"do not"`.
- Hoa thường được bỏ qua, trừ khi `case_sensitive` là `true`.
- `math_equivalent: true` dành cho số và biểu thức: `0.5`, `0,5` và `1/2` được coi là bằng nhau.
- `word_bank` phải chứa đáp án của mọi chỗ trống, viết giống hệt một phần tử trong `accepted_answers`. Từ dùng hai lần thì ghi hai lần.

```json
{
  "block_id": "f1",
  "block_type": "fill_blank",
  "prompt_template": "Với $f(x) = 2x^2 - 8x + 5$, hoành độ đỉnh là $x_I =$ {{b1}} và tung độ đỉnh là $y_I =$ {{b2}}.",
  "blanks": [
    { "id": "b1", "accepted_answers": ["2"], "math_equivalent": true },
    { "id": "b2", "accepted_answers": ["-3"], "math_equivalent": true }
  ],
  "hint": "Dùng $x_I = -\\frac{b}{2a}$.",
  "explanation": "$x_I = 2$ và $y_I = 8 - 16 + 5 = -3$."
}
```

### 3.8 `matching` (tương tác)

```ts
instruction: string                   // tên là instruction, không phải prompt
pairs: { id: string, left: string, right: string
         left_type?: "text" | "latex" | "audio", right_type?: "text" | "latex" | "audio"
         audio_lang?: string }[]
explanation?: string
```

- Mỗi phần tử là một cặp **đúng**; app tự trộn cột phải. Dùng ít nhất 2 cặp, các vế trái khác nhau.
- `latex` là công thức, có hoặc không có `$` đều được. `audio` là chữ để app đọc thành tiếng, không phải link.

```json
{
  "block_id": "mt1",
  "block_type": "matching",
  "instruction": "Ghép hàm số với đạo hàm:",
  "pairs": [
    { "id": "p1", "left": "x^2", "right": "2x", "left_type": "latex", "right_type": "latex" },
    { "id": "p2", "left": "\\sin x", "right": "\\cos x", "left_type": "latex", "right_type": "latex" }
  ],
  "explanation": "Áp dụng bảng đạo hàm cơ bản."
}
```

### 3.9 `ordering` (tương tác)

```ts
instruction: string                   // tên là instruction, không phải prompt
items: { id: string, content: string }[]
correct_order: string[]               // mảng id, không phải nội dung hay số thứ tự
explanation: string
hint?: string
```

- **[HỎNG]** `correct_order` chứa **mọi** `id` trong `items`, mỗi `id` đúng một lần. Dùng ít nhất 2 mục. App tự trộn thứ tự.

```json
{
  "block_id": "o1",
  "block_type": "ordering",
  "instruction": "Sắp xếp thành câu lịch sự:",
  "items": [
    { "id": "i1", "content": "Would you mind" },
    { "id": "i2", "content": "sending me" },
    { "id": "i3", "content": "the schedule?" }
  ],
  "correct_order": ["i1", "i2", "i3"],
  "explanation": "Would you mind + V-ing + tân ngữ."
}
```

### 3.10 `flashcard_deck` (tương tác)

```ts
cards: { id: string, front: string, back: string
         front_sub?: string, example?: string, tts_lang?: string, tag?: string }[]
```

- Dùng ít nhất 1 thẻ. Loại này không có `explanation`.
- `tts_lang` là ngôn ngữ của `front` và `example`. App đọc hai trường này.

```json
{
  "block_id": "fc1",
  "block_type": "flashcard_deck",
  "title": "Từ vựng nhà hàng",
  "cards": [
    { "id": "c1", "front": "receipt", "front_sub": "/rɪˈsiːt/", "back": "hóa đơn", "example": "Could I have the receipt?", "tts_lang": "en-US" }
  ]
}
```

### 3.11 `speaking_practice` (tương tác)

```ts
mode: "shadowing" | "prompt_response" | "roleplay"
lang: string
prompt: string
key_phrases: string[]                 // bắt buộc, có thể []
rubric_criteria: string[]             // bắt buộc, có thể []
target_transcript?: string
phonetic_ipa?: string
sample_answers?: { text: string, translation?: string }[]   // bắt buộc với prompt_response và roleplay
```

- `shadowing`: phải có `target_transcript`, không ghi `sample_answers`. App chấm theo từng từ của câu đó, đạt từ 70%.
- `prompt_response` và `roleplay`: **không** ghi `target_transcript`. Phải có ít nhất 1 `key_phrases` và 1-2 `sample_answers`.
- App chỉ chấm câu trả lời tự do khi có đủ `key_phrases` và là câu trọn vẹn; đọc riêng các cụm từ thì chưa được chấm. Sau đó AI của học viên chấm, hoặc học viên tự so với câu mẫu.
- `key_phrases` là cụm từ đúng nguyên văn cần nói, không phải mô tả. Chọn 1-3 cụm ngắn, không ghép lại thành cả câu trả lời.
- `sample_answers[].text` là câu trả lời hoàn chỉnh, tự nhiên, đúng trình độ, trả lời đủ ý của `prompt` và chứa **nguyên văn mọi** `key_phrases`. `translation` là bản dịch sang ngôn ngữ giảng dạy. App chỉ hiện câu mẫu sau khi học viên trả lời, nên không chép câu mẫu vào `prompt`.
- `prompt` nêu rõ tình huống và những ý cần nói, để câu trả lời có thể đúng hoặc sai.
- `rubric_criteria` của hai kiểu trả lời tự do: 1-3 tiêu chí kiểm tra được từ câu chữ. App không nghe được phát âm hay ngữ điệu.

```json
{
  "block_id": "s1",
  "block_type": "speaking_practice",
  "mode": "roleplay",
  "lang": "en-US",
  "prompt": "Bạn ở nhà hàng và thấy hóa đơn tính thừa một món. Hãy nhờ phục vụ kiểm tra lại và nói lý do.",
  "key_phrases": ["would you mind", "the bill"],
  "sample_answers": [
    {
      "text": "Excuse me, would you mind checking the bill again? I think there is one extra dish.",
      "translation": "Xin lỗi, bạn kiểm tra lại hóa đơn giúp tôi được không? Tôi nghĩ có thừa một món."
    }
  ],
  "rubric_criteria": ["Dùng động từ đuôi -ing sau 'would you mind'", "Có nói lý do"]
}
```

### 3.12 `code_exercise` (tương tác)

```ts
language: "javascript" | "python" | "sql" | "html_css"
prompt: string
starter_code: string
test_cases: { id: string, description: string, input: string, expected_output: string }[]
solution_code: string
explanation: string
hints?: string[]                      // tên là hints và là mảng, khác với hint ở block khác
```

Mỗi test chạy riêng với trạng thái mới:

| `language` | `input` | `expected_output` so với |
|---|---|---|
| `javascript` | Lời gọi chạy sau code của người học: `add(1, 2)` | Giá trị của biểu thức cuối; nếu không có giá trị thì so với nội dung `console.log` |
| `python` | Lời gọi chạy sau code: `add(1, 2)`. Nếu code có `input()` hoặc `sys.stdin` thì `input` là dữ liệu nhập | Giá trị của biểu thức cuối; nếu là `None` thì so với nội dung `print` |
| `sql` (SQLite) | Lệnh `CREATE`, `INSERT` chạy trước code. Nếu bắt đầu bằng `SELECT` hoặc `WITH` thì chạy sau để kiểm tra bảng | Các dòng của truy vấn cuối: ô cách nhau bằng `\|`, mỗi dòng một hàng |
| `html_css` | Biểu thức JavaScript chạy trên trang: `document.querySelector('h1').textContent` | Giá trị của biểu thức |

- **[HỎNG]** Có ít nhất 1 test; không có test thì không có nút chạy.
- **[HỎNG]** `solution_code` phải vượt qua mọi test. Hãy chạy thật trước khi đăng.
- Mảng và object viết dạng JSON: `"[2,-3]"`. Python có thể viết `"True"`, `"None"`.
- JavaScript không dùng `import` hay `export`. Object trả về trực tiếp trong `input` phải đặt trong ngoặc tròn: `({a: 1})`.
- Giới hạn: 3 giây với JavaScript và HTML, 5 giây với SQL, 10 giây với Python. `<script>` trong HTML của người học không chạy.

```json
{
  "block_id": "code1",
  "block_type": "code_exercise",
  "language": "javascript",
  "prompt": "Viết hàm `vertex(a, b, c)` trả về `[xI, yI]`.",
  "starter_code": "function vertex(a, b, c) {\n  // TODO\n}",
  "test_cases": [
    { "id": "t1", "description": "2x^2 - 8x + 5", "input": "vertex(2, -8, 5)", "expected_output": "[2,-3]" }
  ],
  "solution_code": "function vertex(a, b, c) {\n  const x = -b / (2 * a);\n  return [x, a * x * x + b * x + c];\n}",
  "hints": ["Tính `x = -b / (2 * a)` trước."],
  "explanation": "Đặt `(2 * a)` trong ngoặc để chia đúng thứ tự."
}
```

### 3.13 `visual_lab` (hiển thị)

```ts
lab: "epsilon_delta" | "sequence_limit" | "function_sequence"
params: object                        // theo từng lab, xem dưới
alt_text: string                      // bắt buộc, chữ thường, không LaTeX
tasks?: string[]                      // tối đa 5 việc cần thử, được dùng $...$
hide_conclusion?: boolean             // true thì ẩn nút "Xem kết luận"
caption?: string                      // chữ thường, không LaTeX

Range = { min: number, max: number, step: number, default: number }

// lab "epsilon_delta": 0 < |x - a| < δ thì |f(x) - limit| < ε
params: {
  expr: string                        // f(x), biến x
  a: number, limit: number
  mode: "limit" | "continuity"        // continuity: xét cả x = a
  holds: boolean                      // phát biểu thực sự đúng hay sai
  x_domain: [number, number], y_domain: [number, number]
  epsilon: Range, delta: Range
  delta_expr?: string                 // δ của chứng minh, biến epsilon
}

// lab "sequence_limit": chọn một view
params: {
  view: "limit" | "cauchy" | "limsup"
  expr: string                        // số hạng a_n, biến n, bắt đầu từ n = 1
  accumulate?: boolean                // true: xét tổng riêng s_n của các số hạng
  n_max: số nguyên 10-500
  y_domain: [number, number]
  limit: number                       // chỉ và bắt buộc với view "limit"
  holds: boolean                      // bắt buộc với "limit" và "cauchy"
  epsilon: Range                      // bắt buộc với "limit" và "cauchy"
  n_expr?: string                     // N của chứng minh, biến epsilon; "limit" và "cauchy"
  limsup: number, liminf: number      // chỉ và bắt buộc với view "limsup"
}

// lab "function_sequence": so sánh hội tụ điểm và hội tụ đều
params: {
  expr: string                        // f_n(x), biến x và n
  limit_expr: string                  // hàm giới hạn điểm f(x), biến x
  domain: { from: number, to: number, open_from?: boolean, open_to?: boolean }
  y_domain: [number, number]
  n_max: số nguyên 5-100
  holds: boolean                      // hội tụ có đều trên domain không
  epsilon: Range
  sup_expr?: string                   // giá trị đúng của sup|f_n - f|, biến n
}
```

- Đây là mô hình dựng sẵn trong app: chỉ chọn `lab` và điền `params`, không viết code hay SVG. Không tự nghĩ ra `lab` khác.
- Chỉ dùng khi `lesson_blueprint.enabled_block_types` có `visual_lab`. Khối này để xem, không chấm điểm và không thay cho chứng minh.
- **[LỖI]** Mọi `Range` cần `0 < min < max`, `step > 0` và `default` nằm trong `[min, max]`. Hai số của mỗi `domain`, `x_domain`, `y_domain` phải tăng dần. `liminf` không lớn hơn `limsup`.
- **[LỖI]** Với `epsilon_delta`, khoảng từ `a - delta.max` đến `a + delta.max` phải nằm trong `x_domain`.
- **[LỖI]** Trong `mcq.media_block` phải có `hide_conclusion: true`, vì kết luận làm lộ đáp án.
- **[HỎNG]** Biểu thức viết như `expr` của `math_graph`, tối đa 200 ký tự, chỉ dùng đúng các biến ghi ở trên. Viết rõ dấu nhân: `2 * n * x`. Hàm từng khúc: `x >= 0 ? 1 : 0`. Không dùng LaTeX; app tự hiện thành công thức. Số hạng phải có giá trị với mọi `n` từ 1 đến `n_max`.
- **Sai kiến thức nếu làm sai:** `holds` phải là sự thật đã chứng minh, không suy từ hình. Khi `holds` là `false`, `epsilon.default` phải là một ε mà không δ hay N nào đạt được.
- **Quy ước là `n >= N`**, dấu `<` là nhỏ hơn hẳn. Với `1/n` phải viết `floor(1/epsilon) + 1`; `ceil(1/epsilon)` sai khi ε = 0.5.
- `delta_expr` nên cho kết quả từ 0 đến `delta.max`, và `n_expr` nên cho kết quả không quá `n_max / 2`, với mọi ε trên thanh trượt. Vượt quá thì app không dùng được giá trị đó.
- Chọn `y_domain` đủ chứa dải ε và đồ thị. `view: "limsup"` chỉ dùng cho dãy bị chặn.
- Hàm Dirichlet và Thomae không dùng được với khối này, vì máy không phân biệt số hữu tỷ và vô tỷ.

```json
{
  "block_id": "lab1",
  "block_type": "visual_lab",
  "lab": "epsilon_delta",
  "title": "Giới hạn của $x^2$ tại 2",
  "params": {
    "expr": "x^2",
    "a": 2,
    "limit": 4,
    "mode": "limit",
    "holds": true,
    "x_domain": [0, 4],
    "y_domain": [0, 10],
    "epsilon": { "min": 0.1, "max": 3, "step": 0.1, "default": 1 },
    "delta": { "min": 0.01, "max": 1.5, "step": 0.01, "default": 1 },
    "delta_expr": "min(1, epsilon / 5)"
  },
  "tasks": ["Giữ $\\varepsilon = 1$, tìm một $\\delta$ không còn điểm vi phạm."],
  "alt_text": "Parabol với dải epsilon quanh 4 và dải delta quanh 2"
}
```

```json
{
  "block_id": "lab2",
  "block_type": "visual_lab",
  "lab": "sequence_limit",
  "title": "Tổng điều hòa có phải dãy Cauchy?",
  "params": {
    "view": "cauchy",
    "expr": "1/n",
    "accumulate": true,
    "holds": false,
    "n_max": 200,
    "y_domain": [0, 7],
    "epsilon": { "min": 0.1, "max": 1, "step": 0.05, "default": 0.5 }
  },
  "tasks": ["So sánh $s_{2N}$ với $s_N$. Vì sao hình chưa đủ để kết luận?"],
  "alt_text": "Tổng riêng của chuỗi điều hòa tăng chậm dần nhưng không dừng"
}
```

```json
{
  "block_id": "lab3",
  "block_type": "visual_lab",
  "lab": "function_sequence",
  "title": "$x^n$ trên $[0, 1)$",
  "params": {
    "expr": "x^n",
    "limit_expr": "0",
    "domain": { "from": 0, "to": 1, "open_to": true },
    "y_domain": [-0.5, 1.2],
    "n_max": 60,
    "holds": false,
    "epsilon": { "min": 0.05, "max": 0.9, "step": 0.05, "default": 0.3 },
    "sup_expr": "1"
  },
  "tasks": ["Có $n$ nào đưa cả đồ thị vào trong ống không?"],
  "alt_text": "Các đường x mũ n, luôn có phần gần 1 nằm ngoài ống epsilon"
}
```

---

## 4. Quy trình ghi file

### 4.1 Thứ tự

1. **Lập lớp**: tạo các thư mục, manifest và đủ 4 file trong `04_Logs/`, rồi mới tạo registry với file ID thật của chúng.
2. **Đăng bài**: ghi bài học hoặc bộ bài tập, rồi kế hoạch tuần, rồi `content_ledger` và `qa_audit_log`. **Ghi registry sau cùng.** Nếu registry có trước, app sẽ tải phải file chưa xong.
3. Sửa nội dung thì **ghi đè lên file cũ, giữ nguyên file ID**. Không xóa rồi tạo lại. Nếu buộc phải tạo file mới, cập nhật ID mới ở mọi nơi có nhắc đến và xóa file cũ.
4. Trước khi sửa file có sẵn, đọc lại bản mới nhất từ Drive. Không ghi lại từ trí nhớ.

### 4.2 Để app thấy thay đổi

App chỉ tải lại một file khi giá trị tương ứng trong registry **khác** lần trước:

| Khi đổi file | Trong registry phải đổi |
|---|---|
| Bài học | `weeks[].lessons[].updated_at` |
| Kế hoạch tuần | `weeks[].plan_updated_at` |
| Bộ bài tập | `exercise_banks[].updated_at` và `item_count` |
| Manifest, file trong `04_Logs/` | chỉ cần `revision` |
| **Mọi trường hợp** | `revision` tăng thêm 1, `updated_at` ở gốc |

Trường `updated_at` của mục nào phải dùng thời điểm ghi thật. Đừng sửa `updated_at` của các mục không đổi, vì app sẽ tải lại chúng vô ích.

### 4.3 Những giá trị phải khớp giữa các file

- `project_id`: mọi file.
- `lesson_id`, `week_number`, `session_number`: registry, kế hoạch tuần, bài học, ledger.
- `group_slug`: `exercise_groups[].slug` trong manifest, registry, bộ bài tập, `exercise_targets[]`, ledger.
- File ID của bài: `lessons[].file_id` (registry), `lesson_file_id` (kế hoạch), `file_id` (ledger).
- `item_count` bằng số phần tử của `items`.
- `source_lesson_id` là một `lesson_id` có thật.

### 4.4 Skill nào ghi file nào

| Skill | File |
|---|---|
| `learning-project-architect` | Manifest, registry ban đầu, 4 file `04_Logs/` ban đầu |
| `learning-pipeline-orchestrator` | `pipeline_config` |
| `learning-weekly-planner` | `weekly_plan`, registry. Chỉ đọc `learner_progress` |
| `learning-lesson-author` | `lesson` |
| `learning-exercise-builder` | `exercise_bank` |
| `learning-qa-publisher` | `qa_audit_log`, `content_ledger`, trạng thái trong `weekly_plan` và `lesson`, registry |

---

## 5. Các tên trường dễ nhầm

| Nơi | Đúng | Sai thường gặp |
|---|---|---|
| `lesson` | `learning_objectives` | `objectives` |
| `weekly_plan.sessions[]` | `objectives` | `learning_objectives` |
| `lesson`, `weekly_plan`, `exercise_bank.items[]` | `difficulty_level` | `difficulty` |
| `registry.weeks[].lessons[]` | `difficulty` | `difficulty_level` |
| `registry.exercise_banks[]` | `title` | `group_title` |
| `exercise_bank` | `group_title` | `title` |
| manifest `exercise_groups[]` | `slug` | `group_slug` |
| `mcq`, `speaking_practice`, `code_exercise` | `prompt` | `question`, `instruction` |
| `matching`, `ordering` | `instruction` | `prompt` |
| `fill_blank` | `prompt_template` | `prompt`, `text` |
| `mcq` | `correct_ids: ["b"]` | `correct_id`, `answer`, `correct_answer` |
| `mcq.options[]` | `id`, `content` | `text`, `label`, `is_correct` |
| `fill_blank.blanks[]` | `accepted_answers` | `answer`, `answers` |
| `code_exercise` | `hints: []` | `hint` |
| `mcq`, `fill_blank`, `ordering` | `hint: ""` | `hints` |
| `markdown_math` | `markdown` | `content`, `text` |
| `visual_diagram` | `diagram_engine`, `code`, `alt_text` | `engine`, `mermaid`, `alt` |
| `visual_lab` | `lab`, `params`, `limit_expr` | `model`, `config`, `limit_function` |
| `audio_speech`, `speaking_practice` | `lang` | `language` |
| `code_showcase`, `code_exercise` | `language` | `lang` |

---

## 6. Danh sách kiểm tra trước khi ghi

Skill phải tự kiểm tra và sửa cho đến khi mọi câu đều đúng. Chưa đúng thì không ghi file và không cập nhật registry.

1. Toàn bộ nội dung phân tích được bằng `JSON.parse`, không có gì ngoài object JSON?
2. `schema_version` là `"1.0.0"`, `file_type` và `project_id` đúng?
3. Đủ mọi trường bắt buộc ở mục 2 và 3, đúng tên từng chữ?
4. Không có `null` ngoài 5 trường được phép?
5. Số không nằm trong ngoặc kép; đáp án và `expected_output` là chuỗi?
6. Mọi giá trị enum đúng từng chữ, `block_type` thuộc danh sách cho phép?
7. Mọi dấu `\` của LaTeX đã nhân đôi?
   Mỗi danh sách trong trường hiểu Markdown có một dòng trống (`\n\n`) ở trước, và mỗi mục nằm trên một dòng?
8. Không có ID trùng; `correct_ids`, `correct_order`, `{{id}}` đều trỏ tới ID có thật?
9. `expr` của đồ thị có dấu nhân rõ ràng và đủ slider? `solution_code` đã qua mọi test?
   Mỗi `visual_lab` đã tính thử biểu thức, `holds` đúng sự thật, `Range` hợp lệ, và có `hide_conclusion: true` nếu nằm trong `mcq.media_block`?
10. File ID là ID thật trên Drive, các giá trị ở mục 4.3 khớp nhau?
11. Registry được ghi sau cùng, `revision` đã tăng, `updated_at` của mục thay đổi đã đổi?
12. Sau khi ghi, đọc lại file từ Drive và kiểm tra lại câu 1?

---

## 7. Đọc thông báo lỗi của web app

Lỗi có dạng `đường dẫn: thông báo`, ví dụ `sections[0].blocks[2].alt_text: Invalid input: expected string, received undefined`. Số trong ngoặc vuông đếm từ 0, nên đây là phần thứ 1, block thứ 3.

| Thông báo | Cách sửa |
|---|---|
| `expected string, received undefined` | Thiếu trường hoặc sai tên trường: thêm đúng tên |
| `received null` | Bỏ hẳn trường, hoặc điền giá trị nếu trường bắt buộc |
| `expected number, received string` | Bỏ ngoặc kép quanh số |
| `expected string, received number` | Thêm ngoặc kép |
| `expected array, received ...` | Đặt giá trị trong `[ ]` |
| `Invalid option: expected one of ...` | Dùng đúng một giá trị trong danh sách |
| `Invalid discriminator value` tại `block_type` hoặc `file_type` | Loại không tồn tại, hoặc loại hiển thị nằm trong bộ bài tập |
| `expected "1.0.0"` | `schema_version` phải đúng là chuỗi `"1.0.0"` |
| `Unexpected token`, `Expected property name`, `Bad escaped character` | Sai cú pháp JSON: xem mục 1.1 |
| `Expected X, found Y` tại `file_type` | Registry trỏ nhầm file ID |
