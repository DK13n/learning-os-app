import { Bell, BookOpen, Dumbbell, NotebookPen, Settings, UserRound, UsersRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Tile } from '../components/Art'
import { Fold } from '../components/guide/Fold'
import { buttonClass } from '../components/ui'
import { PASS_PCT } from '../lib/grading/score'
import { hasCloud } from '../services/cloud/api'
import { DAILY_GOAL } from '../services/drive/progressMerge'

interface Topic {
  title: string
  Icon: typeof Bell
  /** Only where the online store is installed. */
  isOnline?: boolean
  items: [question: string, answer: ReactNode][]
}

/** What the app can do, in the order people meet it. Names in bold are what the buttons say. */
const topics: Topic[] = [
  {
    title: 'Vào lớp',
    Icon: UserRound,
    items: [
      ...(hasCloud
        ? ([
            [
              'Vào lớp bằng link mời',
              <p>
                Mở link chủ lớp gửi, đăng nhập Google rồi bấm <b>Vào lớp</b>. App không xin quyền Drive của
                bạn. Chủ lớp xem được Gmail và kết quả học của bạn.
              </p>,
            ],
          ] as Topic['items'])
        : []),
      [
        'Đổi lớp, thêm lớp',
        <p>
          Bấm tên lớp ở góc trên bên trái để đổi lớp. Chọn <b>Thêm lớp học</b> để vào lớp mới, hoặc{' '}
          <b>Tất cả lớp</b> để xem hết các lớp và mở lớp mẫu.
        </p>,
      ],
      [
        'Học khi mất mạng',
        <p>
          Bài đã tải vẫn mở được. Kết quả lưu trên máy và tự gửi khi có mạng lại. Với lớp riêng tư, bạn có
          thể phải bấm kết nối lại Google trước.
        </p>,
      ],
      [
        'Đưa app ra màn hình chính',
        <p>
          iPhone: mở bằng Safari, bấm Chia sẻ rồi Thêm vào MH chính. Android và máy tính: mở menu của Chrome
          rồi chọn cài đặt ứng dụng.
        </p>,
      ],
    ],
  },
  {
    title: 'Học bài',
    Icon: BookOpen,
    items: [
      [
        'Xem lộ trình',
        <p>
          <b>Lộ trình</b> chia bài theo tuần. Buổi nào còn bỏ lại được đánh dấu, và app gợi ý buổi nên học
          trước.
        </p>,
      ],
      [
        'Hoàn thành một buổi',
        <p>
          Làm các bài tập ở cuối bài rồi bấm <b>Hoàn thành buổi học</b>. Bạn vẫn hoàn thành được khi còn bài
          chưa làm.
        </p>,
      ],
      [
        'Tra nhanh một từ hoặc một đoạn',
        <p>
          Bôi đen chữ trong bài. Một thanh nhỏ hiện ra để dịch, tra từ điển, nghe đọc, ghi vào sổ tay hoặc
          hỏi AI.
        </p>,
      ],
      ...(hasCloud
        ? ([
            [
              'Góp ý về bài',
              <p>
                Mở <b>Góp ý về bài này</b> ở cuối bài. Chủ lớp thấy tên bạn và duyệt trước, còn AI soạn bài
                chỉ thấy nội dung.
              </p>,
            ],
          ] as Topic['items'])
        : []),
    ],
  },
  {
    title: 'Luyện tập và tiến độ',
    Icon: Dumbbell,
    items: [
      [
        'Chọn bài để luyện',
        <p>
          Trong <b>Luyện tập</b>, làm theo bộ đề của từng tuần, bấm <b>Làm ngẫu nhiên</b> để trộn bài, hoặc{' '}
          <b>Tìm bài lẻ</b> để lọc theo dạng, độ khó và chủ đề.
        </p>,
      ],
      [
        'Ôn chỗ yếu',
        <p>
          Nút <b>Ôn chỗ yếu</b> gom các bài dưới {PASS_PCT}% và các chủ đề bạn còn yếu.
        </p>,
      ],
      [
        'Chuỗi ngày học',
        <p>
          Làm đủ {DAILY_GOAL} bài tập khác nhau trong một ngày thì ngày đó được tính vào chuỗi. Xem chuỗi,
          lịch học và mức nắm vững ở <b>Tiến độ</b>.
        </p>,
      ],
    ],
  },
  {
    title: 'Công cụ học',
    Icon: NotebookPen,
    items: [
      [
        'Sổ tay',
        <p>
          Lưu ghi chú, từ vựng và chỗ chưa hiểu theo từng bài. Sổ tay chỉ nằm trên máy này, chủ lớp không xem
          được.
        </p>,
      ],
      [
        'Từ điển, dịch, tra nhanh',
        <p>
          Bấm <b>Công cụ học</b> ở góc dưới bên phải. Có từ điển Anh - Anh, dịch, ký hiệu toán, phiên âm và cú
          pháp code.
        </p>,
      ],
      [
        'Gia sư AI',
        <p>
          Hỏi về phần đang học. Bạn cần khóa API của Gemini, OpenAI hoặc Claude, nhập trong{' '}
          <Link to="/settings/study" className="font-medium text-accent-ink underline">
            Cài đặt, Công cụ học
          </Link>
          . Khóa chỉ lưu trên trình duyệt này.
        </p>,
      ],
    ],
  },
  {
    title: 'Thông báo',
    Icon: Bell,
    isOnline: true,
    items: [
      [
        'Chuông thông báo',
        <>
          <p>
            Chuông báo bài mới và tin nhắn của chủ lớp. Chủ lớp còn thấy người học mới vào và góp ý chờ
            duyệt. Số trên chuông là số tin chưa xem.
          </p>
          <p>
            Chuông cập nhật khi bạn mở app, rồi khoảng 10 phút một lần. App đang đóng thì không có tiếng báo
            trên điện thoại.
          </p>
        </>,
      ],
      [
        'Bật hoặc tắt thông báo của một lớp',
        <p>
          Bấm <b>Quản lý lớp</b>, tìm mục <b>Thông báo cho bạn</b>. Chuông và Gmail nhắc bài có công tắc
          riêng. Chủ lớp không bật lại thay bạn được.
        </p>,
      ],
    ],
  },
  {
    title: 'Dành cho chủ lớp',
    Icon: UsersRound,
    isOnline: true,
    items: [
      [
        'Mời và xem người học',
        <p>
          Bấm <b>Quản lý lớp</b> ở thanh điều hướng, rồi bấm nút <b>Quản lý lớp</b> trong bảng vừa mở. Trang này
          có link mời và danh sách thành viên với Gmail, số buổi đã học và lần học gần nhất.
        </p>,
      ],
      [
        'Chọn ai nhận Gmail nhắc bài',
        <p>
          Dùng công tắc cạnh từng người, hoặc <b>Bật Gmail nhắc bài cho tất cả</b>. Email do AI soạn bài của
          bạn gửi theo lịch, nên chỉ có khi bạn đã đặt lịch.
        </p>,
      ],
      [
        'Gửi thông báo cho lớp',
        <p>
          Cũng ở trang đó, viết tin ở <b>Gửi thông báo cho lớp</b>, rồi gửi cho tất cả hoặc chọn từng người.
          Tin hiện ở chuông của họ. Gửi nhầm thì mở <b>Tin đã gửi</b> để thu hồi.
        </p>,
      ],
      [
        'Duyệt góp ý',
        <p>
          Mở <b>Góp ý</b> trong Quản lý lớp. Góp ý bạn duyệt được chuyển cho AI, không kèm tên người gửi.
        </p>,
      ],
    ],
  },
  {
    title: 'Cài đặt',
    Icon: Settings,
    items: [
      [
        'Đổi giao diện, âm thanh, giọng đọc',
        <p>
          Vào{' '}
          <Link to="/settings/display" className="font-medium text-accent-ink underline">
            Cài đặt, Giao diện và giọng đọc
          </Link>
          . Bấm dấu (!) cạnh mỗi mục để xem giải thích.
        </p>,
      ],
      [
        'Bài mới chưa hiện',
        <p>
          Mở <b>Quản lý lớp</b>, bấm <b>Làm mới lớp học</b>. Cách này không làm mất tiến độ.
        </p>,
      ],
    ],
  },
]

export function FeaturesPage() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">Hướng dẫn dùng app</h1>
      <p className="mt-1 text-sm text-muted">Bấm vào từng mục để đọc cách làm.</p>
      {topics
        .filter((topic) => hasCloud || !topic.isOnline)
        .map(({ title, Icon, items }, i) => (
          <section key={title} className="mt-8 space-y-2">
            <div className="mb-3 flex items-center gap-3">
              <Tile tone={(i % 4) + 1}>
                <Icon size={20} aria-hidden />
              </Tile>
              <h2 className="text-lg font-semibold">{title}</h2>
            </div>
            {items.map(([question, answer]) => (
              <Fold key={question} title={question}>
                {answer}
              </Fold>
            ))}
          </section>
        ))}
      <section className="panel mt-8 space-y-3 p-5">
        <h2 className="font-semibold">Muốn tự tạo lớp với AI?</h2>
        <Link to="/guide" className={buttonClass('secondary')}>
          Hướng dẫn tạo lớp
        </Link>
      </section>
    </div>
  )
}
