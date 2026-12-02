const dataAccess = require('../models/dataAccess');
const weaknessAnalysisService = require('../services/weaknessAnalysisService');
const roadmapJobService = require('../services/roadmapJobService');
const { decryptPassword } = require('../utils/passwordVault');
const { ownStudents, ownStudentIds, findOwnStudent } = require('../utils/teacherScope');

// [Học sinh] Xem các chủ đề yếu nhất của chính mình (kèm theo dữ liệu của từng đề và lộ trình AI)
function getMyWeakTopics(req, res) {
  const studentId = req.user.id;
  const allProposals = dataAccess.findMany('generated_exercises', (r) => r.studentId === studentId);
  const submissions = dataAccess
    .findMany('submissions', { studentId })
    .map((s) => {
      const exam = dataAccess.findById('exams', s.examId);
      const topicStats = weaknessAnalysisService.getTopicStatsForSubmission(s.id);
      const weakTopics = topicStats.filter((t) => t.totalWrong > 0);

      // Chỉ lấy lộ trình AI của chính xác đợt nộp này (không lấy chéo của đợt nộp khác)
      const { roadmap, roadmapStatus } = roadmapJobService.studentRoadmapView(s, allProposals);

      return {
        id: s.id,
        examId: s.examId,
        examTitle: exam ? exam.title : s.examId,
        isAiGenerated: Boolean(exam?.isAiGenerated),
        sourceExamId: exam?.sourceExamId || null,
        attempt: s.attempt || 1,
        score: s.score,
        correctCount: s.correctCount,
        totalQuestions: s.totalQuestions,
        submittedAt: s.submittedAt,
        topicStats,
        weakTopics,
        roadmap,
        roadmapStatus,
      };
    })
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));

  const weakTags = weaknessAnalysisService.getWeakTags(studentId);
  const allTopicStats = weaknessAnalysisService.getStudentTopicStats(studentId);

  return res.json({ weakTags, allTopicStats, submissions });
}

// [Giáo viên] Danh sách học sinh (để chọn xem thống kê hoặc giao đề)
// Chỉ giáo viên gọi được (teacherRoutes dùng requireRole('teacher')). Trả kèm
// mật khẩu đã giải mã để giáo viên xem và xuất file Excel gửi cho lớp;
// null nếu tài khoản tạo trước khi có tính năng này hoặc học sinh đã tự đổi.
function listStudents(req, res) {
  // Mỗi giáo viên chỉ thấy học sinh của mình (utils/teacherScope.js).
  const students = ownStudents(req.user.id)
    .map(({ passwordHash, passwordEnc, ...rest }) => ({
      ...rest,
      password: rest.passwordChangedByStudent ? null : decryptPassword(passwordEnc),
      passwordChangedByStudent: Boolean(rest.passwordChangedByStudent),
    }));
  return res.json(students);
}

// [Giáo viên] Thống kê điểm yếu chi tiết của 1 học sinh
function getStudentStats(req, res) {
  const student = findOwnStudent(req.user.id, req.params.studentId);
  if (!student) {
    return res.status(404).json({ message: 'Không tìm thấy học sinh' });
  }

  const allTopicStats = weaknessAnalysisService.getStudentTopicStats(student.id);
  const weakTags = weaknessAnalysisService.getWeakTags(student.id);

  return res.json({
    student: { id: student.id, name: student.name, className: student.className },
    allTopicStats,
    weakTags,
  });
}

// [Giáo viên] Thống kê điểm yếu chung của cả lớp (gộp theo tag)
// Query param tùy chọn: ?studentIds=id1,id2 để chỉ xét 1 nhóm học sinh
function getClassWeakTopics(req, res) {
  let studentIds;
  const own = ownStudentIds(req.user.id);
  if (req.query.studentIds) {
    studentIds = req.query.studentIds.split(',').map((s) => s.trim()).filter((id) => own.has(id));
  } else {
    studentIds = [...own];
  }

  const classWeakTopics = weaknessAnalysisService.getClassWeakTopics(studentIds);
  return res.json({ studentCount: studentIds.length, classWeakTopics });
}

// [Giáo viên] Toàn bộ bài nộp của mọi học sinh, kèm tên học sinh + tên đề,
// sắp xếp mới nhất trước. Dùng để hiển thị thông báo "có bài nộp mới".
function listAllSubmissions(req, res) {
  // Chỉ bài nộp của học sinh thuộc giáo viên này.
  const students = ownStudents(req.user.id);
  const own = new Set(students.map((s) => s.id));
  const submissions = dataAccess.findMany('submissions', (s) => own.has(s.studentId));
  const exams = dataAccess.findAll('exams');
  const questions = dataAccess.findAll('questions');
  // Dùng để đánh dấu bài nộp nào CHƯA có đề xuất AI (chưa từng bấm "Sinh AI")
  // - hiển thị cảnh báo nhỏ cho giáo viên ở bảng "Lịch sử bài làm".
  const proposals = dataAccess.findAll('generated_exercises');

  const enriched = submissions
    .map((s) => {
      const exam = exams.find((e) => e.id === s.examId);
      const examQuestions = exam ? questions.filter((q) => q.examId === exam.id) : [];
      const totalQuestions = s.totalQuestions || (examQuestions.length > 0 ? examQuestions.length : 0);
      const topicStats = weaknessAnalysisService.getTopicStatsForSubmission(s.id);
      const weakTopics = topicStats.filter((t) => t.totalWrong > 0);
      const hasAiProposal = proposals.some((p) => p.sourceSubmissionId === s.id);
      return {
        ...s,
        totalQuestions,
        studentName: students.find((st) => st.id === s.studentId)?.name || s.studentId,
        examTitle: exam?.title || s.examId,
        topicStats,
        weakTopics,
        hasAiProposal,
      };
    })
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));

  return res.json(enriched);
}

module.exports = { getMyWeakTopics, listStudents, getStudentStats, getClassWeakTopics, listAllSubmissions };
