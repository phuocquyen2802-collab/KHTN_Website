// Ngân hàng đề & trò chơi "Đường đua Khoa học".
//
// Giáo viên tải lên nhiều file Word, mỗi file là 1 ngân hàng đề có tên chủ đề.
// Câu hỏi được bóc tách bằng đúng bộ nhập Word của phần tạo đề thi
// (docxImportService), chỉ giữ những câu đủ 4 đáp án và có đáp án đúng.
// Học sinh chọn chủ đề trong mục Trò chơi: máy chủ phát câu hỏi KHÔNG kèm đáp
// án đúng, mỗi lần trả lời thì gọi /check để chấm (không lộ đáp án trước).
//
// Dữ liệu: question_banks (thông tin ngân hàng), bank_questions (câu hỏi).
// Tách riêng khỏi questions của đề thi để không lẫn vào thống kê điểm.
// Kết quả từng lượt chơi được lưu vào lịch sử chơi (gameHistoryService).
const { v4: uuidv4 } = require('uuid');
const dataAccess = require('../models/dataAccess');
const { importExamFromDocx } = require('../services/docxImportService');
const gameHistory = require('../services/gameHistoryService');
const { LEVEL_IDS, normalizeLevel, countLevels } = require('../utils/questionLevel');
const { teacherIdOfStudent } = require('../utils/teacherScope');

const BANKS = 'question_banks';
const BANK_QUESTIONS = 'bank_questions';
const MAX_GAME_QUESTIONS = 50;

const isBlank = (html) => !String(html || '').replace(/<(?!img)[^>]*>/gi, '').replace(/&nbsp;/g, ' ').trim();

// Số câu theo mức độ { nb, th, vd, vdc, none } - ngân hàng tải lên trước khi
// có tính năng này thì đếm lại từ câu hỏi (toàn bộ là "none").
function levelCountsOf(bank) {
  return bank.levelCounts || countLevels(dataAccess.findMany(BANK_QUESTIONS, { bankId: bank.id }));
}

function bankSummary(bank) {
  return {
    id: bank.id,
    title: bank.title,
    fileName: bank.fileName,
    questionCount: bank.questionCount,
    skippedCount: bank.skippedCount || 0,
    levelCounts: levelCountsOf(bank),
    createdAt: bank.createdAt,
  };
}

// ---------- Giáo viên ----------

// Mỗi giáo viên có ngân hàng đề riêng; học sinh chơi ngân hàng đề của giáo
// viên phụ trách (utils/teacherScope.js).
function findOwnBank(req) {
  const bank = dataAccess.findById(BANKS, req.params.bankId);
  if (!bank) return null;
  const owner = req.user.role === 'student' ? teacherIdOfStudent(req.user.id) : req.user.id;
  return bank.createdBy === owner ? bank : null;
}

function listBanks(req, res) {
  const banks = dataAccess.findMany(BANKS, { createdBy: req.user.id })
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return res.json(banks.map(bankSummary));
}

async function createBank(req, res) {
  if (!req.file) return res.status(400).json({ message: 'Thiếu file .docx' });
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ message: 'Nhập tên chủ đề cho ngân hàng đề' });

  let parsed;
  try {
    parsed = await importExamFromDocx(req.file.buffer);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: `Không đọc được file Word: ${err.message}` });
  }

  const bankId = `qb-${uuidv4()}`;
  const now = new Date().toISOString();
  let skippedCount = 0;
  const questions = [];
  (parsed.questions || []).forEach((q) => {
    const options = (q.options || []).map((o) => ({ key: o.key, text: o.html || '' }));
    const playable = !isBlank(q.contentHtml)
      && options.length === 4
      && options.every((o) => !isBlank(o.text))
      && options.some((o) => o.key === q.suggestedAnswer);
    if (!playable) {
      skippedCount += 1;
      return;
    }
    questions.push({
      id: `bq-${uuidv4()}`,
      bankId,
      content: q.contentHtml,
      options,
      correctAnswer: q.suggestedAnswer,
      topic: q.topic || title,
      // Nhận biết / Thông hiểu / Vận dụng / Vận dụng cao theo đề mục trong file Word
      level: normalizeLevel(q.level),
      createdAt: now,
    });
  });

  if (questions.length === 0) {
    return res.status(400).json({
      message: 'Không tìm được câu hỏi nào đủ 4 đáp án và có bảng đáp án trong file này.',
      skippedCount,
    });
  }

  questions.forEach((q) => dataAccess.insert(BANK_QUESTIONS, q));
  const bank = {
    id: bankId,
    title,
    // Tên file gửi kèm từ trình duyệt (tên có dấu trong multipart dễ bị lỗi mã hoá).
    fileName: String(req.body.fileName || req.file.originalname || '').slice(0, 200) || null,
    questionCount: questions.length,
    skippedCount,
    levelCounts: countLevels(questions),
    createdBy: req.user.id,
    createdAt: now,
  };
  dataAccess.insert(BANKS, bank);
  return res.status(201).json(bankSummary(bank));
}

function renameBank(req, res) {
  const bank = findOwnBank(req);
  if (!bank) return res.status(404).json({ message: 'Không tìm thấy ngân hàng đề' });
  const title = String(req.body.title || '').trim();
  if (!title) return res.status(400).json({ message: 'Nhập tên chủ đề cho ngân hàng đề' });
  return res.json(bankSummary(dataAccess.updateById(BANKS, bank.id, { title })));
}

function deleteBank(req, res) {
  const bank = findOwnBank(req);
  if (!bank) return res.status(404).json({ message: 'Không tìm thấy ngân hàng đề' });
  dataAccess.findMany(BANK_QUESTIONS, { bankId: bank.id }).forEach((q) => dataAccess.removeById(BANK_QUESTIONS, q.id));
  dataAccess.removeById(BANKS, bank.id);
  return res.status(204).send();
}

// Xem trước câu hỏi (kèm đáp án đúng) - chỉ giáo viên.
function getBankQuestions(req, res) {
  const bank = findOwnBank(req);
  if (!bank) return res.status(404).json({ message: 'Không tìm thấy ngân hàng đề' });
  const questions = dataAccess.findMany(BANK_QUESTIONS, { bankId: bank.id });
  return res.json({ bank: bankSummary(bank), questions });
}

// ---------- Học sinh: trò chơi ----------

function listGameBanks(req, res) {
  const teacherId = teacherIdOfStudent(req.user.id);
  const banks = dataAccess.findMany(BANKS, (b) => b.createdBy === teacherId && b.questionCount > 0)
    .sort((a, b) => a.title.localeCompare(b.title, 'vi'));
  return res.json(banks.map((b) => ({
    id: b.id, title: b.title, questionCount: b.questionCount, levelCounts: levelCountsOf(b),
  })));
}

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Bắt đầu 1 lượt chơi: lấy ngẫu nhiên `count` câu (0 = tất cả), không kèm đáp án đúng.
// `level`: chỉ lấy câu ở 1 mức độ ('nb' | 'th' | 'vd' | 'vdc'); bỏ trống = mọi mức.
// Tạo phiên chơi để máy chủ tự ghi kết quả vào lịch sử khi chơi xong.
function startGame(req, res) {
  const bank = findOwnBank(req);
  if (!bank) return res.status(404).json({ message: 'Không tìm thấy ngân hàng đề' });
  const level = LEVEL_IDS.includes(req.body?.level) ? req.body.level : null;
  const all = dataAccess.findMany(BANK_QUESTIONS, { bankId: bank.id })
    .filter((q) => !level || normalizeLevel(q.level) === level);
  if (all.length === 0) {
    return res.status(400).json({ message: 'Chủ đề này chưa có câu hỏi ở mức độ đã chọn' });
  }
  const wanted = Number(req.body?.count) || 0;
  const count = Math.min(all.length, wanted > 0 ? wanted : all.length, MAX_GAME_QUESTIONS);
  const questions = shuffle(all).slice(0, count).map((q) => ({
    id: q.id, content: q.content, options: q.options, level: normalizeLevel(q.level),
  }));
  const session = gameHistory.createSession({
    studentId: req.user.id,
    bank,
    questionIds: questions.map((q) => q.id),
    characterId: req.body?.characterId,
    level,
  });
  return res.json({ sessionId: session.id, bank: { id: bank.id, title: bank.title }, level, questions });
}

// Chấm 1 câu. Có sessionId thì ghi vào phiên chơi; trả lời xong câu cuối
// cùng thì lượt chơi được lưu vào lịch sử (finished + historyId).
function checkGameAnswer(req, res) {
  const { questionId, answer, sessionId } = req.body || {};
  const question = dataAccess.findById(BANK_QUESTIONS, questionId);
  if (!question || question.bankId !== req.params.bankId || !findOwnBank(req)) {
    return res.status(404).json({ message: 'Không tìm thấy câu hỏi' });
  }
  const result = { correct: answer === question.correctAnswer, correctAnswer: question.correctAnswer };
  if (!sessionId) return res.json({ ...result, recorded: false });

  const saved = gameHistory.recordAnswer({
    sessionId, studentId: req.user.id, bankId: req.params.bankId, question, answer,
  });
  if (!saved) return res.json({ ...result, recorded: false });
  return res.json({
    // Câu đã trả lời trước đó: giữ kết quả lần đầu.
    correct: saved.answer.correct,
    correctAnswer: question.correctAnswer,
    recorded: true,
    finished: saved.finished,
    historyId: saved.finished ? saved.record.id : undefined,
  });
}

// Học sinh bấm Thoát giữa lượt: bỏ phiên chơi, lượt này không vào lịch sử.
function abandonGame(req, res) {
  gameHistory.abandonSession(req.params.sessionId, req.user.id);
  return res.status(204).send();
}

module.exports = {
  listBanks, createBank, renameBank, deleteBank, getBankQuestions,
  listGameBanks, startGame, checkGameAnswer, abandonGame,
};
