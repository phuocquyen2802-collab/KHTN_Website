const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const dataAccess = require('../models/dataAccess');
const { STUDENT_AI_OFF, studentAiEnabled } = require('../utils/studentAi');
const { chatWithGemini, streamChatWithGemini, streamExplainQuestion } = require('../services/geminiService');

function chatContext(req) {
  return {
    name: req.user.name,
    role: req.user.role,
    className: req.user.className,
    // Người dùng đang xem giao diện tiếng Anh thì AI trả lời bằng tiếng Anh.
    lang: req.body.lang === 'en' ? 'en' : 'vi',
  };
}

function validMessages(messages) {
  return Array.isArray(messages) && messages.length > 0;
}

// POST /api/ai/chat
// Trao đổi trực tiếp với Gemini AI về các chủ đề Khoa học tự nhiên 8 (chờ đủ câu trả lời)
router.post('/chat', verifyToken, async (req, res) => {
  try {
    const { messages = [] } = req.body;
    if (!validMessages(messages)) {
      return res.status(400).json({ message: 'Danh sách tin nhắn không hợp lệ' });
    }

    const reply = await chatWithGemini(messages, chatContext(req));

    return res.json({
      reply,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[AI Chat Error]:', err.message);
    return res.status(500).json({
      message: err.message || 'Lỗi khi xử lý phản hồi từ Gemini AI',
    });
  }
});

// Gửi câu trả lời của AI dạng Server-Sent Events để chữ hiện dần:
//   event: delta  data: {"text": "..."}   - từng đoạn chữ
//   event: done   data: {"text": "..."}   - toàn bộ câu trả lời đã chuẩn hoá công thức
//   event: error  data: {"message": "..."}
// run(onDelta, signal) gọi Gemini và trả về toàn bộ câu trả lời.
async function sendEventStream(res, label, run) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // không để proxy gom lại rồi mới gửi
  });
  res.write(': ok\n\n');

  // Người dùng đóng trang / bấm đoạn chat mới giữa chừng: dừng gọi Gemini.
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controller.abort();
  });
  const send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const text = await run((delta) => send('delta', { text: delta }), controller.signal);
    send('done', { text, timestamp: new Date().toISOString() });
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error(`[${label}]:`, err.message);
      send('error', { message: err.message || 'Lỗi khi xử lý phản hồi từ Gemini AI' });
    }
  }
  return res.end();
}

// POST /api/ai/chat/stream - như /chat nhưng chữ hiện dần (xem sendEventStream).
router.post('/chat/stream', verifyToken, async (req, res) => {
  const { messages = [] } = req.body;
  if (!validMessages(messages)) {
    return res.status(400).json({ message: 'Danh sách tin nhắn không hợp lệ' });
  }
  return sendEventStream(res, 'AI Chat Stream Error', (onDelta, signal) =>
    streamChatWithGemini(messages, chatContext(req), onDelta, signal));
});

// "Giải cùng AI" cho 1 câu học sinh làm sai. Chỉ học sinh làm bài đó mới hỏi
// được; đề bài, đáp án đúng và đáp án đã chọn đều lấy từ dữ liệu máy chủ.
// Trả về null (đã gửi lỗi) nếu yêu cầu không hợp lệ.
function findWrongQuestion(req, res) {
  const { submissionId, questionId, messages = [] } = req.body || {};
  if (req.user.role !== 'student') {
    res.status(403).json({ message: 'Chỉ học sinh mới dùng được tính năng này' });
    return null;
  }
  if (!studentAiEnabled(req.user.id)) {
    res.status(403).json(STUDENT_AI_OFF);
    return null;
  }
  if (!Array.isArray(messages)) {
    res.status(400).json({ message: 'Danh sách tin nhắn không hợp lệ' });
    return null;
  }
  const submission = submissionId && dataAccess.findById('submissions', submissionId);
  if (!submission || submission.studentId !== req.user.id) {
    res.status(404).json({ message: 'Không tìm thấy bài nộp' });
    return null;
  }
  const question = questionId && dataAccess.findById('questions', questionId);
  if (!question || question.examId !== submission.examId) {
    res.status(404).json({ message: 'Không tìm thấy câu hỏi trong bài làm này' });
    return null;
  }
  const answer = dataAccess.findMany('submission_answers', { submissionId: submission.id })
    .find((a) => a.questionId === question.id);
  if (answer?.isCorrect) {
    res.status(400).json({ message: 'Câu này bạn đã làm đúng' });
    return null;
  }
  return { question, selectedAnswer: answer?.selectedAnswer || null, messages };
}

// POST /api/ai/explain/stream  { submissionId, questionId, messages, lang }
// messages rỗng = xin lời giải chi tiết; có thì là phần hỏi đáp tiếp theo.
router.post('/explain/stream', verifyToken, (req, res) => {
  const found = findWrongQuestion(req, res);
  if (!found) return undefined;
  return sendEventStream(res, 'AI Explain Stream Error', (onDelta, signal) =>
    streamExplainQuestion(found.question, found.selectedAnswer, found.messages, chatContext(req), onDelta, signal));
});

// POST /api/ai/explain - bản chờ đủ câu trả lời (khi trình duyệt không đọc được luồng).
router.post('/explain', verifyToken, async (req, res) => {
  const found = findWrongQuestion(req, res);
  if (!found) return undefined;
  try {
    const reply = await streamExplainQuestion(found.question, found.selectedAnswer, found.messages, chatContext(req));
    return res.json({ reply, timestamp: new Date().toISOString() });
  } catch (err) {
    console.error('[AI Explain Error]:', err.message);
    return res.status(500).json({ message: err.message || 'Lỗi khi xử lý phản hồi từ Gemini AI' });
  }
});

module.exports = router;
