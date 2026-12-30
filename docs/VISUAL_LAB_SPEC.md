# Thiết kế `visual_lab`: mô hình toán tương tác (giai đoạn 1)

- **Trạng thái:** khung chung và cả ba mô hình đã viết, chờ dùng thử. Chuẩn JSON và skill đã cập nhật. Chưa phát hành.
- **Phạm vi:** khung chung và ba mô hình: ε–δ, dãy số, hội tụ đều. Phục vụ Tuần 3–5 của lớp Nền tảng Toán học.
- **Chưa làm ở giai đoạn này:** ánh xạ tuyến tính, quả cầu metric, Dₙ và đồ thị Cayley, phủ mở, cây định lý, 3D, dãy con, tổng Darboux, định lý sắp xếp lại của Riemann.

## 1. Nguyên tắc

1. **App giữ phần toán, bài học chỉ chọn mô hình và điền tham số.** Không chạy code do AI viết. Biểu thức vẫn chạy trong mathjs như `math_graph`.
2. **Hình không thay chứng minh.** Máy chỉ thử được hữu hạn điểm, nên app chỉ nói hai loại câu:
   - Tìm thấy điểm vi phạm: nêu đúng điểm đó. Đây là phản ví dụ người học có thể tự kiểm tra lại.
   - Không tìm thấy: "Chưa thấy điểm vi phạm trong các điểm đã thử. Đây chưa phải chứng minh."
3. **Người học thao tác trước, xem kết luận sau.** Kết luận chỉ hiện khi bấm nút.
4. **Đây là khối để xem, không chấm điểm.** Muốn chấm thì đặt mô hình vào `media_block` của câu `mcq`.

## 2. Hợp đồng dữ liệu

`visual_lab` là loại khối thứ 13, thuộc nhóm hiển thị. `schema_version` vẫn là `1.0.0` vì chỉ thêm, không đổi trường cũ.

```ts
interface VisualLabBase extends BaseBlock {
  block_type: "visual_lab";
  alt_text: string;            // bắt buộc: mô tả hình cho người không nhìn được
  caption?: string;
  tasks?: string[];            // tối đa 5 việc cần thử, có thể chứa $...$
  hide_conclusion?: boolean;   // ẩn nút xem kết luận; bắt buộc true trong mcq.media_block
}

type VisualLabBlock = VisualLabBase & (
  | { lab: "epsilon_delta"; params: EpsilonDeltaParams }
  | { lab: "sequence_limit"; params: SequenceLimitParams }
  | { lab: "function_sequence"; params: FunctionSequenceParams }
);

interface Range { min: number; max: number; step: number; default: number }
```

Công thức hiện dưới hình được app tự chuyển sang dạng toán, bài học không cần viết LaTeX riêng. Quy tắc chung của biểu thức: như `expr` của `math_graph`, tối đa 200 ký tự. Hàm từng khúc viết `x >= 0 ? 1 : 0`. Tên `epsilon` chỉ dùng trong `delta_expr` và `n_expr`.

### 2.1 `epsilon_delta`

Phát biểu: với mọi ε > 0 có δ > 0 sao cho mọi x thuộc miền xác định thỏa 0 < |x − a| < δ đều có |f(x) − L| < ε.

```ts
interface EpsilonDeltaParams {
  expr: string;                // f(x)
  a: number;
  limit: number;               // L
  mode: "limit" | "continuity"; // continuity: xét cả x = a, và L phải bằng f(a)
  holds: boolean;              // phát biểu trên thực sự đúng hay sai
  x_domain: [number, number];
  y_domain: [number, number];
  epsilon: Range;
  delta: Range;
  delta_expr?: string;         // δ trong chứng minh của bài, theo epsilon
}
```

- **Hình:** dải ngang quanh L, dải dọc quanh a, đồ thị f. Phần đồ thị vi phạm được tô đậm, điểm vi phạm đánh dấu ×.
- **Thao tác:** thanh ε và thanh δ. Nếu có `delta_expr`, có nút "Dùng δ của chứng minh"; δ khi đó tự đổi theo ε.
- **Khi `holds: false`:** `epsilon.default` phải là một ε₀ mà mọi δ đều thất bại.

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
  "tasks": ["Giữ $\\varepsilon = 1$, tìm một $\\delta$ không còn điểm vi phạm.", "Vì sao chứng minh cần $\\delta \\le 1$?"],
  "alt_text": "Parabol x bình phương với dải epsilon quanh 4 và dải delta quanh 2"
}
```

### 2.2 `sequence_limit`

```ts
interface SequenceLimitParams {
  expr: string;                // số hạng theo n, n bắt đầu từ 1
  accumulate?: boolean;        // true: vẽ tổng riêng của các số hạng (chuỗi số)
  view: "limit" | "cauchy" | "limsup";
  n_max: number;               // số nguyên 10..500
  y_domain: [number, number];
  limit?: number;              // bắt buộc với view "limit"
  holds?: boolean;             // bắt buộc với "limit" và "cauchy"
  epsilon?: Range;             // bắt buộc với "limit" và "cauchy"
  n_expr?: string;             // N trong chứng minh của bài, theo epsilon
  limsup?: number;             // bắt buộc với view "limsup"
  liminf?: number;             // bắt buộc với view "limsup"
}
```

| `view` | Điều kiện kiểm tra với các chỉ số từ N đến `n_max` | Người học kéo |
|---|---|---|
| `limit` | mọi n ≥ N: \|aₙ − L\| < ε | ε, N |
| `cauchy` | mọi m, n ≥ N: \|aₘ − aₙ\| < ε, tức max − min của phần đuôi < ε | ε, N |
| `limsup` | không kiểm tra; vẽ max và min của phần đuôi từ N, cùng hai đường `limsup`, `liminf` | N |

- **Quy ước n ≥ N**, không phải n > N. Với aₙ = 1/n thì `ceil(1/epsilon)` sai tại ε = 0,5 (1/2 không nhỏ hơn 0,5), phải viết `floor(1/epsilon) + 1`.
- **Thanh N dừng ở `n_max / 2`** để luôn còn phần đuôi. Nếu `n_expr` cho N lớn hơn, app nói N nằm ngoài hình.
- **Đuôi hữu hạn có thể đánh lừa.** Tổng riêng của chuỗi điều hòa từ N = 150 đến 200 chỉ chênh 0,287, nên với ε = 0,3 trông như dãy Cauchy. Vì vậy cần `holds`, và phần kết luận nói rõ app mới xem đến n = `n_max`.
- **View `limsup`** chỉ dùng cho dãy bị chặn. Max và min của phần đuôi ghi là "tính đến n = `n_max`", không gọi là sup và inf.

```json
{
  "block_id": "lab2",
  "block_type": "visual_lab",
  "lab": "sequence_limit",
  "title": "Tổng điều hòa có phải dãy Cauchy?",
  "params": {
    "expr": "1/n",
    "accumulate": true,
    "view": "cauchy",
    "holds": false,
    "n_max": 200,
    "y_domain": [0, 7],
    "epsilon": { "min": 0.1, "max": 1, "step": 0.05, "default": 0.5 }
  },
  "tasks": ["Tìm $N$ để không còn cặp vi phạm khi $\\varepsilon = 0.7$.", "So sánh $s_{2N}$ với $s_N$. Vì sao hình ở trên chưa đủ để kết luận?"],
  "alt_text": "Tổng riêng của chuỗi điều hòa tăng chậm dần nhưng không dừng"
}
```

### 2.3 `function_sequence`

```ts
interface FunctionSequenceParams {
  expr: string;                // f_n(x), theo x và n
  limit_expr: string;          // hàm giới hạn điểm f(x)
  domain: { from: number; to: number; open_from?: boolean; open_to?: boolean };
  y_domain: [number, number];
  n_max: number;               // số nguyên 5..100
  holds: boolean;              // hội tụ có đều trên domain không
  epsilon: Range;
  sup_expr?: string;           // giá trị đúng của sup|f_n − f| theo n
}
```

- **Hình:** ống rộng ε quanh f, đồ thị fₙ, vài đường fₖ mờ trước đó. Phần ra khỏi ống được đánh dấu.
- **Hai chế độ do người học chọn:**
  - *Hội tụ điểm:* chạm vào hình hoặc kéo thanh để chọn x₀. App nêu N nhỏ nhất dùng được cho x₀ đó, xét đến `n_max`.
  - *Hội tụ đều:* một n cho mọi x. App nêu điểm x có sai số lớn nhất tìm được.
- **Sup lấy từ các điểm thử chỉ là cận dưới.** Với xⁿ trên [0, 1), sup đúng luôn bằng 1; lưới 600 điểm chỉ cho 0,92 khi n = 50 và 0,04 khi n = 2000. Vì vậy app thử dày thêm sát hai đầu mút, giới hạn `n_max` ở 100, và chỉ gọi là "sup" khi có `sup_expr`.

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
  "tasks": ["Chọn $x_0 = 0.5$ rồi $x_0 = 0.9$. $N$ thay đổi thế nào?", "Có $n$ nào đưa cả đồ thị vào trong ống không?"],
  "alt_text": "Các đường x mũ n trên nửa khoảng từ 0 đến 1, luôn có phần gần 1 nằm ngoài ống epsilon"
}
```

## 3. Cách tính

Phần tính là hàm thuần trong `src/lib/labs/`, không phụ thuộc React, để kiểm thử riêng.

| Mục | Cách làm |
|---|---|
| Điểm thử của ε–δ | 2.000 điểm đều mỗi bên a, thêm a ± δ·2⁻ʲ với j = 1..20 |
| Điểm thử của dãy hàm | 600 điểm đều trên miền, thêm các điểm dày dần về hai đầu mút; không lấy đầu mút hở |
| Dãy số | Tính một lần mọi số hạng đến `n_max` rồi giữ lại |
| So sánh | Vi phạm khi sai số ≥ ε, đúng theo dấu < của định nghĩa |
| Sát biên | Sai số tương đối so với ε dưới 10⁻⁹: ghi "chạm biên, hãy so sánh bằng tay", không kết luận |
| Ngoài miền xác định | Bỏ qua điểm không có giá trị thực. Nếu mọi điểm đều vậy thì báo biểu thức lỗi |

**Mâu thuẫn với bài học.** Nếu `holds: true` mà δ hoặc N của bài vẫn bị vi phạm, hoặc sai số tìm được lớn hơn `sup_expr`, app ghi "Tham số của bài có thể sai" kèm điểm vi phạm. App không âm thầm chọn bên nào đúng.

## 4. Giao diện

- **Bố cục:** tiêu đề, hình, câu trạng thái, thanh trượt, việc cần thử, nút "Xem kết luận", chú thích.
- **Câu trạng thái** luôn có chữ, không chỉ dùng màu: "Vi phạm tại x = 2.9: |f(x) - 4| ≈ 4.41 > ε = 1." Điểm x được chọn ít chữ số nhất có thể để dễ tính lại bằng tay.
- **Phát biểu lượng từ** hiện ngay dưới hình bằng KaTeX, với ε, δ, N đang chọn được thay vào.
- **Kết luận** lấy từ `holds`: đúng hay sai, và nhắc phần chứng minh nằm trong bài.
- **Thanh trượt** cao ít nhất 44 px, có nút − và +, dùng được bằng phím mũi tên.
- **Trình đọc màn hình:** câu trạng thái đặt trong `aria-live="polite"`, chỉ đọc khi ngừng kéo.
- **Điện thoại:** hình rộng hết cột, vẫn cuộn dọc được trên hình như `math_graph`. Màu dùng `--chart-1..8` nên chạy cả nền sáng và tối.
- **Trợ giảng AI:** giá trị đang chọn được đưa vào ngữ cảnh qua `useDraft`, như bài tập đang làm dở.

## 5. Kiểm tra khi đăng bài

Zod kiểm tra kiểu và trường bắt buộc. `blockIssues` trong `worker/src/content/check.ts` kiểm tra thêm các điều sau. Hàm này dùng chung cho lớp online và lớp riêng.

- `min < max`, `step > 0`, `default` nằm trong khoảng; ε và δ có `min > 0`.
- Hai đầu của `x_domain`, `y_domain`, `domain` tăng dần.
- ε–δ: khoảng từ `a − delta.max` đến `a + delta.max` nằm trong `x_domain`.
- Dãy số: đủ các trường mà `view` cần; `liminf ≤ limsup`.
- `mcq.media_block` là `visual_lab` thì phải có `hide_conclusion: true`.

**Worker không chạy biểu thức**, vì mỗi lượt chỉ có 10 ms CPU. Biểu thức sai được bắt ở skill kiểm định và ở app: khối đó báo lỗi, phần còn lại của bài vẫn đọc được. Thêm cả ba mô hình vào `worker/src/warmUp.ts`.

## 6. Các file phải sửa

| Nhóm | File |
|---|---|
| Hợp đồng | `src/schemas/blocks.ts`, `src/schemas/common.ts`, `schemas/weekly_plan.schema.json` (danh sách loại khối), `docs/JSON_SCHEMAS.md`, `docs/SPEC.md` mục 5 |
| Phần tính (mới) | `src/lib/labs/`: `epsilonDelta.ts`, `sequence.ts`, `functionSequence.ts` |
| Hiển thị (mới) | `src/components/plot/Plane.tsx` (trục và lưới, tách từ `MathGraph.tsx`), `src/components/labs/` (mỗi mô hình một file), `src/components/blocks/VisualLab.tsx` |
| Hiển thị (sửa) | `BlockRenderer.tsx` (tải chậm), `MathGraph.tsx`, `src/lib/messages.ts` (tên "Mô hình") |
| Worker | `worker/src/content/check.ts`, `worker/src/warmUp.ts` |
| Chuẩn cho AI | `docs/gemini/02_CHUAN_JSON.md`, `docs/GEMINI_JSON_STANDARD.md`; skill `project-architect`, `lesson-author`, `exercise-builder`, `qa-publisher` |
| Bài mẫu | Một bài trong `fixtures/demo_math_code/` có đủ ba mô hình |
| Số đếm | Mọi chỗ ghi "12 loại block" thành 13, gồm cả `CLAUDE.md`. Nhóm 7 loại tương tác giữ nguyên |

Không cần thêm thư viện: vẽ bằng SVG như `math_graph`. File tải chậm được lưu sẵn nên mô hình chạy được khi mất mạng.

## 7. Kiểm thử

**Phần tính**, với đáp số đã biết:

| Trường hợp | Kết quả phải có |
|---|---|
| x² tại 2, δ = min(1, ε/5), mọi ε trên thanh | Không vi phạm |
| x² tại 2, ε = 1, δ = 1 | Vi phạm |
| Hàm bậc thang tại 0, ε = 0,5, mọi δ | Luôn vi phạm |
| sin(1/x) tại 0, L = 0, ε = 0,5, mọi δ | Luôn vi phạm |
| (x² − 4)/(x − 2) tại 2, `limit` | Không lỗi vì x = 2 không được xét |
| 1/n với N = ⌊1/ε⌋ + 1 | Không vi phạm |
| 1/n với N = ⌈1/ε⌉, ε = 0,5 | Không được báo là đạt |
| Tổng điều hòa, N = 150, `n_max` 200, ε = 0,3 | Chưa thấy vi phạm, kết luận vẫn là không Cauchy |
| (−1)ⁿ(1 + 1/n) | Đường limsup 1, liminf −1 |
| xⁿ trên [0, 1), n ≤ 60, ε ≤ 0,9 | Luôn có điểm ngoài ống |
| x/n trên [0, 1], `sup_expr` 1/n | Sai số tìm được không vượt 1/n |

**Khối và app:** nhận khối đủ trường, từ chối khối thiếu; biểu thức hỏng không làm hỏng bài; kéo thanh đổi câu trạng thái; `hide_conclusion` ẩn nút; `math_graph` cũ vẫn qua mọi test sau khi tách `Plane`; ba JSON mẫu ở mục 2 khớp giữa tài liệu và skill.

**Trên máy thật:** xem trên điện thoại và máy tính, nền sáng và tối, có và không có mạng.

## 8. Thứ tự làm và phát hành

1. Hợp đồng, kiểm tra, warm-up và test.
2. Tách `Plane`; làm khung `VisualLab` và mô hình ε–δ. **Dừng để chủ dự án dùng thử.**
3. Dãy số, rồi dãy hàm.
4. Bài mẫu, tài liệu, skill.
5. Phát hành theo đúng thứ tự: **app và Worker trước, skill sau, `course_plan.json` cuối cùng.**

Thứ tự ở bước 5 quan trọng: phiên bản hiện tại từ chối **cả bài học** nếu gặp loại khối lạ. Máy còn giữ app cũ có thể phải mở lại một, hai lần mới đọc được bài có mô hình.

Lớp mới chỉ cần có `"visual_lab"` trong `lesson_blueprint.enabled_block_types`. Lớp đang có thì thêm giá trị này vào `course_plan.json` và tăng `plan_revision`.

## 9. Mặc định cần xác nhận

| Vấn đề | Mặc định | Lựa chọn khác |
|---|---|---|
| Chấm điểm | Không, chỉ qua `mcq` | Thử thách "tìm δ" có tính điểm, để giai đoạn sau |
| Quy ước N | n ≥ N | n > N |
| Kết luận | Ẩn đến khi bấm | Hiện ngay |
| Tham số bài mâu thuẫn với phép thử | Báo cho người học | Chỉ ẩn khối |
