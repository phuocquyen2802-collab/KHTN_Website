// Kho câu hỏi cho trò chơi Đào vàng tri thức và Đường đua Khoa học: câu hỏi
// của MỌI chủ đề trong ngân hàng đề của giáo viên phụ trách học sinh, gom theo
// 4 mức độ (bỏ câu chưa phân mức). Điểm mỗi mức dùng chung cho cả hai trò để
// bảng xếp hạng cộng được: Nhận biết 5, Thông hiểu 25, Vận dụng 100, Vận dụng cao 200.
const dataAccess = require('../models/dataAccess');
const { LEVEL_IDS, normalizeLevel } = require('../utils/questionLevel');
const { teacherIdOfStudent, ownBankIds } = require('../utils/teacherScope');

const BANK_QUESTIONS = 'bank_questions';
const LEVEL_POINTS = { nb: 5, th: 25, vd: 100, vdc: 200 };

function questionsByLevel(teacherId) {
  const pool = Object.fromEntries(LEVEL_IDS.map((l) => [l, []]));
  const banks = teacherId ? ownBankIds(teacherId) : new Set();
  dataAccess.findAll(BANK_QUESTIONS).forEach((q) => {
    if (!banks.has(q.bankId)) return;
    const level = normalizeLevel(q.level);
    if (level && Array.isArray(q.options) && q.options.length >= 2 && q.correctAnswer) pool[level].push(q);
  });
  return pool;
}

function levelCounts(teacherId) {
  const pool = questionsByLevel(teacherId);
  return Object.fromEntries(LEVEL_IDS.map((l) => [l, pool[l].length]));
}

// Câu chưa ra trong lượt này (session.used[level]); ra hết rồi thì cho lặp lại.
function pickQuestion(session, level) {
  const pool = questionsByLevel(teacherIdOfStudent(session.studentId))[level] || [];
  if (!pool.length) return null;
  const used = new Set(session.used[level] || []);
  let fresh = pool.filter((q) => !used.has(q.id));
  if (!fresh.length) {
    session.used[level] = [];
    fresh = pool;
  }
  return fresh[Math.floor(Math.random() * fresh.length)];
}

function emptyStats() {
  return Object.fromEntries(LEVEL_IDS.map((l) => [l, { correct: 0, total: 0 }]));
}

module.exports = {
  LEVEL_POINTS, questionsByLevel, levelCounts, pickQuestion, emptyStats,
};
