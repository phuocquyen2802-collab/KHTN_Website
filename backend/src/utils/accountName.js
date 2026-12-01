// Tài khoản (tên đăng nhập) của học sinh: họ tên viết liền, không dấu, chữ
// thường - VD "Nguyễn Văn An" -> "nguyenvanan" (giống tài khoản giáo viên
// "nguyenkimchi"). Không cần email. Hai bạn trùng tên thì bạn sau thêm số:
// "nguyenvanan2", "nguyenvanan3"...
//
// Trong dữ liệu, tài khoản vẫn nằm ở trường `email` (tên cũ, giữ nguyên để
// không phải đổi dữ liệu); tài khoản cũ dạng email vẫn đăng nhập được.
// Bản tương ứng ở giao diện: frontend/src/utils/studentImport.js.

const dataAccess = require('../models/dataAccess');

// Chữ cái, số và . _ - @ (để tài khoản cũ dạng email vẫn hợp lệ).
const ACCOUNT_RE = /^[a-z0-9._@-]+$/;

function stripVietnamese(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd');
}

// Dạng chuẩn để so khớp: bỏ dấu, bỏ mọi khoảng trắng, chữ thường. Học sinh
// gõ "Nguyễn Văn An" hay "NguyenVanAn" khi đăng nhập đều ra "nguyenvanan".
function accountKey(text) {
  return stripVietnamese(text).toLowerCase().replace(/\s+/g, '');
}

// Tài khoản tự tạo từ họ tên: chỉ giữ chữ cái và số.
function accountFromName(name) {
  return stripVietnamese(name).toLowerCase().replace(/[^a-z0-9]/g, '');
}

// `taken`: Set các accountKey đã dùng. Trả về base hoặc base2, base3...
function uniqueAccount(base, taken) {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i += 1) {
    if (!taken.has(`${base}${i}`)) return `${base}${i}`;
  }
}

function takenAccounts(exceptUserId = null) {
  return new Set(dataAccess.findAll('users')
    .filter((u) => u.id !== exceptUserId)
    .map((u) => accountKey(u.email)));
}

// Tìm tài khoản theo chữ người dùng gõ khi đăng nhập / quên mật khẩu: khớp
// đúng từng chữ trước, không có thì so theo dạng chuẩn (chỉ nhận khi khớp
// đúng 1 tài khoản, tránh nhầm sang người khác).
function findUserByAccount(identifier) {
  const raw = String(identifier ?? '').trim();
  if (!raw) return null;
  const users = dataAccess.findAll('users');
  const exact = users.find((u) => u.email === raw);
  if (exact) return exact;
  const key = accountKey(raw);
  const matches = users.filter((u) => accountKey(u.email) === key);
  return matches.length === 1 ? matches[0] : null;
}

module.exports = {
  ACCOUNT_RE, accountKey, accountFromName, uniqueAccount, takenAccounts, findUserByAccount,
};
