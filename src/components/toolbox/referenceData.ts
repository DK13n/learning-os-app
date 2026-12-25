export interface SymbolGroup {
  title: string
  /** LaTeX sources; `\square` marks a place to fill in. */
  symbols: string[]
}

export const latexGroups: SymbolGroup[] = [
  {
    title: 'Cấu trúc',
    symbols: ['\\frac{a}{b}', '\\sqrt{x}', '\\sqrt[n]{x}', 'x^{2}', 'x_{1}', '\\overline{AB}', '\\vec{v}', '|x|', '\\binom{n}{k}'],
  },
  {
    title: 'Phép toán và so sánh',
    symbols: ['\\times', '\\div', '\\cdot', '\\pm', '\\neq', '\\approx', '\\leq', '\\geq', '\\equiv', '\\infty', '^{\\circ}'],
  },
  {
    title: 'Giải tích',
    symbols: ['\\int_{a}^{b} f(x)\\,dx', '\\sum_{i=1}^{n} i', '\\prod_{i=1}^{n} i', '\\lim_{x \\to 0}', "f'(x)", '\\frac{dy}{dx}', '\\partial', '\\Delta', '\\log_{a} b', '\\ln x'],
  },
  {
    title: 'Lượng giác và hình học',
    symbols: ['\\sin x', '\\cos x', '\\tan x', '\\pi', '\\angle ABC', '\\triangle', '\\perp', '\\parallel', '\\sim', '\\cong'],
  },
  {
    title: 'Tập hợp và logic',
    symbols: ['\\in', '\\notin', '\\subset', '\\cup', '\\cap', '\\emptyset', '\\mathbb{R}', '\\mathbb{N}', '\\mathbb{Z}', '\\forall', '\\exists', '\\Rightarrow', '\\Leftrightarrow'],
  },
  {
    title: 'Chữ Hy Lạp',
    symbols: ['\\alpha', '\\beta', '\\gamma', '\\delta', '\\varepsilon', '\\theta', '\\lambda', '\\mu', '\\rho', '\\sigma', '\\varphi', '\\omega'],
  },
]

/** IPA symbol and a word that has the sound. */
export const ipaGroups: { title: string; sounds: [string, string][] }[] = [
  {
    title: 'Nguyên âm ngắn',
    sounds: [['ɪ', 'ship'], ['e', 'bed'], ['æ', 'cat'], ['ʌ', 'cup'], ['ʊ', 'book'], ['ɒ', 'hot'], ['ə', 'about'], ['i', 'happy']],
  },
  {
    title: 'Nguyên âm dài',
    sounds: [['iː', 'sheep'], ['ɑː', 'father'], ['ɔː', 'door'], ['uː', 'moon'], ['ɜː', 'bird']],
  },
  {
    title: 'Nguyên âm đôi',
    sounds: [['eɪ', 'day'], ['aɪ', 'my'], ['ɔɪ', 'boy'], ['aʊ', 'now'], ['əʊ', 'go'], ['ɪə', 'near'], ['eə', 'hair'], ['ʊə', 'tour']],
  },
  {
    title: 'Phụ âm vô thanh',
    sounds: [['p', 'pen'], ['t', 'tea'], ['k', 'key'], ['f', 'fish'], ['θ', 'think'], ['s', 'sun'], ['ʃ', 'shoe'], ['tʃ', 'chair'], ['h', 'hat']],
  },
  {
    title: 'Phụ âm hữu thanh',
    sounds: [['b', 'bad'], ['d', 'dog'], ['g', 'go'], ['v', 'van'], ['ð', 'this'], ['z', 'zoo'], ['ʒ', 'vision'], ['dʒ', 'jam'], ['m', 'man'], ['n', 'no'], ['ŋ', 'sing'], ['l', 'leg'], ['r', 'red'], ['w', 'wet'], ['j', 'yes']],
  },
]

export const codeSheets: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Python',
    rows: [
      ['Biến, in ra', 'name = "An"\nprint(f"Chào {name}")'],
      ['Điều kiện', 'if x > 0:\n    ...\nelif x == 0:\n    ...\nelse:\n    ...'],
      ['Vòng lặp', 'for i in range(5):\n    print(i)\nwhile n > 0:\n    n -= 1'],
      ['Hàm', 'def add(a, b=0):\n    return a + b'],
      ['Danh sách', 'xs = [1, 2, 3]\nxs.append(4)\nxs[-1]\n[x * 2 for x in xs if x > 1]'],
      ['Từ điển', 'd = {"a": 1}\nd.get("b", 0)\nfor k, v in d.items():\n    print(k, v)'],
      ['Bắt lỗi', 'try:\n    int("x")\nexcept ValueError as e:\n    print(e)'],
    ],
  },
  {
    title: 'JavaScript',
    rows: [
      ['Biến, in ra', 'const name = "An"\nlet n = 0\nconsole.log(`Chào ${name}`)'],
      ['Điều kiện', 'if (x > 0) {\n  ...\n} else {\n  ...\n}\nconst y = x > 0 ? 1 : -1'],
      ['Vòng lặp', 'for (let i = 0; i < 5; i++) {}\nfor (const x of xs) {}'],
      ['Hàm', 'function add(a, b = 0) {\n  return a + b\n}\nconst add = (a, b) => a + b'],
      ['Mảng', 'xs.push(4)\nxs.map((x) => x * 2)\nxs.filter((x) => x > 1)\nxs.reduce((s, x) => s + x, 0)'],
      ['Đối tượng', 'const o = { a: 1 }\nconst { a } = o\nObject.entries(o)'],
      ['Bất đồng bộ', 'const res = await fetch(url)\nconst data = await res.json()'],
    ],
  },
  {
    title: 'SQL',
    rows: [
      ['Lọc, sắp xếp', "SELECT name, age\nFROM users\nWHERE age >= 18\nORDER BY age DESC\nLIMIT 10;"],
      ['Nối bảng', 'SELECT u.name, o.total\nFROM users u\nJOIN orders o ON o.user_id = u.id;'],
      ['Gộp nhóm', 'SELECT city, COUNT(*)\nFROM users\nGROUP BY city\nHAVING COUNT(*) > 5;'],
      ['Thêm, sửa, xóa', "INSERT INTO users (name) VALUES ('An');\nUPDATE users SET age = 20 WHERE id = 1;\nDELETE FROM users WHERE id = 1;"],
    ],
  },
  {
    title: 'HTML và CSS',
    rows: [
      ['Khung trang', '<main>\n  <h1>Tiêu đề</h1>\n  <p>Đoạn văn</p>\n</main>'],
      ['Liên kết, ảnh', '<a href="/">Trang chủ</a>\n<img src="a.png" alt="Mô tả">'],
      ['Bộ chọn', '#id { }\n.class { }\nul > li { }\na:hover { }'],
      ['Căn giữa', '.box {\n  display: flex;\n  justify-content: center;\n  align-items: center;\n}'],
      ['Lưới', '.grid {\n  display: grid;\n  grid-template-columns: 1fr 1fr;\n  gap: 1rem;\n}'],
    ],
  },
]
