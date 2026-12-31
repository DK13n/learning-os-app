import { checkCoursePlan, checkFile } from './content/check'
import type { CoursePlan } from './content/coursePlan'
import { checkFeedback } from './feedback'
import { checkMessage } from './notices'
import { checkSettings } from './settings'
import { readOp } from './progress'

/**
 * The first check in a new Worker is many times slower than the next ones, because the schemas are
 * built on first use. Checking these samples while the Worker starts moves that work out of the
 * 10 ms a scheduled run may use. The lesson has every block type, and a missing comma for the
 * repair.
 */
const BLOCKS = [
  { block_type: 'markdown_math', markdown: 'Một **\\"từ\\"**\\n\\n$a \\neq b$', callout: 'note' },
  {
    block_type: 'visual_diagram',
    diagram_engine: 'chart_json',
    chart_spec: {
      chart_type: 'bar',
      data: [{ x: 'a', y: 1 }],
      x_key: 'x',
      series: [{ data_key: 'y', label: 'y' }],
    },
    alt_text: 'a',
  },
  {
    block_type: 'math_graph',
    x_domain: [0, 1],
    y_domain: [0, 1],
    functions: [{ expr: 'x', label: 'x' }],
    points: [{ x: 0, y: 0 }],
    vectors: [{ from: [0, 0], to: [1, 1] }],
    sliders: [{ param: 'a', min: 0, max: 1, step: 1, default: 0 }],
  },
  {
    block_type: 'visual_lab',
    lab: 'epsilon_delta',
    params: {
      expr: 'x',
      a: 0,
      limit: 0,
      mode: 'limit',
      holds: true,
      x_domain: [-1, 1],
      y_domain: [-1, 1],
      epsilon: { min: 0.1, max: 1, step: 0.1, default: 1 },
      delta: { min: 0.1, max: 1, step: 0.1, default: 1 },
      delta_expr: 'epsilon',
    },
    tasks: ['a'],
    alt_text: 'a',
  },
  {
    block_type: 'visual_lab',
    lab: 'sequence_limit',
    params: {
      expr: 'n',
      view: 'limit',
      n_max: 10,
      y_domain: [0, 1],
      limit: 0,
      holds: true,
      epsilon: { min: 0.1, max: 1, step: 0.1, default: 1 },
    },
    alt_text: 'a',
  },
  {
    block_type: 'visual_lab',
    lab: 'function_sequence',
    params: {
      expr: 'x',
      limit_expr: 'x',
      domain: { from: 0, to: 1, open_to: true },
      y_domain: [0, 1],
      n_max: 10,
      holds: true,
      epsilon: { min: 0.1, max: 1, step: 0.1, default: 1 },
    },
    alt_text: 'a',
  },
  {
    block_type: 'audio_speech',
    lang: 'en-US',
    text: 'a',
    dialogue_turns: [{ speaker: 'A', text: 'a' }],
  },
  { block_type: 'code_showcase', language: 'sql', code: 'a', annotations: [{ line: 1, note: 'a' }] },
  {
    block_type: 'mcq',
    prompt: 'a',
    media_block: { block_id: 'm', block_type: 'audio_speech', lang: 'en-US', text: 'a' },
    options: [{ id: 'a', content: 'a' }],
    correct_ids: ['a'],
    explanation: 'a',
  },
  {
    block_type: 'fill_blank',
    prompt_template: 'a {{b1}}',
    blanks: [{ id: 'b1', accepted_answers: ['a'] }],
    word_bank: ['a'],
    explanation: 'a',
  },
  {
    block_type: 'matching',
    instruction: 'a',
    pairs: [{ id: 'a', left: 'a', right: 'b', left_type: 'text' }],
  },
  {
    block_type: 'ordering',
    instruction: 'a',
    items: [{ id: 'a', content: 'a' }],
    correct_order: ['a'],
    explanation: 'a',
  },
  { block_type: 'flashcard_deck', cards: [{ id: 'a', front: 'a', back: 'b' }] },
  {
    block_type: 'speaking_practice',
    mode: 'shadowing',
    lang: 'en-US',
    prompt: 'a',
    sample_answers: [{ text: 'a', translation: 'a' }],
    key_phrases: ['a'],
    rubric_criteria: ['a'],
  },
  {
    block_type: 'code_exercise',
    language: 'python',
    prompt: 'a',
    starter_code: 'a',
    test_cases: [{ id: 'a', description: 'a', input: 'a', expected_output: 'a' }],
    solution_code: 'a',
    explanation: 'a',
  },
]

const HEADER = { schema_version: '1.0.0', project_id: 'warm-up' }

const LESSON = {
  file_type: 'lesson',
  ...HEADER,
  lesson_id: 'W01_S01',
  week_number: 1,
  session_number: 1,
  title: 'a',
  status: 'draft',
  difficulty_level: 1,
  estimated_minutes: 5,
  topic_tags: ['a'],
  learning_objectives: ['a'],
  sections: [
    {
      section_id: 's1',
      title: 'a',
      section_type: 'a',
      blocks: BLOCKS.map((block, i) => ({ block_id: `b${i}`, ...block })),
    },
  ],
  inline_exercises: [],
  references: [{ title: 'a' }],
  qa_metadata: { verified_at: 'a', qa_score: 0, checks_passed: ['a'] },
}

const COURSE_PLAN = {
  ...HEADER,
  file_type: 'course_plan',
  plan_revision: 1,
  updated_at: 'a',
  title: 'aa',
  subject_domain: 'general',
  language: { instruction_lang: 'vi', target_lang: 'en' },
  learner_profile: {
    current_level: 'a',
    target_level: 'a',
    daily_minutes: 5,
    sessions_per_week: 1,
    preferred_days: ['a'],
  },
  curriculum_roadmap: { total_weeks: 1, progression_strategy: 'a', milestones: [{}] },
  lesson_blueprint: {
    structure_sections: ['a'],
    target_duration_minutes: 5,
    enabled_block_types: ['mcq'],
    exercise_groups: [{ slug: 'a', title: 'a', preferred_block_types: ['mcq'] }],
  },
  knowledge_verification_policy: {
    strictness_level: 'standard',
    authoritative_sources: ['a'],
    mandatory_checks: ['a'],
    forbidden_patterns: ['a'],
    require_source_citation: true,
    minimum_qa_score: 90,
  },
  weeks: [
    {
      week_number: 1,
      title: 'aa',
      sessions: [
        {
          lesson_id: 'W01_S01',
          session_number: 1,
          title: 'a',
          topic_tags: ['a'],
          difficulty: 1,
          estimated_minutes: 5,
        },
      ],
    },
  ],
}

const INTERACTIVE = BLOCKS.slice(BLOCKS.findIndex((block) => block.block_type === 'mcq')).map((block, i) => ({ block_id: `b${i}`, ...block }))

const OTHER_FILES = [
  {
    ...HEADER,
    slot_key: 'plan:1',
    file_type: 'weekly_plan',
    week_number: 1,
    title: 'aa',
    difficulty_level: 1,
    adaptation_notes: '',
    remedial_focus: ['a'],
    sessions: [
      {
        lesson_id: 'W01_S01',
        session_number: 1,
        scheduled_day: 'Mon',
        title: 'a',
        objectives: ['a'],
        topic_tags: ['a'],
        is_remedial: false,
        estimated_minutes: 5,
        status: 'planned',
      },
    ],
    exercise_targets: [
      {
        group_slug: 'a',
        target_new_items: 1,
        focus_concepts: ['a'],
        preferred_block_types: ['mcq'],
      },
    ],
    created_at: 'a',
    updated_at: 'a',
  },
  {
    ...HEADER,
    slot_key: 'bank:a',
    file_type: 'exercise_bank',
    group_slug: 'a',
    group_title: 'a',
    description: 'a',
    updated_at: 'a',
    items: INTERACTIVE.map((block, i) => ({
      exercise_id: `e${i}`,
      source_lesson_id: 'W01_S01',
      week_number: 1,
      difficulty_level: 1,
      concept_tags: ['a'],
      created_at: 'a',
      qa_score: 90,
      block,
    })),
  },
  {
    ...HEADER,
    slot_key: 'log:ledger',
    file_type: 'content_ledger',
    updated_at: 'a',
    covered_weeks: [1],
    lessons_index: [
      { lesson_id: 'a', week_number: 1, title: 'a', topic_tags: ['a'], published_at: 'a' },
    ],
    exercises_index: [
      {
        exercise_id: 'a',
        group_slug: 'a',
        block_type: 'mcq',
        concept_tags: ['a'],
        created_at: 'a',
      },
    ],
  },
  {
    ...HEADER,
    slot_key: 'log:qa',
    file_type: 'qa_audit_log',
    updated_at: 'a',
    entries: [
      {
        audit_id: 'a',
        audited_at: 'a',
        target_type: 'lesson',
        target_id: 'a',
        decision: 'PASS',
        total_score: 90,
        layer_scores: {
          schema_syntax: 25,
          factual_accuracy: 45,
          anti_duplication: 10,
          level_fit: 10,
        },
      },
    ],
  },
  {
    ...HEADER,
    slot_key: 'log:pipeline',
    file_type: 'pipeline_config',
    updated_at: 'a',
    status: 'active',
    core_skills: ['a'],
    custom_skills: [],
    scheduled_tasks: [{ task_id: 'a', name: 'a', cadence: 'a', days: ['Mon'], enabled: true }],
  },
  {
    ...HEADER,
    slot_key: 'log:guidelines',
    file_type: 'teaching_guidelines',
    revision: 1,
    updated_at: 'a',
    guidelines: [
      {
        guideline_id: 'a',
        rule: 'a',
        applies_to: 'all',
        rationale: 'a',
        source_feedback_ids: ['a'],
        priority: 'normal',
        status: 'active',
        created_at: 'a',
        updated_at: 'a',
      },
    ],
    decisions: [
      {
        feedback_id: 'a',
        decision: 'adopted',
        reason: 'a',
        guideline_id: 'a',
        decided_at: 'a',
      },
    ],
  },
]

const PROGRESS = [
  {
    kind: 'attempt',
    attempt: {
      attempt_id: 'a',
      exercise_id: 'a',
      source_type: 'inline_lesson',
      source_id: 'a',
      block_type: 'mcq',
      concept_tags: ['a'],
      is_correct: true,
      score_pct: 100,
      time_spent_seconds: 1,
      attempted_at: '2026-01-01T00:00:00Z',
    },
  },
  {
    kind: 'lesson',
    log: {
      lesson_id: 'a',
      week_number: 1,
      status: 'completed',
      started_at: '2026-01-01T00:00:00Z',
      completed_at: '2026-01-01T00:00:00Z',
      time_spent_seconds: 1,
    },
  },
]

const FEEDBACK = {
  feedback_id: 'warm-up-1',
  scope: 'lesson',
  lesson_id: 'a',
  categories: ['error'],
  comment: 'a',
}

const SETTINGS = {
  paused: false,
  notification_config: {
    enabled: true,
    recipient_emails: ['a@example.com'],
    excluded_emails: [],
    app_url: 'https://example.com',
  },
}

const MESSAGE = { notice_id: 'warm-up-1', body: 'a', user_ids: ['a'] }

const ROUNDS = 10

/** Returns the last results, so that a test can tell when the samples no longer fit the schemas. */
export function warmUp() {
  const lessonText = JSON.stringify(LESSON, null, 2).replace(
    ',\n  "week_number"',
    '\n  "week_number"',
  )
  const planText = JSON.stringify(COURSE_PLAN)
  const plan = COURSE_PLAN as unknown as CoursePlan
  const check = (slot_key: string, file_type: string, text: string) =>
    checkFile(text, { slot_key, file_type, plan, knownIds: [], feedbackIds: new Set(['a']) })
  const others = OTHER_FILES.map((file) => ({ ...file, text: JSON.stringify(file) }))
  const run = () => ({
    lesson: check('lesson:W01_S01', 'lesson', lessonText),
    coursePlan: checkCoursePlan(planText),
    progress: PROGRESS.map((op) => readOp(op, [], [])),
    feedback: checkFeedback(FEEDBACK).success,
    settings: checkSettings(SETTINGS).success,
    message: checkMessage(MESSAGE).success,
    others: others.map((file) => check(file.slot_key, file.file_type, file.text)),
  })
  let results = run()
  for (let i = 1; i < ROUNDS; i++) results = run()
  return results
}
