import { nextLesson } from '../../../worker/src/content/writeMap'
import { fileOf, type PlannedClass } from './state'

/** What to tell Gemini, in the words of docs/gemini/03_PROMPT.md. */

export const taskLabels = {
  fix: 'Sửa file bị lỗi',
  week: 'Soạn kế hoạch tuần tiếp theo',
  lesson: 'Soạn bài học tiếp theo',
  check: 'Kiểm định bài nháp',
  publish: 'Đăng bài đã kiểm định',
  schedule: 'Lấy bộ lịch chạy tự động',
}
export type Task = keyof typeof taskLabels

/** The most useful thing to ask for now; undefined when every lesson is out. */
export function nextTask(planned: PlannedClass): Task | undefined {
  const files = planned.files.filter((file) => file.in_plan)
  if (files.some((file) => file.status === 'invalid')) return 'fix'
  const lesson = nextLesson(files)
  if (!lesson) return undefined
  if (lesson.status === 'draft') return 'check'
  const week = Number(lesson.slot_key.match(/W(\d+)/)?.[1])
  return fileOf(planned, `plan:${week}`)?.status === 'empty' ? 'week' : 'lesson'
}

const inPlace = 'Ghi đè đúng file có sẵn. Không tạo file mới. Nếu không ghi đè được, dừng và báo.'

export function promptFor(task: Task, writeMapId: string): string {
  const open = `Mở file 00_Write_Map.json trên Google Drive có ID: ${writeMapId}`
  const write = (skill: string, work: string) =>
    `Dùng skill ${skill}.\n${open}\nLàm theo QUY TẮC GHI FILE LEARNING OS và ${work}.\n${inPlace}`
  const review = (work: string) =>
    `Dùng skill learning-qa-publisher-v2.\n${open}\nViệc cần làm: ${work}\nChỉ làm đúng việc này rồi dừng. ${inPlace}`
  switch (task) {
    case 'fix':
      return `${open}
Với từng slot trong next.fix:
1. Đọc errors và nội dung hiện tại của file.
2. Sửa đúng chỗ lỗi, kiểm tra cả các chỗ cùng loại trong file, giữ nguyên mọi ID.
3. Ghi đè file đó và đọc lại.
${inPlace}`
    case 'week':
      return write('learning-weekly-planner-v2', 'soạn kế hoạch tuần tiếp theo')
    case 'lesson':
      return write('learning-lesson-author-v2', 'soạn đúng MỘT bài tiếp theo')
    case 'check':
      return review('KIỂM ĐỊNH BÀI HỌC')
    case 'publish':
      return review('ĐĂNG BÀI HỌC')
    case 'schedule':
      return `Dùng skill learning-pipeline-orchestrator-v2.
${open}
Tôi sẽ đặt lịch bằng: Gemini web
Hỏi tôi ngày học, giờ học và múi giờ nếu chưa biết.
Xuất đủ 4 thẻ lịch A, B, C1, C2 và chuỗi lệnh chạy thử, đã điền sẵn ID thật.
Chỉ xuất lệnh để tôi tự dán. Không tự tạo, bật hay tắt lịch nào.`
  }
}
