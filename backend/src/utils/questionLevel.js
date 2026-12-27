// Mức độ nhận thức của câu hỏi: Nhận biết - Thông hiểu - Vận dụng - Vận dụng cao.
// Lưu ở trường `level` của câu hỏi: 'nb' | 'th' | 'vd' | 'vdc' (null = chưa rõ).
// Bản tương ứng ở giao diện: frontend/src/utils/questionLevel.js.
//
// Nhận ra mức độ trong file Word theo 3 cách (ưu tiên từ trên xuống):
//   1. Ghi ngay ở câu hỏi: "Câu 5 (NB).", "Câu 5 [Vận dụng cao]:", hoặc dòng
//      "Mức độ: Thông hiểu" nằm trong câu.
//   2. Đề mục phía trên nhóm câu: "I. NHẬN BIẾT (20 câu)", "PHẦN II – THÔNG HIỂU",
//      "Mức độ: Vận dụng", "VẬN DỤNG CAO"...
//   3. Dòng tóm tắt: "Câu 1–20: Nhận biết; 21–40: Thông hiểu; 41–50: Vận dụng; 51–60: Vận dụng cao."

const LEVELS = [
  { id: 'nb', label: 'Nhận biết', short: 'NB' },
  { id: 'th', label: 'Thông hiểu', short: 'TH' },
  { id: 'vd', label: 'Vận dụng', short: 'VD' },
  { id: 'vdc', label: 'Vận dụng cao', short: 'VDC' },
];
const LEVEL_IDS = LEVELS.map((l) => l.id);

// Bỏ dấu, chữ hoa, gộp khoảng trắng - để so khớp "Nhận biết" / "NHẬN BIẾT" / "nhan biet".
function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Các cách viết tên mức độ (đã bỏ dấu, chữ hoa). Mức dài phải đứng trước mức
// ngắn ("VAN DUNG CAO" trước "VAN DUNG").
const LEVEL_WORDS = 'NHAN BIET|THONG HIEU|VAN DUNG CAO|VAN DUNG THAP|VAN DUNG|BIET|HIEU';
const LEVEL_CODES = 'VDC|NB|TH|VD';

function levelFromWords(words) {
  const f = fold(words).replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (f === 'VAN DUNG CAO' || f === 'VDC') return 'vdc';
  if (f === 'VAN DUNG' || f === 'VAN DUNG THAP' || f === 'VD') return 'vd';
  if (f === 'THONG HIEU' || f === 'HIEU' || f === 'TH') return 'th';
  if (f === 'NHAN BIET' || f === 'BIET' || f === 'NB') return 'nb';
  return null;
}

// Giá trị gửi lên từ giao diện / dữ liệu cũ -> id chuẩn hoặc null.
function normalizeLevel(value) {
  if (value === null || value === undefined || value === '') return null;
  const v = String(value).trim().toLowerCase();
  if (LEVEL_IDS.includes(v)) return v;
  return levelFromWords(value);
}

const HEADING_RE = new RegExp(
  '^(?:(?:PHAN|MUC DO|CAP DO|MUC)\\s*)?' // "PHẦN", "MỨC ĐỘ"...
  + '((?:[IVX]{1,4}|\\d{1,2}|[A-D]))?\\s*[.):\\-–—]?\\s*' // số thứ tự "I." "2)" "B."
  + '(?:(?:MUC DO|CAP DO|MUC)\\s*[:.\\-–—]?\\s*)?' // "Mức độ:"
  + `(${LEVEL_WORDS})\\b\\s*(.*)$`,
);

// Dòng là đề mục mức độ? Trả về { level, explicit } hoặc null. `explicit`:
// dòng dạng "Mức độ: ..." (có thể là ghi chú của riêng 1 câu).
function levelFromHeading(text) {
  const raw = String(text ?? '').trim();
  const f = fold(raw);
  if (!f || f.length > 90) return null;
  const m = f.match(HEADING_RE);
  if (!m) return null;
  const rest = m[3].trim();
  // Sau tên mức chỉ được là ghi chú ngắn: "(20 câu)", ":", "."...
  if (rest && !/^[:.\-–—]?\s*(?:\([^)]*\)|\[[^\]]*\])?\s*[:.]?$/.test(rest)) return null;
  // Đánh số bằng chữ A-D dễ nhầm với phương án trả lời ("B. Vận dụng"):
  // chỉ nhận khi cả dòng viết hoa như đề mục.
  if (m[1] && /^[A-D]$/.test(m[1]) && raw !== raw.toUpperCase()) return null;
  return { level: levelFromWords(m[2]), explicit: /^(?:MUC DO|CAP DO|MUC)\b/.test(f) };
}

// Ghi chú mức độ ngay sau "Câu N": "Câu 5 (NB).", "Câu 5. [Vận dụng cao]:".
const INLINE_RE = new RegExp(`^[.\\s]*CAU\\s*\\d+\\s*[.:]?\\s*[\\[(]\\s*(${LEVEL_WORDS}|${LEVEL_CODES})\\s*[\\])]`);
function inlineLevel(questionStartText) {
  const m = fold(questionStartText).match(INLINE_RE);
  return m ? levelFromWords(m[1]) : null;
}

// Bỏ ghi chú "(NB)" / "[Thông hiểu]" ở đầu nội dung câu (sau khi đã bỏ chữ "Câu N.").
const INLINE_HTML_RE = /^((?:\s*<[^>]+>)*)\s*[[(]\s*(?:VDC|NB|TH|VD|Nhận biết|Thông hiểu|Vận dụng cao|Vận dụng thấp|Vận dụng|Biết|Hiểu)\s*[\])]\s*[.:]?\s*/i;
function stripInlineLevel(html) {
  return String(html || '')
    .replace(INLINE_HTML_RE, '$1')
    // Bỏ thẻ in đậm/nghiêng rỗng còn sót lại: "<strong>(NB)</strong>" -> "<strong></strong>"
    .replace(/^((?:\s*<[^>]+>)*?)\s*<(strong|b|em|i|span)[^>]*>\s*<\/\2>/i, '$1');
}

// Dòng tóm tắt "Câu 1–20: Nhận biết; 21–40: Thông hiểu..." -> [{ from, to, level }] hoặc null.
// Một câu lẻ phải có dấu hai chấm ("9: vận dụng") và chỉ tính khi dòng đó có ít
// nhất 1 khoảng, để không nhầm với nội dung câu hỏi ("Câu 3: Biết rằng...").
const LEGEND_PAIR_RE = new RegExp(`(\\d{1,3})(?:\\s*[-–—]\\s*(\\d{1,3})\\s*[:.)]?|\\s*:)\\s*(${LEVEL_WORDS})\\b`, 'g');
function levelLegend(text) {
  const f = fold(text);
  if (!f || f.length > 300) return null;
  const ranges = [];
  let hasRange = false;
  let m;
  LEGEND_PAIR_RE.lastIndex = 0;
  while ((m = LEGEND_PAIR_RE.exec(f)) !== null) {
    const from = Number(m[1]);
    const to = Number(m[2] || m[1]);
    const level = levelFromWords(m[3]);
    if (level && from <= to) ranges.push({ from, to, level });
    if (m[2]) hasRange = true;
  }
  if (!hasRange) return null;
  // 1 khoảng thì phải là cả dòng ngắn bắt đầu bằng "Câu" (tránh nhầm với nội dung câu hỏi).
  if (ranges.length >= 2 || (ranges.length === 1 && /^CAU\s*\d/.test(f) && f.length < 60)) return ranges;
  return null;
}

function levelFromRanges(ranges, qNum) {
  const hit = (ranges || []).find((r) => qNum >= r.from && qNum <= r.to);
  return hit ? hit.level : null;
}

// Đếm số câu theo mức: { nb, th, vd, vdc, none }.
function countLevels(questions) {
  const counts = { nb: 0, th: 0, vd: 0, vdc: 0, none: 0 };
  (questions || []).forEach((q) => {
    const level = normalizeLevel(q.level);
    counts[level || 'none'] += 1;
  });
  return counts;
}

module.exports = {
  LEVELS,
  LEVEL_IDS,
  normalizeLevel,
  levelFromHeading,
  inlineLevel,
  stripInlineLevel,
  levelLegend,
  levelFromRanges,
  countLevels,
};
