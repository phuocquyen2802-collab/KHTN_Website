// Mỗi tài khoản giáo viên là 1 "lớp học" riêng, không dùng chung với giáo
// viên khác: học sinh, nhóm, đề thi, bài nộp, thống kê, lộ trình AI, thông báo,
// tin nhắn, ngân hàng đề, trò chơi và bảng xếp hạng đều tách theo giáo viên.
//
// - Học sinh thuộc giáo viên tạo ra tài khoản: trường `teacherId`.
// - Đề thi, nhóm, ngân hàng đề: `createdBy`; thông báo: `authorId`.
// - Học sinh có từ trước khi tách lớp (chưa có teacherId) thuộc tài khoản giáo
//   viên quản trị (giáo viên chính) - gắn tự động lúc máy chủ khởi động và khi
//   gặp lại học sinh chưa có giáo viên.

const dataAccess = require('../models/dataAccess');
const { ensureTeacherAdmin } = require('./teacherAdmin');

function adminTeacherId() {
  ensureTeacherAdmin();
  const admin = dataAccess.findOne('users', (u) => u.role === 'teacher' && u.isAdmin === true);
  return admin ? admin.id : null;
}

// Gắn học sinh chưa có giáo viên cho tài khoản quản trị. Trả về số học sinh vừa gắn.
function ensureStudentOwners() {
  const orphan = (u) => u.role === 'student' && !u.teacherId;
  if (!dataAccess.findOne('users', orphan)) return 0;
  const owner = adminTeacherId();
  if (!owner) return 0;
  return dataAccess.updateMany('users', orphan, { teacherId: owner });
}

// Học sinh của 1 giáo viên.
function ownStudents(teacherId) {
  let students = dataAccess.findMany('users', { role: 'student' });
  if (students.some((s) => !s.teacherId) && ensureStudentOwners()) {
    students = dataAccess.findMany('users', { role: 'student' });
  }
  return students.filter((s) => s.teacherId === teacherId);
}

function ownStudentIds(teacherId) {
  return new Set(ownStudents(teacherId).map((s) => s.id));
}

// Học sinh `studentId` nếu thuộc giáo viên này, ngược lại null.
function findOwnStudent(teacherId, studentId) {
  let student = dataAccess.findById('users', String(studentId || ''));
  if (!student || student.role !== 'student') return null;
  if (!student.teacherId && ensureStudentOwners()) student = dataAccess.findById('users', student.id);
  return student.teacherId === teacherId ? student : null;
}

// Giáo viên của 1 học sinh (id), null nếu không tìm thấy.
function teacherIdOfStudent(studentId) {
  let student = dataAccess.findById('users', String(studentId || ''));
  if (!student || student.role !== 'student') return null;
  if (!student.teacherId && ensureStudentOwners()) student = dataAccess.findById('users', student.id);
  return student.teacherId || null;
}

// Ngân hàng đề của 1 giáo viên (id), dùng cho trò chơi của học sinh lớp đó.
function ownBankIds(teacherId) {
  return new Set(dataAccess.findMany('question_banks', { createdBy: teacherId }).map((b) => b.id));
}

module.exports = {
  adminTeacherId,
  ensureStudentOwners,
  ownStudents,
  ownStudentIds,
  findOwnStudent,
  teacherIdOfStudent,
  ownBankIds,
};
