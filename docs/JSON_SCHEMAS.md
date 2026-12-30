# Learning OS - Strict JSON Schema Contract (v1.0.0)

All files produced by Gemini Web agents and consumed by the Learning OS Web App MUST strictly conform to `schema_version: "1.0.0"`.

## 1. Google Drive Folder Hierarchy

```text
[Classroom_Folder_Name]/
├── 00_Project_Manifest.json       (file_type: "project_manifest")
├── 00_Registry_Index.json         (file_type: "registry_index")
├── 01_Weekly_Plans/
│   └── W01_plan.json              (file_type: "weekly_plan")
├── 02_Lessons/
│   └── W01/
│       └── W01_S01_lesson.json    (file_type: "lesson")
├── 03_Visual_Exercises/
│   └── {group_slug}_bank.json     (file_type: "exercise_bank")
└── 04_Logs/
    ├── content_ledger.json        (file_type: "content_ledger")
    ├── learner_progress.json      (file_type: "learner_progress")
    ├── qa_audit_log.json          (file_type: "qa_audit_log")
    └── pipeline_config.json       (file_type: "pipeline_config")
```

## 2. TypeScript Interfaces for the 12 Official Block Types

```ts
export type BlockType =
  | "markdown_math"
  | "visual_diagram"
  | "math_graph"
  | "visual_lab"
  | "audio_speech"
  | "code_showcase"
  | "mcq"
  | "fill_blank"
  | "matching"
  | "ordering"
  | "flashcard_deck"
  | "speaking_practice"
  | "code_exercise";

export interface BaseBlock {
  block_id: string;
  block_type: BlockType;
  title?: string;
}

export interface MarkdownMathBlock extends BaseBlock {
  block_type: "markdown_math";
  markdown: string; // Supports $inline$ and $$display$$ KaTeX
  callout?: "tip" | "warning" | "formula" | "grammar" | "note";
}

export interface VisualDiagramBlock extends BaseBlock {
  block_type: "visual_diagram";
  diagram_engine: "mermaid" | "svg" | "chart_json";
  code?: string; // Mermaid syntax or clean inline SVG
  chart_spec?: {
    chart_type: "bar" | "line" | "pie" | "radar";
    data: Array<Record<string, string | number>>;
    x_key: string;
    series: Array<{ data_key: string; label: string; color?: string }>;
  };
  caption?: string;
  alt_text: string;
}

export interface MathGraphBlock extends BaseBlock {
  block_type: "math_graph";
  x_domain: [number, number];
  y_domain: [number, number];
  functions: Array<{ expr: string; label: string; color?: string }>;
  points?: Array<{ x: number; y: number; label?: string }>;
  vectors?: Array<{ from: [number, number]; to: [number, number]; label?: string }>;
  sliders?: Array<{ param: string; min: number; max: number; step: number; default: number }>;
  caption?: string;
}

interface Range { min: number; max: number; step: number; default: number } // min > 0

/** A model built into the app. Rules of the parameters: VISUAL_LAB_SPEC.md. */
export type VisualLabBlock = BaseBlock & {
  block_type: "visual_lab";
  tasks?: string[]; // up to 5
  hide_conclusion?: boolean; // must be true in mcq.media_block
  caption?: string;
  alt_text: string;
} & (
  | { lab: "epsilon_delta"; params: EpsilonDeltaParams }
  | { lab: "sequence_limit"; params: SequenceLimitParams }
  | { lab: "function_sequence"; params: FunctionSequenceParams }
);

// Every expression has up to 200 characters. `holds` says whether the claim is really true.
interface EpsilonDeltaParams {
  expr: string; // f(x)
  a: number;
  limit: number;
  mode: "limit" | "continuity";
  holds: boolean;
  x_domain: [number, number];
  y_domain: [number, number];
  epsilon: Range;
  delta: Range;
  delta_expr?: string; // the proof's delta, in terms of epsilon
}

type SequenceLimitParams = {
  expr: string; // the n-th term, n >= 1
  accumulate?: boolean; // true: partial sums of the terms
  n_max: number; // integer 10-500
  y_domain: [number, number];
} & (
  | { view: "limit"; limit: number; holds: boolean; epsilon: Range; n_expr?: string }
  | { view: "cauchy"; holds: boolean; epsilon: Range; n_expr?: string }
  | { view: "limsup"; limsup: number; liminf: number }
);

interface FunctionSequenceParams {
  expr: string; // f_n(x), in terms of x and n
  limit_expr: string; // the pointwise limit f(x)
  domain: { from: number; to: number; open_from?: boolean; open_to?: boolean };
  y_domain: [number, number];
  n_max: number; // integer 5-100
  holds: boolean; // whether convergence is uniform
  epsilon: Range;
  sup_expr?: string; // exact sup |f_n - f|, in terms of n
}

export interface AudioSpeechBlock extends BaseBlock {
  block_type: "audio_speech";
  lang: string; // e.g., "en-US", "en-GB"
  text: string;
  phonetic_ipa?: string;
  translation?: string;
  slow_rate?: number; // default 0.75
  audio_url?: string;
  dialogue_turns?: Array<{ speaker: string; text: string; translation?: string }>;
}

export interface CodeShowcaseBlock extends BaseBlock {
  block_type: "code_showcase";
  language: string;
  code: string;
  annotations?: Array<{ line: number; note: string }>;
}

export interface McqBlock extends BaseBlock {
  block_type: "mcq";
  prompt: string;
  multi_select?: boolean;
  media_block?: VisualDiagramBlock | MathGraphBlock | VisualLabBlock | AudioSpeechBlock | CodeShowcaseBlock;
  options: Array<{ id: string; content: string; feedback?: string }>;
  correct_ids: string[];
  hint?: string;
  explanation: string;
}

export interface FillBlankBlock extends BaseBlock {
  block_type: "fill_blank";
  prompt_template: string; // Uses {{b1}}, {{b2}} placeholders
  blanks: Array<{
    id: string;
    accepted_answers: string[];
    case_sensitive?: boolean;
    math_equivalent?: boolean;
  }>;
  word_bank?: string[];
  hint?: string;
  explanation: string;
}

export interface MatchingBlock extends BaseBlock {
  block_type: "matching";
  instruction: string;
  pairs: Array<{
    id: string;
    left: string;
    right: string;
    left_type?: "text" | "latex" | "audio";
    right_type?: "text" | "latex" | "audio";
    audio_lang?: string;
  }>;
  explanation?: string;
}

export interface OrderingBlock extends BaseBlock {
  block_type: "ordering";
  instruction: string;
  items: Array<{ id: string; content: string }>;
  correct_order: string[];
  hint?: string;
  explanation: string;
}

export interface FlashcardDeckBlock extends BaseBlock {
  block_type: "flashcard_deck";
  cards: Array<{
    id: string;
    front: string;
    front_sub?: string; // e.g., IPA or hint
    back: string;
    example?: string;
    tts_lang?: string;
    tag?: string;
  }>;
}

export interface SpeakingPracticeBlock extends BaseBlock {
  block_type: "speaking_practice";
  mode: "shadowing" | "prompt_response" | "roleplay";
  lang: string;
  prompt: string;
  target_transcript?: string;
  phonetic_ipa?: string;
  /** Model answers, shown after answering. Agents must write them for prompt_response and roleplay; older lessons have none. */
  sample_answers?: { text: string; translation?: string }[];
  key_phrases: string[];
  rubric_criteria: string[];
}

export interface CodeExerciseBlock extends BaseBlock {
  block_type: "code_exercise";
  language: "javascript" | "python" | "sql" | "html_css";
  prompt: string;
  starter_code: string;
  test_cases: Array<{
    id: string;
    description: string;
    input: string;
    expected_output: string;
  }>;
  solution_code: string;
  hints?: string[];
  explanation: string;
}
```

## 3. The 9 File Types

`schemas/*.schema.json` is the source of truth for file structure; Section 2 above is the source of truth for block contents. Every object allows extra fields (`additionalProperties: true`, Zod `.passthrough()`), and the app must preserve them.

| `file_type` | Schema | Main contents | App access |
|---|---|---|---|
| `project_manifest` | `project_manifest.schema.json` | Classroom profile, roadmap, lesson blueprint, QA policy, `notification_config` | read; `notification_config` **read + write** |
| `registry_index` | `registry_index.schema.json` | `revision`, `weeks[].lessons[]`, `exercise_banks[]`, log file IDs | read |
| `weekly_plan` | `weekly_plan.schema.json` | `adaptation_notes`, `remedial_focus[]`, `sessions[]`, `exercise_targets[]` | read |
| `lesson` | `lesson.schema.json` | `sections[].blocks[]`, `inline_exercises[]`, `references[]`, `qa_metadata` | read |
| `exercise_bank` | `exercise_bank.schema.json` | `items[]`, each wrapping one interactive `block` | read |
| `content_ledger` | `content_ledger.schema.json` | `covered_weeks[]`, `lessons_index[]`, `exercises_index[]` | read |
| `learner_progress` | `learner_progress.schema.json` | `registered_learners[]`, `summary`, `lesson_logs[]`, `exercise_attempts[]` | **read + merge + write** |
| `qa_audit_log` | `qa_audit_log.schema.json` | `entries[]` with `decision` and `layer_scores` | read |
| `pipeline_config` | `pipeline_config.schema.json` | `status`, skills, `scheduled_tasks[]` | read |

Exercise banks and `exercise_attempts[]` accept only the 7 interactive block types: `mcq`, `fill_blank`, `matching`, `ordering`, `flashcard_deck`, `speaking_practice`, `code_exercise`.

### Multi-learner fields

All are optional when reading, so older v1.0.0 files stay valid. The app writes them in full.

`learner_progress.registered_learners[]`:

```json
{
  "email": "user@gmail.com",
  "name": "Tên hiển thị",
  "notify": true,
  "role": "owner",
  "joined_at": "2026-12-26T00:00:00Z",
  "last_active_at": "2026-12-26T00:00:00Z"
}
```

`role` is `owner` or `learner`. Items of `lesson_logs[]` and `exercise_attempts[]` carry `learner_email`; without it they belong to the owner. `lesson_logs[]` may also have `session_id` and `log_id`.

`project_manifest.notification_config`:

```json
{
  "enabled": true,
  "channel": "gmail",
  "recipient_email": "owner@gmail.com",
  "recipient_emails": ["owner@gmail.com"],
  "auto_sync_drive_permissions": true,
  "auto_collect_learner_emails": true,
  "excluded_emails": [],
  "style": "short_study_alert",
  "app_url": ""
}
```

Never write a record with `exercise_id` or `source_id` `connection-test`, or an `attempt_id` starting with `test-`. The app ignores them.

### Item shapes the JSON Schemas leave open

These arrays and objects are untyped in `schemas/`. The Zod schemas in `src/schemas/curriculum.ts` require the fields below, based on the fixtures (`?` = optional):

- `registry_index.weeks[]`: `week_number`, `plan_file_id`, `plan_updated_at?`, `title?`, `lessons[]`
- `registry_index.weeks[].lessons[]`: `lesson_id`, `session_number`, `title`, `file_id` (string or null), `status`, `updated_at?`, `difficulty?`, `estimated_minutes?`
- `registry_index.exercise_banks[]`: `group_slug`, `title`, `file_id`, `updated_at?`, `item_count?`
- `lesson.sections[]`: `section_id`, `title`, `section_type`, `blocks[]` (any of the 13 block types)
- `lesson.inline_exercises[]`: any of the 13 block types
- `lesson.references[]`: `title`, `source?`, `url?`, `note?`
- `project_manifest.lesson_blueprint.exercise_groups[]`: `slug`, `title`, `description?`, `preferred_block_types?`

### How `code_exercise` tests run

Each entry of `test_cases[]` runs separately on fresh state. `expected_output` is compared with the result as text (line endings and trailing spaces ignored) and as JSON where possible, so `[2,-3]` equals `[2, -3]` and tiny floating-point differences pass.

| `language` | `input` | Compared with `expected_output` |
|---|---|---|
| `javascript` | Code run after the learner's code, usually a call such as `add(1, 2)` | Value of the last expression (promises are awaited), or the console output if there is no value |
| `python` | Code run after the learner's code. If the learner's code uses `input()` or `sys.stdin`, `input` is the standard input instead | Value of the last expression, or the printed output if there is no value |
| `sql` (SQLite) | Setup such as `CREATE` and `INSERT`, run before the learner's code. An `input` starting with `SELECT` or `WITH` runs after it instead, to check the resulting tables | Rows of the last query: cells joined by `\|`, one row per line, header optional; or JSON |
| `html_css` | JavaScript expression evaluated in the learner's page, such as `document.querySelector('h1').textContent` | Value of the expression |

Time limits per run: 3 s for JavaScript and HTML, 5 s for SQL, 10 s for Python. Scripts inside the learner's HTML do not run.

## 4. Machine-Readable Schemas & Fixtures

See `schemas/` for Draft-07 JSON Schemas and `fixtures/` for validated classroom payloads covering both **Language (English)** and **STEM (Math + Python)**.
