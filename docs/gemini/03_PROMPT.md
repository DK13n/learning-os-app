# Bộ prompt cho Gemini

Dùng theo thứ tự, trong **cùng một cuộc trò chuyện** cho Prompt 1 đến 4. Đính kèm `01_YEU_CAU_CHINH_SKILL.md` và `02_CHUAN_JSON.md` ở Prompt 1. Thay phần trong dấu `<...>` trước khi gửi.

## Prompt 1: Rà soát, chưa sửa

```text
Tôi muốn chỉnh các skill Learning OS sang quy trình ghi đè vào file do web app
tạo sẵn. Tôi đính kèm hai file:
- 01_YEU_CAU_CHINH_SKILL.md: yêu cầu về quy trình.
- 02_CHUAN_JSON.md: chuẩn bắt buộc cho mọi file JSON.

Hãy đọc hết cả hai file, rồi đọc nội dung hiện tại của 6 skill:
learning-project-architect, learning-pipeline-orchestrator,
learning-weekly-planner, learning-lesson-author, learning-exercise-builder,
learning-qa-publisher.

CHƯA sửa hay tạo gì. Chỉ trả về:
1. Bảng: tên skill | chỗ trái yêu cầu (trích nguyên câu) | sẽ đổi thành gì.
2. Các tùy chỉnh riêng của tôi trong skill mà bạn sẽ giữ lại.
3. Skill nào bạn không đọc được. Nếu có, yêu cầu tôi dán nội dung, không đoán.
4. Chỗ nào hai file mâu thuẫn hoặc chưa rõ.

Nếu không đọc được trọn vẹn file đính kèm nào, hãy nói ngay.
```

## Prompt 2: Viết từng skill

Gửi một lần cho **mỗi** skill, theo thứ tự ở Prompt 1. Làm từng skill giúp Gemini không tóm tắt mất ràng buộc.

```text
Viết skill <TÊN SKILL>-v2 theo mục 4, 5 và 6 của 01_YEU_CAU_CHINH_SKILL.md.

Bắt buộc:
- Tạo bản mới có đuôi -v2. Không sửa, không xóa skill cũ. Không đụng tới lịch.
- Khối "QUY TẮC GHI FILE LEARNING OS" chép nguyên văn, trừ khi skill này là
  learning-project-architect.
- Nếu skill là learning-weekly-planner hoặc learning-lesson-author, chép nguyên văn
  cả khối "XỬ LÝ FEEDBACK LEARNING OS".
- Phần JSON chép nguyên khối kiểu dữ liệu và ví dụ từ 02_CHUAN_JSON.md cho đúng
  loại file skill này ghi. Không đổi tên trường, không thêm trường, không rút gọn.
- Giữ phương pháp soạn bài và các tùy chỉnh riêng của tôi.

Trả về:
1. TOÀN BỘ nội dung skill trong một khối, không viết "giữ nguyên như cũ".
2. Danh sách thay đổi so với bản cũ.
3. Nói rõ bạn đã tự lưu skill được hay tôi phải tự dán vào.
```

## Prompt 3: Kiểm tra chéo

```text
Đọc lại bản đã lưu của cả 6 skill -v2, không dựa vào trí nhớ. Đối chiếu từng mục
trong phần 7 "Tiêu chí nghiệm thu" của 01_YEU_CAU_CHINH_SKILL.md.

Trả về bảng: tiêu chí | đạt hay không | trích câu làm bằng chứng | skill liên quan.
Không ghi "đạt" nếu không trích được bằng chứng.

Sau đó kiểm tra riêng: mọi tên trường và giá trị enum trong 6 skill có đúng từng
chữ với 02_CHUAN_JSON.md không. Liệt kê mọi chỗ khác.

Có mục không đạt thì đề xuất cách sửa và chờ tôi đồng ý.
```

## Prompt 4: Sửa các mục chưa đạt

```text
Sửa các mục chưa đạt vừa nêu trong skill -v2. Chỉ sửa đúng các chỗ đó.
In lại toàn bộ nội dung của skill đã sửa, rồi chạy lại phần kiểm tra chéo.
```

## Prompt 5: Thử ghi đè bài học

Chuẩn bị file thử theo [README.md](README.md) trước. Gửi trong **cuộc trò chuyện mới**. Dùng đúng nội dung này cho cả lần chạy tay lẫn tác vụ theo lịch.

```text
Dùng skill learning-lesson-author-v2.
Mở file 00_Write_Map.json trên Google Drive có ID: <ID FILE 00_Write_Map.json>
Làm theo QUY TẮC GHI FILE LEARNING OS và soạn đúng MỘT bài tiếp theo.

Đây là lớp thử, danh sách trạng thái không tự cập nhật. Vì vậy phải đọc file đích
để biết bài đã soạn hay chưa. Lớp thử không có feedback mới: không mở
feedback_inbox.json và teaching_guidelines.json. Chỉ đọc danh sách, kế hoạch tuần
và file đích, mỗi file một lần.

Ghi đè đúng file có sẵn. Nếu không ghi đè được hoặc bị yêu cầu duyệt, dừng và báo.
Không tạo file thay thế.

Kết thúc bằng mẫu báo cáo trong skill.
```

## Prompt 6: Thử nối bài tập

```text
Dùng skill learning-exercise-builder-v2.
Mở file 00_Write_Map.json trên Google Drive có ID: <ID FILE 00_Write_Map.json>
Thêm đúng 2 bài tập cho bài W01_S01 vào slot bank:vocab_flashcards.

Giữ nguyên mọi bài đang có. Trong báo cáo, ghi số bài trước khi ghi, số bài sau khi
đọc lại, và danh sách exercise_id sau khi ghi.
```

## Prompt 7: Thử xử lý feedback

Trước khi gửi, thay nội dung `feedback_inbox.json` bằng [feedback_inbox_mau.json](thu-nghiem/feedback_inbox_mau.json).

```text
Dùng skill learning-lesson-author-v2.
Mở file 00_Write_Map.json trên Google Drive có ID: <ID FILE 00_Write_Map.json>
Chỉ thực hiện khối XỬ LÝ FEEDBACK LEARNING OS, từ bước 1 đến bước 6.
Không soạn hay sửa bài học nào trong lần này.

Báo cáo:
1. Bảng: feedback_id | quyết định | lý do | guideline_id.
2. Toàn bộ định hướng đang active sau khi đọc lại file.
3. Có tạo file mới hoặc bị yêu cầu duyệt không.
```

## Prompt 8: Tạo kế hoạch cho khóa mới

Chỉ dùng khi web app đã có chức năng **Tạo lớp**.

```text
Dùng skill learning-project-architect-v2 để lập khóa học:
- Chủ đề và mục tiêu: <...>
- Trình độ hiện tại và cần đạt: <...>
- Số tuần, số buổi mỗi tuần, số phút mỗi buổi: <...>
- Ngôn ngữ giảng dạy: <...>

Trước tiên trình bày kế hoạch để tôi duyệt. Sau khi tôi đồng ý, tạo đúng hai file
trong một thư mục mới, riêng tư, chỉ dùng cho khóa này: bản đọc và course_plan.json theo mục 2.1 của
02_CHUAN_JSON.md. Không tạo file nào khác.

Đọc lại course_plan.json từ Drive, kiểm tra theo mục 6, rồi gửi tôi link thư mục và hai file.
```

## Prompt 9: Sửa file bị web app báo lỗi

```text
Mở 00_Write_Map.json có ID: <ID>. Với từng slot trong next.fix:
1. Đọc errors và nội dung hiện tại của file.
2. Đối chiếu mục tương ứng trong 02_CHUAN_JSON.md.
3. Sửa đúng chỗ lỗi, kiểm tra cả các chỗ cùng loại trong file, giữ nguyên mọi ID.
4. Ghi đè file đó và đọc lại.

Báo cáo: slot_key | lỗi | đã sửa thế nào | JSON đọc lại hợp lệ hay không.
```

## Prompt 10: Tách lượt trong skill kiểm định

Chỉ cần khi đã viết skill `-v2` trước ngày 2026-12-30. Đính kèm bản mới của `01_YEU_CAU_CHINH_SKILL.md` và `02_CHUAN_JSON.md`.

```text
Tôi đính kèm bản mới của 01_YEU_CAU_CHINH_SKILL.md và 02_CHUAN_JSON.md.
Sửa đúng hai skill:
- learning-qa-publisher-v2: theo mục 4.6. Mỗi lần chạy chỉ làm MỘT trong ba việc:
  KIỂM ĐỊNH BÀI HỌC, ĐĂNG BÀI HỌC, KIỂM ĐỊNH BÀI TẬP.
- learning-pipeline-orchestrator-v2: theo mục 4.2, tác vụ B chia thành B1 đến B5.

Giữ nguyên mọi phần khác, nhất là khối QUY TẮC GHI FILE LEARNING OS và cách kiểm
định 4 lớp. Không đụng skill cũ. Không tạo, bật hay sửa tác vụ theo lịch.

Trả về toàn bộ nội dung hai skill sau khi sửa, và nói rõ bạn đã tự lưu được hay tôi
phải tự dán vào.
```

## Prompt 11: Kiểm định và đăng

Gửi từng lệnh trong một cuộc trò chuyện mới, lệnh trước xong mới gửi lệnh sau. Thay `<VIỆC>` bằng một trong ba dòng:

- `KIỂM ĐỊNH BÀI HỌC`
- `ĐĂNG BÀI HỌC`
- `KIỂM ĐỊNH BÀI TẬP trong slot bank:vocab_flashcards`

```text
Dùng skill learning-qa-publisher-v2.
Mở file 00_Write_Map.json trên Google Drive có ID: <ID FILE 00_Write_Map.json>
Việc cần làm: <VIỆC>
Chỉ làm đúng việc này rồi dừng. Ghi đè đúng file có sẵn, không tạo file mới.
Nếu không ghi đè được hoặc bị yêu cầu duyệt, dừng và báo.
Kết thúc bằng mẫu báo cáo trong skill.
```
