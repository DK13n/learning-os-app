import type { BlockType, InteractiveBlockType } from '../schemas'
import { CloudError } from '../services/cloud/api'
import { DriveError, InvalidFileError, type DriveErrorCode } from '../services/drive/errors'
import { ToolError, type ToolErrorCode } from '../services/tools/errors'

const byCode: Record<DriveErrorCode, string> = {
  auth_required: 'Cần đăng nhập Google và cho phép truy cập Drive.',
  config_missing: 'Ứng dụng chưa có Google Client ID hoặc API key.',
  conflict: 'Có người khác đang ghi cùng lúc. Hãy thử lại sau ít giây.',
  forbidden: 'Google Drive từ chối truy cập.',
  http: 'Google Drive đang gặp lỗi. Hãy thử lại sau.',
  invalid_folder_link: 'Đây không phải link thư mục Google Drive.',
  network: 'Không kết nối được. Hãy kiểm tra mạng.',
  not_found: 'Không tìm thấy lớp học trong thư mục này. Hãy kiểm tra link và quyền xem thư mục.',
  rate_limited: 'Google Drive đang giới hạn lượt gọi. Hãy thử lại sau ít phút.',
}

const byReason: Record<string, string> = {
  old_class:
    'Lớp kiểu cũ này không còn được hỗ trợ. Bạn vẫn xem được bài đã tải, hoặc gỡ lớp khỏi máy.',
  class_not_found:
    'Không thấy lớp này trong tài khoản Google đang dùng. Hãy kết nối bằng tài khoản đã tạo lớp.',
  plan_not_found:
    'Không tìm thấy course_plan.json của lớp này. Hãy khôi phục file từ thùng rác của Drive.',
  not_a_folder: 'Mục vừa chọn không phải thư mục. Hãy chọn thư mục lớp.',
  online_class_folder:
    'Thư mục này là của một lớp online nên không tạo lớp riêng tư ở đây được. Hãy chọn thư mục khác.',
  inside_class_folder: 'Đây là thư mục con của một lớp. Hãy chọn đúng thư mục lớp.',
  folder_occupied:
    'Thư mục này đã có file của một lớp khác. Ứng dụng không ghi đè lên các file đó. Hãy chọn thư mục khác.',
  plan_outside_folder:
    'File vừa chọn không nằm trong thư mục lớp. Hãy chọn course_plan.json ở ngay trong thư mục đó.',
  still_creating: 'App đang tạo file cho lớp. Hãy thử lại sau ít phút.',
  popup_closed: 'Bạn đã đóng cửa sổ Google trước khi hoàn tất.',
  popup_failed_to_open: 'Trình duyệt đã chặn cửa sổ Google. Hãy cho phép popup rồi thử lại.',
}

const byToolCode: Record<ToolErrorCode, string> = {
  http: 'Dịch vụ không xử lý được yêu cầu.',
  invalid_key: 'Khóa API không được chấp nhận. Hãy kiểm tra lại trong Cài đặt.',
  model_not_found: 'Không tìm thấy model này. Hãy chọn model khác trong Cài đặt.',
  network: 'Không kết nối được. Hãy kiểm tra mạng.',
  not_found: 'Không tìm thấy từ này trong từ điển.',
  overloaded: 'Dịch vụ đang quá tải hoặc gặp lỗi. Hãy thử lại sau.',
  quota: 'Đã hết lượt dùng của dịch vụ. Hãy thử lại sau.',
}

export function errorMessage(error: unknown): string {
  if (error instanceof ToolError) {
    return error.detail ? `${byToolCode[error.code]} (${error.detail})` : byToolCode[error.code]
  }
  if (error instanceof CloudError) return error.message
  if (error instanceof DriveError) return byReason[error.reason ?? ''] ?? byCode[error.code]
  if (error instanceof InvalidFileError) {
    const { filename, issues } = error.problem
    const detail = issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ')
    return `File ${filename} không đúng định dạng. ${detail}`
  }
  return 'Đã có lỗi ngoài dự kiến. Hãy tải lại trang.'
}

export const domainLabels: Record<string, string> = {
  language: 'Ngôn ngữ',
  math: 'Toán',
  programming: 'Lập trình',
  science: 'Khoa học',
  business: 'Kinh doanh',
  general: 'Tổng hợp',
}

export const blockTypeLabels: Record<InteractiveBlockType, string> = {
  mcq: 'Trắc nghiệm',
  fill_blank: 'Điền vào chỗ trống',
  matching: 'Ghép cặp',
  ordering: 'Sắp xếp',
  flashcard_deck: 'Thẻ ghi nhớ',
  speaking_practice: 'Luyện nói',
  code_exercise: 'Viết code',
}

/** Names for every block, including the ones that are only read. */
export const allBlockLabels: Record<BlockType, string> = {
  ...blockTypeLabels,
  markdown_math: 'Nội dung',
  visual_diagram: 'Sơ đồ',
  math_graph: 'Đồ thị',
  visual_lab: 'Mô hình',
  audio_speech: 'Bài nghe',
  code_showcase: 'Code mẫu',
}

const weekdays: Record<string, string> = {
  mon: 'Thứ 2',
  tue: 'Thứ 3',
  wed: 'Thứ 4',
  thu: 'Thứ 5',
  fri: 'Thứ 6',
  sat: 'Thứ 7',
  sun: 'Chủ nhật',
}
export const weekdayLabel = (day: string) => weekdays[day.slice(0, 3).toLowerCase()] ?? day

/** Agents write tags as snake_case identifiers. */
export const tagLabel = (tag: string) => tag.replaceAll('_', ' ')

const relative = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' })
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000)
  if (minutes > -1) return 'vừa xong'
  if (minutes > -60) return relative.format(minutes, 'minute')
  if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), 'hour')
  return relative.format(Math.round(minutes / 60 / 24), 'day')
}

/** Within the last seven days. */
export const isRecent = (iso: string) => Date.now() - Date.parse(iso) < 7 * 86_400_000

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('vi', { dateStyle: 'short', timeStyle: 'short' })

export const formatBytes = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toLocaleString('vi', { maximumFractionDigits: 1 })} MB`

const languages = new Intl.DisplayNames('vi', { type: 'language' })
/** `en-US` → `Tiếng Anh`. */
export function languageName(tag: string): string {
  try {
    return languages.of(tag.split('-')[0]!) ?? tag
  } catch {
    return tag
  }
}
