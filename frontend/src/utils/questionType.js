// 3 dạng câu hỏi, chế độ đề và quy tắc tính điểm - giống
// backend/src/utils/questionType.js (máy chủ mới là nơi chấm điểm thật).
//
//   'mcq'   Phần I   - options A-D, đáp án "B"
//   'tf'    Phần II  - options là các ý a-d, đáp án "a-Đ, b-S, c-Đ, d-Đ"
//   'short' Phần III - options rỗng, đáp án "2,4"

export const PARTS = [
  { id: 'mcq', name: 'Phần I', title: 'Trắc nghiệm nhiều lựa chọn', maxEach: 0.25 },
  { id: 'tf', name: 'Phần II', title: 'Trắc nghiệm Đúng/Sai', maxEach: 1 },
  { id: 'short', name: 'Phần III', title: 'Trả lời ngắn', maxEach: 0.25 },
];
export const PART_BY_ID = Object.fromEntries(PARTS.map((p) => [p.id, p]));

export const EXAM_MODES = [
  { id: 'practice', label: 'Luyện đề', hint: 'Chấm điểm theo thang 10.' },
  { id: 'review', label: 'Ôn tập', hint: 'Không chấm điểm, chỉ đếm số câu đúng và số câu sai.' },
];

export function examModeLabel(mode) {
  return mode === 'review' ? 'Ôn tập' : 'Luyện đề';
}

export function typeOf(question) {
  return PART_BY_ID[question?.type] ? question.type : 'mcq';
}

export function countTypes(questions) {
  const counts = { mcq: 0, tf: 0, short: 0 };
  (questions || []).forEach((q) => { counts[typeOf(q)] += 1; });
  return counts;
}

// Đề theo cấu trúc mới (có câu đúng/sai hoặc trả lời ngắn)?
export function hasParts(counts) {
  return Boolean(counts) && (counts.tf > 0 || counts.short > 0);
}

// Điểm tối đa theo quy tắc: đề 18 - 4 - 6 câu được đúng 10 điểm.
export function maxPointsOf(counts) {
  return PARTS.reduce((sum, p) => sum + (counts?.[p.id] || 0) * p.maxEach, 0);
}

// "a-Đ, b-S" -> { a: 'Đ', b: 'S' }
export function parseTrueFalse(value) {
  const map = {};
  [...String(value ?? '').normalize('NFC').matchAll(/([a-z])\s*-\s*([ĐS])/g)].forEach((m) => { map[m[1]] = m[2]; });
  return map;
}

export function formatTrueFalse(map, options) {
  return (options || []).filter((o) => map[o.key]).map((o) => `${o.key}-${map[o.key]}`).join(', ');
}

// Đổi đáp án của 1 ý, giữ nguyên các ý khác.
export function setTrueFalse(value, options, key, truth) {
  return formatTrueFalse({ ...parseTrueFalse(value), [key]: truth }, options);
}

export const truthLabel = (truth) => (truth === 'Đ' ? 'Đúng' : truth === 'S' ? 'Sai' : 'Bỏ trống');

// Số ý đã trả lời của câu đúng/sai.
export function answeredParts(value) {
  return Object.keys(parseTrueFalse(value)).length;
}

// Câu đã làm xong chưa (câu đúng/sai phải chọn đủ mọi ý).
export function isAnswered(question, value) {
  if (!value) return false;
  if (typeOf(question) === 'tf') return answeredParts(value) >= (question.options || []).length;
  return Boolean(String(value).trim());
}

// Đánh số câu để hiển thị: đề 3 phần đánh lại từ Câu 1 ở mỗi phần (như trong
// file Word), đề cũ đánh lại từ Câu 1 ở mỗi chủ đề.
export function numberQuestions(questions, fallbackTopic = 'Kiến thức chung') {
  const list = questions || [];
  const withParts = hasParts(countTypes(list));
  const topicOf = (q) => q.tags?.[0] || fallbackTopic;
  const manyTopics = new Set(list.map(topicOf)).size > 1;
  let part = null;
  let topic = null;
  let num = 0;
  return list.map((question) => {
    const topicName = topicOf(question);
    const type = typeOf(question);
    const isNewPart = withParts && type !== part;
    const isNewTopic = topicName !== topic || isNewPart;
    num = (withParts ? isNewPart : isNewTopic) ? 1 : num + 1;
    part = type;
    topic = topicName;
    return {
      question,
      type,
      part: withParts ? PART_BY_ID[type] : null,
      isNewPart,
      topicName,
      isNewTopic: isNewTopic && (!withParts || manyTopics),
      displayQNum: num,
    };
  });
}

// ---------- Câu hỏi nháp đọc từ file Word (giáo viên xem trước) ----------

export function draftFromImport(q, idx) {
  const type = typeOf(q);
  return {
    tempId: q.tempId || `import-${idx}`,
    type,
    content: q.contentHtml,
    topic: q.topic || q.tag || 'Kiến thức chung',
    qNum: q.qNum || idx + 1,
    options: (q.options || []).map((o) => ({
      key: o.key,
      text: o.html || '',
      ...(o.explanationHtml ? { explanation: o.explanationHtml } : {}),
    })),
    correctAnswer: q.suggestedAnswer || (type === 'mcq' ? 'A' : ''),
    explanation: q.explanationHtml || null,
    tags: [q.tag || q.topic || 'Kiến thức chung'],
    difficulty: 'medium',
    // Nhận biết / Thông hiểu / Vận dụng / Vận dụng cao (nhận từ đề mục trong file Word)
    level: q.level || null,
    warnings: q.warnings || [],
  };
}

export function questionPayload(q) {
  const type = typeOf(q);
  return {
    type,
    content: q.content,
    options: q.options,
    correctAnswer: q.correctAnswer || (type === 'mcq' ? 'A' : ''),
    explanation: q.explanation || null,
    tags: q.tags && q.tags.length > 0 ? q.tags : ['Kiến thức chung'],
    difficulty: q.difficulty || 'medium',
    level: q.level || null,
  };
}

// Câu nháp còn thiếu đáp án (câu đúng/sai thiếu ý, câu trả lời ngắn bỏ trống)?
export function isMissingAnswer(q) {
  const type = typeOf(q);
  if (type === 'tf') return !q.options.length || !isAnswered(q, q.correctAnswer);
  if (type === 'short') return !String(q.correctAnswer || '').trim();
  return false;
}

export function draftLabel(q) {
  return `${PART_BY_ID[typeOf(q)].name} câu ${q.qNum}`;
}

// ---------- Điểm của bài nộp ----------

// Bài ở chế độ Ôn tập không có điểm (score = null).
export function hasScore(submission) {
  return submission?.score !== null && submission?.score !== undefined;
}

// Điểm trung bình của các bài có chấm điểm, null nếu không có bài nào.
export function averageScore(submissions) {
  const scored = (submissions || []).filter(hasScore);
  if (!scored.length) return null;
  return scored.reduce((sum, s) => sum + Number(s.score || 0), 0) / scored.length;
}

// Mức để tô màu khi bài không có điểm: tỉ lệ câu đúng quy về thang 10.
export function resultOutOfTen(submission) {
  if (hasScore(submission)) return Number(submission.score);
  const total = submission?.totalQuestions || 0;
  return total > 0 ? ((submission.correctCount || 0) / total) * 10 : 0;
}
