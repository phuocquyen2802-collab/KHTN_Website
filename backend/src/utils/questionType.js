// 3 dạng câu hỏi của đề thi và cách chấm. Lưu ở trường `type` của câu hỏi
// (câu cũ không có trường này = 'mcq').
// Bản tương ứng ở giao diện: frontend/src/utils/questionType.js.
//
//   'mcq'   Phần I   - Trắc nghiệm nhiều lựa chọn: options A-D, correctAnswer "B"
//   'tf'    Phần II  - Trắc nghiệm đúng/sai: options là các ý a-d (mỗi ý có thể
//                      kèm `explanation`), correctAnswer "a-Đ, b-S, c-Đ, d-Đ"
//   'short' Phần III - Trả lời ngắn: options rỗng, correctAnswer "2,4"
//
// `explanation` của câu hỏi: lời giải (HTML) lấy từ file đề, chỉ gửi cho học
// sinh sau khi nộp bài.

const QUESTION_TYPES = ['mcq', 'tf', 'short'];
const MAX_SHORT_ANSWER = 60;

// Chế độ của đề (trường `examMode`, đề cũ không có = 'practice'):
//   'practice' Luyện đề: chấm điểm theo quy tắc bên dưới.
//   'review'   Ôn tập: không có điểm, chỉ đếm số câu đúng và số câu sai.
const EXAM_MODES = ['practice', 'review'];

// Điểm tính theo phần trăm điểm (số nguyên) để cộng không bị sai số lẻ.
const POINTS_PER_QUESTION = { mcq: 25, tf: 100, short: 25 };
// Đúng/Sai tính theo số ý đúng: 1 ý 0,1 - 2 ý 0,25 - 3 ý 0,5 - cả 4 ý 1 điểm.
const TF_POINTS = [0, 10, 25, 50, 100];

function questionTypeOf(question) {
  return QUESTION_TYPES.includes(question?.type) ? question.type : 'mcq';
}

function examModeOf(exam) {
  return exam?.examMode === 'review' ? 'review' : 'practice';
}

// "a-Đ, b-S" -> { a: 'Đ', b: 'S' }
function parseTrueFalse(value) {
  const map = {};
  const re = /([a-z])\s*-\s*([ĐS])/g;
  const text = String(value ?? '').normalize('NFC');
  let m;
  while ((m = re.exec(text)) !== null) map[m[1]] = m[2];
  return map;
}

// { b: 'S', a: 'Đ' } -> "a-Đ, b-S" (chỉ lấy các ý có trong `keys`, đúng thứ tự)
function formatTrueFalse(map, keys) {
  return keys.filter((k) => map[k] === 'Đ' || map[k] === 'S').map((k) => `${k}-${map[k]}`).join(', ');
}

// Chuẩn hoá đáp án trả lời ngắn để so sánh: "2,40" = "2.4", "1, 2, 4" = "124".
function normalizeShortAnswer(value) {
  let s = String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/[.;]+$/, '')
    .replace(/%$/, '');
  // Từ 2 dấu ngăn trở lên thì không phải số thập phân mà là liệt kê ("1,2,4").
  if ((s.match(/[.;]/g) || []).length >= 2) s = s.replace(/[.;]/g, '');
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return String(Number(s));
  return s;
}

function sameShortAnswer(a, b) {
  const x = normalizeShortAnswer(a);
  return x !== '' && x === normalizeShortAnswer(b);
}

// Đáp án học sinh gửi lên -> chuỗi hợp lệ để lưu, hoặc null (bỏ trống / không hợp lệ).
function cleanAnswer(question, raw) {
  if (typeof raw !== 'string') return null;
  const type = questionTypeOf(question);
  if (type === 'tf') {
    return formatTrueFalse(parseTrueFalse(raw), (question.options || []).map((o) => o.key)) || null;
  }
  if (type === 'short') return raw.trim().slice(0, MAX_SHORT_ANSWER) || null;
  return (question.options || []).some((o) => o.key === raw) ? raw : null;
}

// Chấm 1 câu. Câu đúng/sai chỉ tính là "câu đúng" khi đúng tất cả các ý.
// points / maxPoints: phần trăm điểm (25 = 0,25 điểm).
function gradeAnswer(question, selected) {
  const type = questionTypeOf(question);
  const maxPoints = POINTS_PER_QUESTION[type];
  if (type === 'tf') {
    const key = parseTrueFalse(question.correctAnswer);
    const picked = parseTrueFalse(selected);
    const keys = (question.options || []).map((o) => o.key);
    const correctParts = keys.filter((k) => key[k] && key[k] === picked[k]).length;
    const isCorrect = keys.length > 0 && correctParts === keys.length;
    const points = isCorrect ? maxPoints : TF_POINTS[Math.min(correctParts, 3)];
    return { isCorrect, points, maxPoints, correctParts, totalParts: keys.length };
  }
  const isCorrect = type === 'short'
    ? sameShortAnswer(selected, question.correctAnswer)
    : Boolean(selected) && selected === question.correctAnswer;
  return { isCorrect, points: isCorrect ? maxPoints : 0, maxPoints };
}

// Tổng điểm 1 bài. Đề đúng cấu trúc 18 - 4 - 6 câu có tối đa đúng 10 điểm; đề
// có số câu khác thì quy về thang 10 theo tỉ lệ điểm đạt được.
function totalScore(grades) {
  const points = grades.reduce((sum, g) => sum + g.points, 0);
  const maxPoints = grades.reduce((sum, g) => sum + g.maxPoints, 0);
  return {
    score: maxPoints > 0 ? Math.round((points / maxPoints) * 1000) / 100 : 0,
    points: points / 100,
    maxPoints: maxPoints / 100,
  };
}

// Kiểm tra câu hỏi giáo viên gửi lên. Trả về câu báo lỗi hoặc null.
function questionError(q) {
  const type = questionTypeOf(q);
  if (!q.content) return 'thiếu nội dung câu hỏi';
  if (!Array.isArray(q.tags) || q.tags.length === 0) return 'thiếu tag chủ đề';
  if (type === 'short') {
    return normalizeShortAnswer(q.correctAnswer) ? null : 'chưa có đáp án trả lời ngắn';
  }
  if (!Array.isArray(q.options) || q.options.length < 2) return 'cần ít nhất 2 phương án';
  if (type === 'tf') {
    const key = parseTrueFalse(q.correctAnswer);
    const missing = q.options.filter((o) => !key[o.key]).map((o) => o.key);
    return missing.length ? `chưa chọn Đúng/Sai cho ý ${missing.join(', ')}` : null;
  }
  if (!q.correctAnswer) return 'chưa có đáp án đúng';
  return q.options.some((o) => o.key === q.correctAnswer) ? null : 'đáp án đúng không khớp phương án nào';
}

// Các trường của câu hỏi được lưu, đã chuẩn hoá theo dạng câu.
function questionFields(q) {
  const type = questionTypeOf(q);
  const fields = { content: q.content, options: q.options || [], correctAnswer: q.correctAnswer };
  if (type === 'tf') fields.correctAnswer = formatTrueFalse(parseTrueFalse(q.correctAnswer), fields.options.map((o) => o.key));
  if (type === 'short') {
    fields.options = [];
    fields.correctAnswer = String(q.correctAnswer).trim();
  }
  if (type !== 'mcq') fields.type = type;
  if (q.explanation) fields.explanation = String(q.explanation);
  return fields;
}

// Câu hỏi gửi cho học sinh ĐANG làm bài: bỏ đáp án đúng và mọi lời giải.
function withoutAnswers({ correctAnswer, explanation, options, ...rest }) {
  const question = { ...rest, options: (options || []).map(({ explanation: hidden, ...o }) => o) };
  if (questionTypeOf(rest) === 'short') question.answerBoxes = answerBoxes(correctAnswer);
  return question;
}

// Số ô của khung trả lời ngắn: 4 ô như phiếu trả lời, đáp án dài hơn thì thêm ô.
function answerBoxes(correctAnswer) {
  return Math.max(4, String(correctAnswer ?? '').trim().replace(/\s*([.,;])\s*/g, '$1').length);
}

// { mcq: 18, tf: 4, short: 6 }
function countTypes(questions) {
  const counts = { mcq: 0, tf: 0, short: 0 };
  questions.forEach((q) => { counts[questionTypeOf(q)] += 1; });
  return counts;
}

module.exports = {
  QUESTION_TYPES,
  EXAM_MODES,
  questionTypeOf,
  examModeOf,
  parseTrueFalse,
  formatTrueFalse,
  normalizeShortAnswer,
  sameShortAnswer,
  cleanAnswer,
  gradeAnswer,
  totalScore,
  questionError,
  questionFields,
  withoutAnswers,
  countTypes,
};
