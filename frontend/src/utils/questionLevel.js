// Mức độ nhận thức của câu hỏi - giống backend/src/utils/questionLevel.js.
// Giá trị lưu ở câu hỏi: 'nb' | 'th' | 'vd' | 'vdc' (null = chưa phân mức).

export const LEVELS = [
  { id: 'nb', label: 'Nhận biết', short: 'NB' },
  { id: 'th', label: 'Thông hiểu', short: 'TH' },
  { id: 'vd', label: 'Vận dụng', short: 'VD' },
  { id: 'vdc', label: 'Vận dụng cao', short: 'VDC' },
];

export const LEVEL_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

export function levelOf(value) {
  return LEVEL_BY_ID[String(value || '').toLowerCase()] || null;
}

// { nb, th, vd, vdc, none } từ danh sách câu hỏi có trường `level`.
export function countLevels(items) {
  const counts = { nb: 0, th: 0, vd: 0, vdc: 0, none: 0 };
  (items || []).forEach((q) => {
    const level = levelOf(q.level);
    counts[level ? level.id : 'none'] += 1;
  });
  return counts;
}

export function hasLevels(counts) {
  return Boolean(counts) && LEVELS.some((l) => (counts[l.id] || 0) > 0);
}

// Kết quả đúng/sai theo từng mức của 1 bài làm: [{ ...level, correct, total }].
export function levelResults(answers) {
  return LEVELS.map((l) => {
    const inLevel = (answers || []).filter((a) => levelOf(a.level)?.id === l.id);
    return { ...l, total: inLevel.length, correct: inLevel.filter((a) => a.isCorrect).length };
  }).filter((r) => r.total > 0);
}
