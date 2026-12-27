// Công tắc "Cho học sinh dùng AI" của từng giáo viên (trang Cài đặt).
//
// Lưu ở tài khoản giáo viên: `studentAiEnabled` (chưa có = đang bật). Tắt thì
// học sinh của giáo viên đó không dùng được "Giải cùng AI", AI không tự soạn /
// gửi lộ trình sau khi nộp bài và lộ trình đã có tạm ẩn (dữ liệu giữ nguyên,
// bật lại là thấy). Trợ lý AI - Chatbot KHÔNG bị ảnh hưởng.

const dataAccess = require('../models/dataAccess');
const { teacherIdOfStudent } = require('./teacherScope');

const STUDENT_AI_OFF = {
  code: 'STUDENT_AI_OFF',
  message: 'Giáo viên đang tắt tính năng AI này. Bạn vẫn hỏi được Trợ lý AI - Chatbot.',
};

function teacherAllowsAi(teacherId) {
  const teacher = teacherId ? dataAccess.findById('users', teacherId) : null;
  return !teacher || teacher.studentAiEnabled !== false;
}

function studentAiEnabled(studentId) {
  return teacherAllowsAi(teacherIdOfStudent(studentId));
}

// Trạng thái gửi kèm hồ sơ: giáo viên thấy công tắc của mình, học sinh thấy
// công tắc của giáo viên mình.
function studentAiFlagOf(user) {
  return user.role === 'teacher' ? teacherAllowsAi(user.id) : studentAiEnabled(user.id);
}

module.exports = { STUDENT_AI_OFF, studentAiEnabled, studentAiFlagOf };
