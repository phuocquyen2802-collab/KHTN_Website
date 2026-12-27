const fs = require('fs');
const { normalizeLevel } = require('../utils/questionLevel');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const dataAccess = require('../models/dataAccess');
const weaknessAnalysisService = require('../services/weaknessAnalysisService');
const wmfConvertService = require('../services/wmfConvertService');
const answerKeyCoverageService = require('../services/answerKeyCoverageService');
const roadmapJobService = require('../services/roadmapJobService');
const { ownStudentIds } = require('../utils/teacherScope');
const {
  EXAM_MODES, examModeOf, questionTypeOf, questionError, questionFields, countTypes,
} = require('../utils/questionType');

// Cài đặt lộ trình AI của đề (chuẩn hoá cho đề cũ chưa có trường này):
// - aiRoadmapMode 'auto': học sinh nộp bài là AI tự sinh và gửi lộ trình
//   ngay, không cần giáo viên duyệt; 'review': giáo viên duyệt trước.
// - aiRoadmapExercises: chế độ tự động có giao kèm đề luyện tập hay không.
function withRoadmapSettings(exam) {
  return {
    ...exam,
    examMode: examModeOf(exam),
    aiRoadmapMode: roadmapJobService.roadmapModeOf(exam),
    aiRoadmapExercises: roadmapJobService.roadmapExercisesOf(exam),
  };
}

// Đọc cài đặt lộ trình AI từ body (chỉ nhận giá trị hợp lệ).
function readRoadmapSettings(body) {
  const changes = {};
  if (body.aiRoadmapMode !== undefined) {
    if (!['auto', 'review'].includes(body.aiRoadmapMode)) {
      return { error: 'Chế độ gửi lộ trình AI không hợp lệ (auto hoặc review)' };
    }
    changes.aiRoadmapMode = body.aiRoadmapMode;
  }
  if (body.aiRoadmapExercises !== undefined) {
    changes.aiRoadmapExercises = Boolean(body.aiRoadmapExercises);
  }
  return { changes };
}

// Thư mục lưu file đáp án chi tiết (lời giải) giáo viên tải lên cho từng đề -
// giống cơ chế lưu file đính kèm chat (chatController.js), dùng tên file
// ngẫu nhiên trên đĩa để tránh trùng/đoán được, tên gốc lưu riêng trong data.
const ANSWER_KEY_DIR = path.join(__dirname, '../../../data/exam_answer_keys');
if (!fs.existsSync(ANSWER_KEY_DIR)) {
  fs.mkdirSync(ANSWER_KEY_DIR, { recursive: true });
}

function decodeUtf8FileName(str) {
  if (!str) return '';
  try {
    return Buffer.from(str, 'latin1').toString('utf8');
  } catch {
    return str;
  }
}

const WORD_MIME_TYPES = [
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

function removeAnswerKeyFilesFromDisk(answerKeyFile) {
  if (!answerKeyFile) return;
  if (answerKeyFile.filename) {
    const p = path.join(ANSWER_KEY_DIR, answerKeyFile.filename);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  if (answerKeyFile.previewPdfFilename) {
    const p = path.join(ANSWER_KEY_DIR, answerKeyFile.previewPdfFilename);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

// [Giáo viên] Tải lên file đáp án chi tiết (PDF/ảnh/Word) cho 1 đề thi -
// thay thế file cũ nếu đã có (xoá file cũ khỏi đĩa để không rác dần). Nếu là
// file Word, TỰ TẠO THÊM 1 bản PDF xem trước bằng LibreOffice (trình duyệt
// không tự hiển thị được .doc/.docx, nhưng hiển thị PDF trực tiếp rất tốt) -
// bản gốc Word vẫn giữ nguyên để tải về, bản PDF chỉ dùng để xem trên web.
async function uploadAnswerKey(req, res) {
  try {
    const exam = dataAccess.findById('exams', req.params.examId);
    if (!exam || exam.createdBy !== req.user.id) {
      return res.status(404).json({ message: 'Không tìm thấy đề thi' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'Không có tệp nào được tải lên' });
    }

    removeAnswerKeyFilesFromDisk(exam.answerKeyFile);

    const originalName = decodeUtf8FileName(req.file.originalname);
    const answerKeyFile = {
      filename: req.file.filename,
      originalName,
      mimeType: req.file.mimetype,
      uploadedAt: new Date().toISOString(),
    };

    if (WORD_MIME_TYPES.includes(req.file.mimetype)) {
      try {
        const fileBuffer = fs.readFileSync(path.join(ANSWER_KEY_DIR, req.file.filename));
        const ext = path.extname(originalName) || '.docx';
        const pdfBuffer = await wmfConvertService.convertDocumentToPdfBuffer(fileBuffer, ext);
        if (pdfBuffer) {
          const previewPdfFilename = `${uuidv4()}.pdf`;
          fs.writeFileSync(path.join(ANSWER_KEY_DIR, previewPdfFilename), pdfBuffer);
          answerKeyFile.previewPdfFilename = previewPdfFilename;
        }
      } catch (err) {
        console.error('Lỗi tạo bản xem trước PDF cho file đáp án Word:', err.message);
      }
    }

    dataAccess.updateById('exams', exam.id, { answerKeyFile });
    return res.json({ answerKeyFile });
  } catch (err) {
    // Bọc toàn bộ hàm trong try/catch: đây là 1 async function dùng trực
    // tiếp làm route handler, nếu lỗi ném ra ngoài phạm vi try/catch cũ (VD
    // từ dataAccess/fs) sẽ trở thành 1 unhandled rejection làm SẬP CẢ SERVER
    // (xem giải thích trong server.js) thay vì chỉ trả lỗi 500 cho riêng
    // request này.
    console.error('Lỗi tải lên đáp án chi tiết:', err);
    return res.status(500).json({ message: `Tải lên đáp án chi tiết thất bại: ${err.message}` });
  }
}

// [Giáo viên] Gỡ file đáp án chi tiết khỏi đề thi
function deleteAnswerKey(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam || exam.createdBy !== req.user.id) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  removeAnswerKeyFilesFromDisk(exam.answerKeyFile);
  dataAccess.updateById('exams', exam.id, { answerKeyFile: null });
  return res.json({ ok: true });
}

// Tải/Xem file đáp án chi tiết - CÔNG KHAI (không yêu cầu đăng nhập) để học
// sinh quét mã QR mở trực tiếp bằng điện thoại mà không cần đăng nhập lại
// trên máy đó. An toàn vì tên file trên đĩa là UUID ngẫu nhiên (không đoán
// được nếu không có đúng link), giống hệt cơ chế file đính kèm chat.
// Chế độ xem (?inline=1): nếu file gốc là Word, ưu tiên trả về bản PDF xem
// trước đã tạo sẵn lúc upload (trình duyệt hiển thị PDF trực tiếp được).
function downloadAnswerKey(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam || !exam.answerKeyFile || !exam.answerKeyFile.filename) {
    return res.status(404).json({ message: 'Đề thi này chưa có file đáp án chi tiết' });
  }
  const { filename, previewPdfFilename, mimeType, originalName } = exam.answerKeyFile;

  if (req.query.inline === '1') {
    const useFilename = previewPdfFilename || filename;
    const useMime = previewPdfFilename ? 'application/pdf' : mimeType;
    const filePath = path.join(ANSWER_KEY_DIR, useFilename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Tệp đáp án đã bị xoá khỏi máy chủ' });
    }
    res.setHeader('Content-Type', useMime || 'application/octet-stream');
    return res.sendFile(filePath);
  }

  const filePath = path.join(ANSWER_KEY_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ message: 'Tệp đáp án đã bị xoá khỏi máy chủ' });
  }
  return res.download(filePath, originalName || filename);
}

// [Giáo viên] So khớp THỬ xem file đáp án chi tiết (Word/PDF) có nhắc tới
// đủ "Câu N" cho từng câu trong đề hay không - dùng để cảnh báo TRƯỚC khi
// giao đề cho học sinh, tránh thiếu trang/thiếu câu trong file đáp án.
// Đứng độc lập (không cần examId) để dùng được cả lúc TẠO đề mới (đã biết
// trước số câu từ file Word vừa tách) lẫn lúc tải đáp án cho đề đã có sẵn.
async function checkAnswerKeyCoverage(req, res) {
  if (!req.file) {
    return res.status(400).json({ message: 'Không có tệp nào được tải lên' });
  }

  // `topicCounts`: mảng JSON số câu của TỪNG CHỦ ĐỀ theo đúng thứ tự (VD
  // "[10,15]") - PHẢN ÁNH ĐÚNG việc đề đánh số lại từ Câu 1 ở mỗi chủ đề,
  // xem giải thích chi tiết trong answerKeyCoverageService.js. Vẫn nhận
  // `totalQuestions` (số nguyên) làm phương án dự phòng cho client cũ/đơn
  // giản chưa gửi được breakdown theo chủ đề - khi đó coi cả đề là 1 chủ đề.
  let topicCounts;
  try {
    topicCounts = req.body.topicCounts ? JSON.parse(req.body.topicCounts) : null;
  } catch {
    topicCounts = null;
  }
  if (!Array.isArray(topicCounts) || topicCounts.length === 0) {
    const totalQuestions = parseInt(req.body.totalQuestions, 10);
    if (!totalQuestions || totalQuestions <= 0) {
      return res.status(400).json({ message: 'Thiếu topicCounts hoặc totalQuestions hợp lệ' });
    }
    topicCounts = [totalQuestions];
  }

  try {
    const result = await answerKeyCoverageService.checkAnswerKeyCoverage(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname,
      topicCounts
    );
    return res.json(result);
  } catch (err) {
    console.error('Lỗi khi so khớp đáp án chi tiết:', err.message);
    return res.status(500).json({ message: `Không đọc được nội dung file để so khớp: ${err.message}` });
  }
}

// Tạo đề thi mới (có thể kèm danh sách học sinh được giao ngay)
function createExam(req, res) {
  const {
    title, description, durationMinutes, assignedTo, status, examMode,
  } = req.body;

  if (!title || !durationMinutes) {
    return res.status(400).json({ message: 'Thiếu title hoặc durationMinutes' });
  }
  if (examMode !== undefined && !EXAM_MODES.includes(examMode)) {
    return res.status(400).json({ message: 'Chế độ đề không hợp lệ (Luyện đề hoặc Ôn tập)' });
  }

  const roadmapSettings = readRoadmapSettings(req.body);
  if (roadmapSettings.error) {
    return res.status(400).json({ message: roadmapSettings.error });
  }

  // Chỉ giao được cho học sinh của chính giáo viên này.
  const own = ownStudentIds(req.user.id);
  const assignedStudentIds = Array.isArray(assignedTo) ? assignedTo.filter((id) => own.has(id)) : [];
  const initialStatus = status || (assignedStudentIds.length > 0 ? 'assigned' : 'draft');

  const exam = {
    id: `e-${uuidv4()}`,
    title,
    description: description || '',
    createdBy: req.user.id,
    assignedTo: assignedStudentIds,
    durationMinutes: Number(durationMinutes),
    status: initialStatus,
    // 'practice' Luyện đề (chấm điểm) | 'review' Ôn tập (chỉ đếm câu đúng, câu sai)
    examMode: examMode || 'practice',
    // Mặc định: AI tự gửi lộ trình + bài luyện tập ngay khi học sinh nộp bài.
    aiRoadmapMode: 'auto',
    aiRoadmapExercises: true,
    ...roadmapSettings.changes,
    createdAt: new Date().toISOString(),
  };

  dataAccess.insert('exams', exam);
  return res.status(201).json(exam);
}

// Lấy danh sách đề thi do giáo viên hiện tại tạo (kèm số lượng câu hỏi thực tế)
function listMyExams(req, res) {
  const exams = dataAccess.findMany('exams', { createdBy: req.user.id });
  const allQuestions = dataAccess.findAll('questions');

  const enriched = exams.map((exam) => {
    const questions = allQuestions.filter((q) => q.examId === exam.id);
    return {
      ...withRoadmapSettings(exam),
      questionsCount: questions.length,
      typeCounts: countTypes(questions),
    };
  });

  return res.json(enriched);
}

// Lấy chi tiết 1 đề thi kèm danh sách câu hỏi (chỉ chủ sở hữu đề mới xem được)
function getExamDetail(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền xem đề thi này' });
  }

  const questions = dataAccess.findMany('questions', { examId: exam.id });
  return res.json({ ...withRoadmapSettings(exam), questions });
}

// Cập nhật thông tin đề thi (tiêu đề, mô tả, thời gian, trạng thái)
function updateExam(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền chỉnh sửa đề thi này' });
  }

  const {
    title, description, durationMinutes, status, examMode,
  } = req.body;
  const changes = {};

  if (title !== undefined) {
    if (!title.trim()) return res.status(400).json({ message: 'Tên đề thi không được để trống' });
    changes.title = title.trim();
  }
  if (description !== undefined) {
    changes.description = description;
  }
  if (durationMinutes !== undefined) {
    const mins = Number(durationMinutes);
    if (isNaN(mins) || mins < 1) return res.status(400).json({ message: 'Thời gian làm bài không hợp lệ' });
    changes.durationMinutes = mins;
  }
  if (status !== undefined) {
    if (!['draft', 'assigned'].includes(status)) {
      return res.status(400).json({ message: 'Trạng thái đề thi không hợp lệ (draft hoặc assigned)' });
    }
    changes.status = status;
  }
  // Chỉ áp dụng cho các lần nộp sau; bài đã nộp giữ nguyên cách chấm lúc nộp.
  if (examMode !== undefined) {
    if (!EXAM_MODES.includes(examMode)) {
      return res.status(400).json({ message: 'Chế độ đề không hợp lệ (Luyện đề hoặc Ôn tập)' });
    }
    changes.examMode = examMode;
  }
  const roadmapSettings = readRoadmapSettings(req.body);
  if (roadmapSettings.error) {
    return res.status(400).json({ message: roadmapSettings.error });
  }
  Object.assign(changes, roadmapSettings.changes);

  const updated = dataAccess.updateById('exams', exam.id, changes);
  return res.json(withRoadmapSettings(updated));
}

// Xoá đề thi và toàn bộ dữ liệu liên quan (câu hỏi, bài nộp của học sinh)
function deleteExam(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền xoá đề thi này' });
  }

  // 1. Xoá toàn bộ câu hỏi của đề
  const questions = dataAccess.findMany('questions', { examId: exam.id });
  questions.forEach((q) => dataAccess.removeById('questions', q.id));

  // 2. Xoá toàn bộ bài nộp và chi tiết câu trả lời thuộc đề thi này
  const submissions = dataAccess.findMany('submissions', { examId: exam.id });
  const affectedStudentIds = [...new Set(submissions.map((s) => s.studentId))];
  submissions.forEach((submission) => {
    dataAccess
      .findMany('submission_answers', { submissionId: submission.id })
      .forEach((answer) => dataAccess.removeById('submission_answers', answer.id));
    dataAccess.removeById('submissions', submission.id);
  });

  // 2b. Tính lại thống kê điểm yếu tổng hợp (student_topic_stats) của các
  // học sinh vừa bị xoá bài nộp, để trang "Chuẩn đoán điểm yếu" của học
  // sinh không còn hiện dữ liệu "ma" từ đề đã xoá.
  weaknessAnalysisService.recomputeStudentTopicStats(affectedStudentIds);

  // 3. Xoá mọi đề xuất AI/lộ trình có nguồn gốc phân tích TỪ đề này (mỗi đề
  // có lộ trình riêng - xoá đề thì xoá luôn lộ trình sinh ra từ đề đó).
  dataAccess
    .findMany('generated_exercises', { sourceExamId: exam.id })
    .forEach((proposal) => dataAccess.removeById('generated_exercises', proposal.id));

  // 4. Nếu đề này CHÍNH LÀ đề bài tập được tạo ra từ việc duyệt 1 đề xuất
  // AI (đề "con"), xoá luôn đề xuất đó vì tài liệu đại diện cho nó không
  // còn tồn tại.
  const asApprovedResultOf = dataAccess.findOne('generated_exercises', { examId: exam.id });
  if (asApprovedResultOf) {
    dataAccess.removeById('generated_exercises', asApprovedResultOf.id);
  }

  // 5. Xoá đề thi
  dataAccess.removeById('exams', exam.id);

  return res.status(204).send();
}

// [Giáo viên] Xem kết quả từng học sinh đã nộp đề này, kèm chủ đề yếu được
// phân tích RIÊNG cho đề này (không gộp với các đề khác) và trạng thái đề
// xuất AI (nếu đã sinh) - dùng cho luồng "mỗi đề có 1 lộ trình ôn tập riêng".
function getExamSubmissions(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền xem đề thi này' });
  }

  const submissions = dataAccess.findMany('submissions', { examId: exam.id });
  const allProposals = dataAccess.findMany('generated_exercises', { sourceExamId: exam.id });

  const enriched = submissions.map((submission) => {
    const student = dataAccess.findById('users', submission.studentId);
    const weakTags = weaknessAnalysisService.getWeakTagsForSubmission(submission.id);
    const proposal = allProposals.find((p) => p.sourceSubmissionId === submission.id) || null;

    // Lấy toàn bộ các lần làm của học sinh này trên đề thi này để đo lường tiến bộ
    const studentExamSubs = submissions
      .filter((s) => s.studentId === submission.studentId)
      .sort((a, b) => (a.attempt || 1) - (b.attempt || 1));
    const attemptsCount = studentExamSubs.length;
    // Bài ở chế độ Ôn tập không có điểm (score = null) nên không so sánh.
    const scored = studentExamSubs.filter((s) => typeof s.score === 'number');
    const firstScore = scored[0]?.score ?? null;
    const latestScore = scored[scored.length - 1]?.score ?? null;
    const maxScore = scored.length ? Math.max(...scored.map((s) => s.score)) : null;
    const scoreDiff = scored.length ? Math.round((latestScore - firstScore) * 100) / 100 : null;

    return {
      submissionId: submission.id,
      studentId: submission.studentId,
      studentName: student ? student.name : submission.studentId,
      studentClassName: student ? student.className : null,
      score: submission.score,
      correctCount: submission.correctCount,
      totalQuestions: submission.totalQuestions,
      submittedAt: submission.submittedAt,
      attempt: submission.attempt || 1,
      timeSpentSeconds: submission.timeSpentSeconds ?? null,
      violationCount: submission.violationCount ?? 0,
      submitReason: submission.submitReason || null,
      attemptsCount,
      firstScore,
      latestScore,
      maxScore,
      scoreDiff,
      weakTags,
      proposal: proposal
        ? {
            id: proposal.id,
            status: proposal.status,
            roadmap: proposal.roadmap,
            exercisesCount: proposal.exercises.length,
            hasExam: Boolean(proposal.examId),
          }
        : null,
    };
  });

  return res.json(enriched);
}

// [Giáo viên] Xem chi tiết TỪNG CÂU của 1 bài nộp cụ thể (học sinh chọn gì,
// đáp án đúng là gì, đúng/sai) - trước đây giáo viên chỉ thấy điểm tổng và
// chủ đề yếu, không xem được bài làm thật của học sinh.
function getSubmissionDetailForTeacher(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền xem đề thi này' });
  }

  const submission = dataAccess.findById('submissions', req.params.submissionId);
  if (!submission || submission.examId !== exam.id) {
    return res.status(404).json({ message: 'Không tìm thấy bài nộp trong đề thi này' });
  }

  const answers = dataAccess.findMany('submission_answers', { submissionId: submission.id });
  const questions = dataAccess.findMany('questions', { examId: exam.id });

  const detailedAnswers = questions.map((q) => {
    const ans = answers.find((a) => a.questionId === q.id);
    return {
      ...(ans || {}),
      questionId: q.id,
      type: questionTypeOf(q),
      content: q.content,
      options: q.options,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation || null,
      selectedAnswer: ans ? ans.selectedAnswer : null,
      isCorrect: ans ? ans.isCorrect : false,
      tags: q.tags || [],
      level: normalizeLevel(q.level),
      diagram: q.diagram || null,
    };
  });

  const student = dataAccess.findById('users', submission.studentId);
  const weakTags = weaknessAnalysisService.getWeakTagsForSubmission(submission.id);
  const allProposals = dataAccess.findMany('generated_exercises', { sourceSubmissionId: submission.id });
  allProposals.sort((a, b) => new Date(b.generatedAt || 0) - new Date(a.generatedAt || 0));
  const proposal = allProposals[0] || null;

  // Lấy lịch sử tất cả các đợt làm bài của học sinh này trên đề thi này
  const historySubmissions = dataAccess
    .findMany('submissions', { examId: exam.id, studentId: submission.studentId })
    .sort((a, b) => (a.attempt || 1) - (b.attempt || 1));

  return res.json({
    ...submission,
    studentName: student ? student.name : submission.studentId,
    studentClassName: student ? student.className : null,
    examTitle: exam.title,
    aiRoadmapMode: roadmapJobService.roadmapModeOf(exam),
    aiRoadmapExercises: roadmapJobService.roadmapExercisesOf(exam),
    aiJob: roadmapJobService.publicJob(submission.aiJob),
    weakTags,
    proposal,
    answers: detailedAnswers,
    historySubmissions,
  });
}

// Thêm câu hỏi vào đề thi, mỗi câu hỏi bắt buộc phải gắn ít nhất 1 tag chủ đề
function addQuestion(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền sửa đề thi này' });
  }

  const { tags, difficulty, level } = req.body;
  const error = questionError(req.body);
  if (error) return res.status(400).json({ message: `Câu hỏi chưa hợp lệ: ${error}` });

  const question = {
    id: `q-${uuidv4()}`,
    examId: exam.id,
    ...questionFields(req.body),
    tags,
    difficulty: difficulty || 'medium',
    level: normalizeLevel(level),
    createdAt: new Date().toISOString(),
  };

  dataAccess.insert('questions', question);
  return res.status(201).json(question);
}

// Sửa 1 câu hỏi đã tồn tại trong đề (vẫn phải thuộc đề của giáo viên này)
function updateQuestion(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền sửa đề thi này' });
  }

  const question = dataAccess.findById('questions', req.params.questionId);
  if (!question || question.examId !== exam.id) {
    return res.status(404).json({ message: 'Không tìm thấy câu hỏi trong đề thi này' });
  }

  const {
    content, options, correctAnswer, tags, difficulty, level, explanation,
  } = req.body;
  const changes = {};
  // Đổi mức độ (gửi '' hoặc null để bỏ mức độ)
  if (level !== undefined) changes.level = normalizeLevel(level);
  if (content) changes.content = content;
  if (options) changes.options = options;
  if (correctAnswer) changes.correctAnswer = correctAnswer;
  if (explanation !== undefined) changes.explanation = explanation || null;
  if (tags) changes.tags = tags;
  if (difficulty) changes.difficulty = difficulty;
  // Đổi phương án / đáp án thì câu hỏi sau khi sửa vẫn phải chấm được.
  if (options || correctAnswer) {
    const next = { ...question, ...changes };
    const error = questionError(next);
    if (error) return res.status(400).json({ message: `Câu hỏi chưa hợp lệ: ${error}` });
    changes.correctAnswer = questionFields(next).correctAnswer;
  }

  const updated = dataAccess.updateById('questions', question.id, changes);
  return res.json(updated);
}

// Xoá 1 câu hỏi khỏi đề
function deleteQuestion(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền sửa đề thi này' });
  }

  const question = dataAccess.findById('questions', req.params.questionId);
  if (!question || question.examId !== exam.id) {
    return res.status(404).json({ message: 'Không tìm thấy câu hỏi trong đề thi này' });
  }

  dataAccess.removeById('questions', question.id);
  return res.status(204).send();
}

// Giao đề cho danh sách học sinh (thay thế toàn bộ assignedTo hiện tại)
function assignExam(req, res) {
  const exam = dataAccess.findById('exams', req.params.examId);
  if (!exam) {
    return res.status(404).json({ message: 'Không tìm thấy đề thi' });
  }
  if (exam.createdBy !== req.user.id) {
    return res.status(403).json({ message: 'Bạn không có quyền giao đề thi này' });
  }

  const { studentIds } = req.body;
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ message: 'studentIds phải là mảng khác rỗng' });
  }

  const questionCount = dataAccess.findMany('questions', { examId: exam.id }).length;
  if (questionCount === 0) {
    return res.status(400).json({ message: 'Đề thi chưa có câu hỏi, không thể giao' });
  }

  // Kiểm tra tất cả id đều là học sinh của chính giáo viên này
  const own = ownStudentIds(req.user.id);
  const invalidIds = studentIds.filter((id) => !own.has(id));
  if (invalidIds.length > 0) {
    return res.status(400).json({ message: `Các id sau không phải học sinh của bạn: ${invalidIds.join(', ')}` });
  }

  const updated = dataAccess.updateById('exams', exam.id, {
    assignedTo: studentIds,
    status: 'assigned',
  });
  return res.json(updated);
}

module.exports = {
  createExam,
  listMyExams,
  getExamDetail,
  updateExam,
  deleteExam,
  getExamSubmissions,
  getSubmissionDetailForTeacher,
  addQuestion,
  updateQuestion,
  deleteQuestion,
  assignExam,
  uploadAnswerKey,
  deleteAnswerKey,
  downloadAnswerKey,
  checkAnswerKeyCoverage,
};
