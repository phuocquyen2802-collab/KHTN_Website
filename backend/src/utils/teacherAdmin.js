// Quyền quản trị tài khoản giáo viên.
//
// Tài khoản giáo viên chính (nguyenkimchi) là quản trị viên: chỉ tài khoản
// này thêm / sửa / đặt lại mật khẩu / xoá được tài khoản các giáo viên khác
// (mục "Tài khoản giáo viên", controllers/teacherAccountController.js).
// Quyền lưu bằng cờ `isAdmin: true` trên tài khoản. Dữ liệu có từ trước khi
// có tính năng này chưa ai mang cờ: tài khoản giáo viên đầu tiên (u-teacher-1,
// không có thì tài khoản giáo viên tạo sớm nhất) tự thành quản trị.

const dataAccess = require('../models/dataAccess');

const FIRST_TEACHER_ID = 'u-teacher-1';

function isTeacherAdmin(user) {
  return Boolean(user && user.role === 'teacher' && user.isAdmin === true);
}

// Chưa có quản trị viên thì gắn cờ cho tài khoản giáo viên đầu tiên.
// Trả về id tài khoản vừa được gắn cờ (hoặc null nếu không cần).
function ensureTeacherAdmin() {
  const teachers = dataAccess.findMany('users', { role: 'teacher' });
  if (!teachers.length || teachers.some(isTeacherAdmin)) return null;
  const first = teachers.find((t) => t.id === FIRST_TEACHER_ID)
    || teachers.slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))[0];
  dataAccess.updateById('users', first.id, { isAdmin: true });
  return first.id;
}

// Tài khoản này có phải quản trị viên không (tự gắn cờ cho dữ liệu cũ nếu cần).
function checkTeacherAdmin(user) {
  if (!user || user.role !== 'teacher') return false;
  return isTeacherAdmin(user) || ensureTeacherAdmin() === user.id;
}

module.exports = { isTeacherAdmin, ensureTeacherAdmin, checkTeacherAdmin };
