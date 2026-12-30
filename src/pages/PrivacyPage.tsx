import type { ReactNode } from 'react'

import { hasCloud } from '../services/cloud/api'

const linkClass = 'font-medium text-accent-ink underline'

/** Google requires this page, linked from the home page, before anyone can sign in. */
export function PrivacyPage() {
  const contact = import.meta.env.VITE_CONTACT_EMAIL
  return (
    <article className="max-w-prose space-y-8 break-words">
      <header>
        <h1 className="text-2xl font-bold">Chính sách quyền riêng tư</h1>
        <p className="mt-2 text-sm text-muted">
          Cập nhật ngày {hasCloud ? '30/12/2026' : '26/12/2026'}
        </p>
        <p className="mt-4">
          {hasCloud
            ? 'Learning OS là ứng dụng học tập, mở các lớp học lưu trên Google Drive hoặc trong kho online của ứng dụng. Kho online chỉ giữ dữ liệu của các lớp online, như mô tả bên dưới. Ứng dụng không quảng cáo và không theo dõi bạn.'
            : 'Learning OS là ứng dụng học tập chạy ngay trong trình duyệt, mở các lớp học lưu trên Google Drive. Ứng dụng không có máy chủ thu thập dữ liệu, không quảng cáo và không theo dõi bạn.'}
        </p>
      </header>

      <Part title="Dữ liệu Google mà ứng dụng dùng">
        <p>Lớp mẫu không cần đăng nhập. Khi bạn đăng nhập, ứng dụng dùng:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Địa chỉ email và tên</strong> để ghi tiến độ đúng người và để lớp gửi email nhắc
            bài cho bạn.
          </li>
          <li>
            <strong>Các file Drive bạn tự chọn</strong> trong cửa sổ của Google: bài học, kế hoạch,
            bài tập, cài đặt, nhật ký và tiến độ của lớp. Ứng dụng chỉ ghi vào file tiến độ và phần
            cài đặt thông báo, và không xem được file khác.
          </li>
          <li>
            <strong>Các file ứng dụng tạo cho lớp riêng tư của bạn:</strong> khi bạn tạo lớp từ
            course_plan.json, ứng dụng tạo một thư mục trong Drive của bạn, đọc bài do Gemini ghi vào
            đó và cập nhật danh sách file, thông tin lớp, tiến độ và góp ý. Các dữ liệu này không gửi
            lên máy chủ của ứng dụng.
          </li>
        </ul>
        <p>
          Nếu bạn nhập Google Client ID riêng trong Cài đặt, ứng dụng xin quyền với toàn bộ Drive.
          Khi đó ứng dụng vẫn chỉ đọc các thư mục lớp bạn thêm và chỉ ghi những file nêu trên.
        </p>
        <p>
          Dữ liệu Google chỉ dùng cho các việc trên. Ứng dụng không bán dữ liệu, không dùng cho
          quảng cáo và không dùng để huấn luyện AI.
        </p>
      </Part>

      {hasCloud && <OnlineClasses />}

      <Part title={hasCloud ? 'Ai thấy tiến độ của bạn trong lớp Drive' : 'Ai thấy tiến độ của bạn'}>
        <p>
          Khi bạn bật đồng bộ, file tiến độ của lớp trên Drive lưu email, tên, thời gian học, bài đã
          làm, điểm, mức tự tin và ghi chú buổi học của bạn. Chủ lớp và{' '}
          <strong>bất kỳ ai mở được file đó</strong> đều xem được. Nếu bạn để thư mục lớp riêng
          tư, chỉ có bạn. Nếu file cho mọi người có link chỉnh sửa, họ cũng sửa hoặc xóa được.
        </p>
        <p>Nếu không đăng nhập, tiến độ chỉ nằm trên máy của bạn.</p>
      </Part>

      <Part title="Dữ liệu lưu trên máy">
        <p>
          Trình duyệt lưu bài học đã tải, tiến độ, từ đã tra, cài đặt, phiên đăng nhập Google và khóa
          AI nếu bạn nhập. Khóa AI không được ghi lên Drive và không nằm trong file bạn xuất ra.
        </p>
      </Part>

      <Part title="Dịch vụ khác nhận dữ liệu khi bạn dùng">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Gia sư AI:</strong> câu hỏi, phần bài đang mở và câu trả lời đang làm được gửi tới nhà cung cấp bạn
            chọn (Google Gemini, OpenAI hoặc Anthropic), bằng khóa của bạn.
          </li>
          <li>
            <strong>Dịch:</strong> đoạn văn cần dịch được gửi tới MyMemory hoặc máy chủ
            LibreTranslate bạn nhập.
          </li>
          <li>
            <strong>Từ điển:</strong> từ cần tra được gửi tới dictionaryapi.dev.
          </li>
          <li>
            <strong>Luyện nói:</strong> trình duyệt nhận dạng giọng nói và có thể gửi âm thanh tới
            hãng làm trình duyệt. Ứng dụng không lưu bản ghi âm.
          </li>
          <li>
            <strong>Chạy Python:</strong> bộ chạy được tải từ jsDelivr.
          </li>
        </ul>
        <p>
          Như mọi trang web, các dịch vụ này, Google và nơi đặt trang web thấy được địa chỉ IP của
          bạn.
        </p>
      </Part>

      <Part title="Xóa dữ liệu và thu hồi quyền">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Trên máy: gỡ từng lớp trong phần quản lý lớp, hoặc xóa dữ liệu của trang này trong trình
            duyệt để xóa tất cả. Tiến độ chưa đồng bộ sẽ mất.
          </li>
          <li>Trên Drive: nhờ chủ lớp xóa thông tin của bạn khỏi file tiến độ.</li>
          <li>
            Quyền Google: bấm Ngắt kết nối trong Cài đặt, hoặc gỡ ứng dụng ở{' '}
            <a
              href="https://myaccount.google.com/connections"
              target="_blank"
              rel="noreferrer"
              className={linkClass}
            >
              tài khoản Google
            </a>
            .
          </li>
        </ul>
      </Part>

      <Part title="Liên hệ">
        <p>
          {contact ? (
            <>
              Gửi câu hỏi về quyền riêng tư tới{' '}
              <a href={`mailto:${contact}`} className={linkClass}>
                {contact}
              </a>
              .
            </>
          ) : (
            'Hãy liên hệ người đã gửi cho bạn link lớp học hoặc link trang web này.'
          )}
        </p>
      </Part>
    </article>
  )
}

function OnlineClasses() {
  return (
    <Part title="Lớp học online">
      <p>Khi bạn đăng nhập hoặc vào lớp bằng link mời, kho online trên Cloudflare lưu:</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Của mọi thành viên:</strong> mã tài khoản Google, email, tên, lớp đã vào, kết quả
          học, góp ý và lựa chọn nhận nhắc bài.
        </li>
        <li>
          <strong>Thêm với chủ lớp:</strong> nội dung lớp, cài đặt thông báo và quyền truy cập Drive ở
          dạng mã hóa, để máy chủ đọc bài mới khi bạn đã đóng ứng dụng. Quyền này chỉ gồm file do ứng
          dụng tạo hoặc file bạn tự chọn. Học viên không phải cho quyền Drive.
        </li>
      </ul>
      <p>
        <strong>Chủ lớp xem được Gmail, kết quả học và góp ý của bạn.</strong> Máy chủ cũng chép email,
        tên và kết quả học vào thư mục lớp trên Drive của chủ lớp để Gemini của chủ lớp đọc. Góp ý
        được chủ lớp duyệt chuyển cho Gemini mà không kèm tên người gửi. Các học viên không xem được
        dữ liệu của nhau.
      </p>
      <p>
        Khi chuyển một lớp cũ sang lớp online, chủ lớp có thể nhập kết quả học từ file tiến độ của lớp
        cũ. Kết quả được giữ theo Gmail ghi trong file cho đến khi người có Gmail đó vào lớp, hoặc đến
        khi chủ lớp xóa phần đang chờ hay xóa lớp online.
      </p>
      <p>
        Khi bạn rời lớp hoặc chủ lớp cho bạn rời lớp, kết quả và góp ý của bạn trong lớp đó bị xóa
        khỏi kho online, rồi khỏi file trên Drive ở lần ghi sau. Lịch sử phiên bản của Google Docs có
        thể còn giữ bản cũ; hãy nhờ chủ lớp xóa. Chủ lớp ngắt quyền Drive hoặc xóa lớp online ở trang
        file của lớp; file trên Drive vẫn được giữ.
      </p>
    </Part>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}
