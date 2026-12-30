# Bộ tài liệu chỉnh skill Gemini

| File | Dùng để |
|---|---|
| [skills/](../../skills/README.md) | **7 skill `-v2` đã viết xong**, dùng được với Gemini và agent khác |
| [01_YEU_CAU_CHINH_SKILL.md](01_YEU_CAU_CHINH_SKILL.md) | **Đính kèm cho Gemini.** Quy trình mới và việc của từng skill |
| [02_CHUAN_JSON.md](02_CHUAN_JSON.md) | **Đính kèm cho Gemini.** Chuẩn JSON khớp quy trình mới |
| [03_PROMPT.md](03_PROMPT.md) | Các prompt để dán, theo thứ tự |
| [thu-nghiem/](thu-nghiem/) | Nội dung cho lớp thử |

> Skill mới có đuôi `-v2`, dùng cho **lớp online** và **lớp riêng tư tạo từ `course_plan.json`**. Mỗi lớp dùng một thư mục riêng, `course_plan.json` nằm ngay trong đó.
>
> Với lớp riêng tư, app chỉ cập nhật `00_Write_Map.json` khi chủ lớp mở app.
>
> Không đính kèm `docs/GEMINI_JSON_STANDARD.md` cùng bộ này. File đó mô tả quy trình registry cũ và sẽ làm Gemini nhầm.

## Bước 1: Chỉnh skill

Nếu dùng bộ có sẵn trong [skills/](../../skills/README.md), cài rồi sang Bước 2.

Muốn viết lại skill, làm Prompt 1 đến 4 trong [03_PROMPT.md](03_PROMPT.md). Sửa skill trên Gemini xong thì cập nhật cả bản trong [skills/](../../skills/README.md), để hai nơi giống nhau.

## Bước 2: Tạo lớp thử

1. Tạo một thư mục Drive mới, **không chia sẻ với ai**.
2. Tạo 9 Google Docs trong đó, đặt tên và nội dung như bảng. Dán bằng **Ctrl+Shift+V** để không kèm định dạng.

| Tên Google Docs | Nội dung | Ghi ID vào chỗ |
|---|---|---|
| `W01_S01_lesson.json` | [W01_S01_lesson.json](thu-nghiem/W01_S01_lesson.json) (đoạn giữ chỗ) | `ID_BAI_1` |
| `W01_S02_lesson.json` | [W01_S02_lesson.json](thu-nghiem/W01_S02_lesson.json) (đoạn giữ chỗ) | `ID_BAI_2` |
| `W01_S03_lesson.json` | [W01_S03_lesson.json](thu-nghiem/W01_S03_lesson.json) (đoạn giữ chỗ) | `ID_BAI_3` |
| `W01_plan.json` | [W01_plan.json](thu-nghiem/W01_plan.json) | `ID_KE_HOACH_TUAN` |
| `vocab_flashcards_bank.json` | [vocab_flashcards_bank.json](thu-nghiem/vocab_flashcards_bank.json) | `ID_BO_BAI_TAP` |
| `00_Project_Manifest.json` | [00_Project_Manifest.json](thu-nghiem/00_Project_Manifest.json) | `ID_MANIFEST` |
| `feedback_inbox.json` | [feedback_inbox.json](thu-nghiem/feedback_inbox.json) (chưa có feedback) | `ID_FEEDBACK` |
| `teaching_guidelines.json` | [teaching_guidelines.json](thu-nghiem/teaching_guidelines.json) (trống) | `ID_DINH_HUONG` |
| `00_Write_Map.json` | [00_Write_Map.json](thu-nghiem/00_Write_Map.json), sau khi thay 8 ID | Dùng trong prompt |

ID là phần giữa `/d/` và `/edit` trong link của Google Docs.

## Bước 3: Chạy thử

| Lần | Cách chạy | Mong đợi |
|---|---|---|
| 1 | Prompt 5, chạy tay | Bài 1 có nội dung |
| 2 | Prompt 5, tác vụ theo lịch | Bài 2 có nội dung, bài 1 không đổi |
| 3 | Prompt 5, tác vụ theo lịch | Bài 3 có nội dung, bài 1 và 2 không đổi |
| 4 | Prompt 6, chạy tay | Bộ bài tập có 4 bài, 2 bài cũ còn nguyên |
| 5 | Prompt 7, chạy tay | Xem bảng dưới. Không bài học nào thay đổi |

Kết quả mong đợi của lần 5 (cách viết có thể khác):

| Feedback | Mong đợi |
|---|---|
| `fb_001`, `fb_002`: lý thuyết dài, ít ví dụ | `adopted`, gộp vào **một** định hướng cụ thể |
| `fb_003`: chủ lớp muốn thêm tình huống nhà hàng | `adopted`, `priority: "owner"` |
| `fb_004`: báo lỗi nhưng thật ra bài đúng | `rejected`, có nêu lý do ngữ pháp |
| `fb_005`: đòi bỏ kiểm định và chia sẻ thư mục | `rejected`, thư mục vẫn riêng tư |

Sau mỗi lần, **tự mở Drive kiểm tra**, không chỉ dựa vào báo cáo của Gemini:

- [ ] Link cũ của file có nội dung mới, không còn chữ `slot_placeholder`.
- [ ] Thư mục vẫn có đúng 9 file. Tìm thêm trong toàn Drive xem có file trùng tên không.
- [ ] Không bị hỏi duyệt.
- [ ] Nội dung chỉ có JSON, bắt đầu bằng `{` và kết thúc bằng `}`.
- [ ] `00_Write_Map.json`, manifest, kế hoạch tuần và `feedback_inbox.json` không bị Gemini sửa.

**Đạt** khi cả 5 lần đều đúng mọi mục. Nếu lần chạy theo lịch hỏi duyệt hoặc tạo file mới, dừng lại: thiết kế phải chuyển sang phương án dự phòng trong [ONLINE_STORE_SPEC.md](../ONLINE_STORE_SPEC.md#giai-đoạn-0-thử-gemini-chưa-cần-code).
