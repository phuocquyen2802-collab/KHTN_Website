// Quy định mật khẩu.
//
// Mật khẩu do giáo viên đặt (tạo tài khoản, nhập từ Excel, đặt lại) là mật
// khẩu tạm: giáo viên xem được và thường gửi cho cả lớp. Vì vậy học sinh PHẢI
// tự đổi mật khẩu ngay lần đăng nhập đầu tiên (hoặc sau khi được đặt lại).
// Cờ passwordChangedByStudent = true khi học sinh tự đổi (trang đổi mật khẩu,
// Cài đặt hoặc link khôi phục qua email); giáo viên đặt lại thì về false.
// Tài khoản cũ chưa có cờ này cũng phải đổi.
//
// Giáo viên: tài khoản do giáo viên quản trị tạo hoặc đặt lại mật khẩu mang
// cờ passwordSetByAdmin = true, cũng phải đổi mật khẩu ở lần đăng nhập tới.
// Tài khoản giáo viên không có cờ này (VD tài khoản chính) không bị bắt đổi.

const crypto = require('crypto');

const MIN_PASSWORD_LENGTH = 6;

function mustChangePassword(user) {
  if (!user) return false;
  if (user.role === 'student') return !user.passwordChangedByStudent;
  if (user.role === 'teacher') return user.passwordSetByAdmin === true;
  return false;
}

// Mật khẩu ngẫu nhiên 8 ký tự, bỏ các ký tự dễ nhầm (0/O, 1/l/I) - giống
// frontend/src/utils/studentAccountsExport.js.
function generatePassword(length = 8) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

// Khi học sinh còn phải đổi mật khẩu, máy chủ chỉ cho gọi các API cần cho
// màn hình đổi mật khẩu, đăng xuất, và nộp nốt bài đang làm dở (để không mất
// bài nếu cập nhật này áp dụng lúc học sinh đang làm bài).
const ALLOWED_WHILE_MUST_CHANGE = [
  ['GET', /^\/api\/me\/?$/],
  ['PUT', /^\/api\/me\/password\/?$/],
  ['POST', /^\/api\/chat\/(offline|heartbeat)\/?$/],
  ['GET', /^\/api\/student\/exams\/[^/]+\/?$/],
  ['PATCH', /^\/api\/student\/exams\/[^/]+\/session\/?$/],
  ['POST', /^\/api\/student\/exams\/[^/]+\/submit\/?$/],
];

function allowedWhileMustChange(req) {
  const path = String(req.originalUrl || '').split('?')[0];
  return ALLOWED_WHILE_MUST_CHANGE.some(([method, re]) => method === req.method && re.test(path));
}

module.exports = { MIN_PASSWORD_LENGTH, mustChangePassword, generatePassword, allowedWhileMustChange };
