// Giáo viên quản trị (tài khoản chính - utils/teacherAdmin.js) quản lý tài khoản
// các giáo viên khác: xem danh sách, thêm, sửa, đặt lại mật khẩu, xoá.
//
// - Tài khoản (lưu ở trường `email` như học sinh) để trống thì tự tạo từ họ tên:
//   viết liền, không dấu, trùng thì thêm số (utils/accountName.js).
// - Mật khẩu quản trị viên đặt là mật khẩu tạm, KHÔNG lưu bản xem lại được (khác
//   học sinh): chỉ hiện 1 lần ngay sau khi tạo / đặt lại để gửi cho giáo viên,
//   và giáo viên phải đổi mật khẩu ở lần đăng nhập tới (cờ passwordSetByAdmin).
// - Mỗi giáo viên là 1 lớp riêng (utils/teacherScope.js): giáo viên mới bắt đầu
//   với danh sách học sinh, đề thi, ngân hàng đề, thông báo... trống.
// - Xoá giáo viên: học sinh, đề thi, nhóm học sinh, ngân hàng đề và thông báo của
//   giáo viên đó chuyển sang tài khoản quản trị viên đang xoá, để học sinh không
//   mất tài khoản, đề đã giao, kết quả đã làm và lộ trình ôn tập.
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const dataAccess = require('../models/dataAccess');
const loginGuard = require('../services/loginGuard');
const { EMAIL_RE } = require('./passwordResetController');
const { MIN_PASSWORD_LENGTH, mustChangePassword, generatePassword } = require('../utils/passwordPolicy');
const {
  ACCOUNT_RE, accountKey, accountFromName, uniqueAccount, takenAccounts,
} = require('../utils/accountName');
const { isTeacherAdmin } = require('../utils/teacherAdmin');

const SALT_ROUNDS = 10;
const MAX_NAME = 100;
const MAX_ACCOUNT = 60;
const NOT_FOUND = { message: 'Không tìm thấy tài khoản giáo viên' };
const INVALID_ACCOUNT = 'Tài khoản chỉ gồm chữ không dấu và số (VD: nguyenvanan)';
const TAKEN_ACCOUNT = 'Tài khoản này đã có người dùng, hãy chọn tài khoản khác';
const INVALID_EMAIL = 'Email khôi phục không hợp lệ';
const SHORT_PASSWORD = `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự`;

const cleanName = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

function findTeacher(id) {
  const user = dataAccess.findById('users', String(id || ''));
  return user && user.role === 'teacher' ? user : null;
}

// Đếm dữ liệu theo người tạo: { [userId]: số dòng }.
function countBy(rows, field) {
  const counts = new Map();
  rows.forEach((r) => counts.set(r[field], (counts.get(r[field]) || 0) + 1));
  return counts;
}

// Số dữ liệu từng giáo viên đã tạo (hiện trong danh sách và báo trước khi xoá).
// Đề thi không tính các đề luyện tập AI tự sinh (nằm trong đề gốc).
function ownedCounts() {
  const students = countBy(dataAccess.findMany('users', { role: 'student' }), 'teacherId');
  const exams = countBy(dataAccess.findAll('exams').filter((e) => !e.isAiGenerated), 'createdBy');
  const groups = countBy(dataAccess.findAll('student_groups'), 'createdBy');
  const banks = countBy(dataAccess.findAll('question_banks'), 'createdBy');
  const announcements = countBy(dataAccess.findAll('announcements'), 'authorId');
  return (id) => ({
    students: students.get(id) || 0,
    exams: exams.get(id) || 0,
    groups: groups.get(id) || 0,
    banks: banks.get(id) || 0,
    announcements: announcements.get(id) || 0,
  });
}

function publicTeacher(user, viewerId, counts) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    recoveryEmail: user.recoveryEmail || null,
    isAdmin: isTeacherAdmin(user),
    isMe: user.id === viewerId,
    // Còn dùng mật khẩu tạm do quản trị viên đặt (chưa đăng nhập đổi mật khẩu)
    mustChangePassword: mustChangePassword(user),
    createdAt: user.createdAt || null,
    lastActiveAt: user.lastActiveAt || null,
    counts,
  };
}

// Tài khoản gõ vào (hoặc tự tạo từ họ tên). Trả về { account } hoặc { status, message }.
function pickAccount(typed, name, taken) {
  const account = accountKey(typed);
  if (!account) {
    const base = accountFromName(name);
    if (!base) return { status: 400, message: 'Họ tên phải có chữ cái để tạo tài khoản' };
    return { account: uniqueAccount(base.slice(0, MAX_ACCOUNT - 3), taken) };
  }
  if (!ACCOUNT_RE.test(account) || account.length > MAX_ACCOUNT) return { status: 400, message: INVALID_ACCOUNT };
  if (taken.has(account)) return { status: 409, message: TAKEN_ACCOUNT };
  return { account };
}

function listTeachers(req, res) {
  const countsOf = ownedCounts();
  const teachers = dataAccess.findMany('users', { role: 'teacher' })
    .slice()
    .sort((a, b) => (Number(isTeacherAdmin(b)) - Number(isTeacherAdmin(a)))
      || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  return res.json(teachers.map((t) => publicTeacher(t, req.user.id, countsOf(t.id))));
}

async function createTeacher(req, res) {
  const body = req.body || {};
  const name = cleanName(body.name);
  if (!name) return res.status(400).json({ message: 'Nhập họ và tên giáo viên' });
  if (name.length > MAX_NAME) return res.status(400).json({ message: `Họ và tên tối đa ${MAX_NAME} ký tự` });

  const picked = pickAccount(body.email, name, takenAccounts());
  if (picked.status) return res.status(picked.status).json({ message: picked.message });

  const password = String(body.password || '').trim() || generatePassword();
  if (password.length < MIN_PASSWORD_LENGTH) return res.status(400).json({ message: SHORT_PASSWORD });
  const recoveryEmail = String(body.recoveryEmail || '').trim();
  if (recoveryEmail && !EMAIL_RE.test(recoveryEmail)) return res.status(400).json({ message: INVALID_EMAIL });

  const teacher = {
    id: `u-${uuidv4()}`,
    name,
    email: picked.account,
    passwordHash: await bcrypt.hash(password, SALT_ROUNDS),
    role: 'teacher',
    className: null,
    recoveryEmail: recoveryEmail || null,
    isAdmin: false,
    // Mật khẩu tạm: giáo viên phải đổi ở lần đăng nhập đầu (utils/passwordPolicy.js)
    passwordSetByAdmin: true,
    createdBy: req.user.id,
    createdAt: new Date().toISOString(),
  };
  dataAccess.insert('users', teacher);
  const counts = { students: 0, exams: 0, groups: 0, banks: 0, announcements: 0 };
  // Mật khẩu chỉ trả về lần này để quản trị viên gửi cho giáo viên.
  return res.status(201).json({ ...publicTeacher(teacher, req.user.id, counts), password });
}

// Sửa họ tên, tài khoản đăng nhập, email khôi phục (kể cả tài khoản của chính mình).
function updateTeacher(req, res) {
  const teacher = findTeacher(req.params.teacherId);
  if (!teacher) return res.status(404).json(NOT_FOUND);
  const { name, email, recoveryEmail } = req.body || {};
  const changes = {};

  if (name !== undefined) {
    const value = cleanName(name);
    if (!value) return res.status(400).json({ message: 'Họ và tên không được để trống' });
    if (value.length > MAX_NAME) return res.status(400).json({ message: `Họ và tên tối đa ${MAX_NAME} ký tự` });
    changes.name = value;
  }
  if (email !== undefined) {
    const account = accountKey(email);
    if (!account) return res.status(400).json({ message: 'Tài khoản không được để trống' });
    if (account !== accountKey(teacher.email)) {
      if (!ACCOUNT_RE.test(account) || account.length > MAX_ACCOUNT) return res.status(400).json({ message: INVALID_ACCOUNT });
      if (takenAccounts(teacher.id).has(account)) return res.status(409).json({ message: TAKEN_ACCOUNT });
      changes.email = account;
    }
  }
  if (recoveryEmail !== undefined) {
    const value = String(recoveryEmail || '').trim();
    if (value && !EMAIL_RE.test(value)) return res.status(400).json({ message: INVALID_EMAIL });
    changes.recoveryEmail = value || null;
  }

  const updated = Object.keys(changes).length ? dataAccess.updateById('users', teacher.id, changes) : teacher;
  return res.json(publicTeacher(updated, req.user.id, ownedCounts()(updated.id)));
}

// Đặt lại mật khẩu (VD giáo viên quên). Không gửi mật khẩu thì tự tạo ngẫu
// nhiên. Giáo viên phải đổi lại ở lần đăng nhập tới; mở khoá nếu đang bị khoá.
async function resetTeacherPassword(req, res) {
  const teacher = findTeacher(req.params.teacherId);
  if (!teacher) return res.status(404).json(NOT_FOUND);
  if (teacher.id === req.user.id) {
    return res.status(400).json({ message: 'Đổi mật khẩu của chính bạn trong mục Cài đặt' });
  }
  const password = String(req.body?.password || '').trim() || generatePassword();
  if (password.length < MIN_PASSWORD_LENGTH) return res.status(400).json({ message: SHORT_PASSWORD });

  const updated = dataAccess.updateById('users', teacher.id, {
    passwordHash: await bcrypt.hash(password, SALT_ROUNDS),
    passwordSetByAdmin: true,
  });
  loginGuard.clearFailures(updated.email);
  return res.json({ ...publicTeacher(updated, req.user.id, ownedCounts()(updated.id)), password });
}

// Xoá tài khoản giáo viên. Dữ liệu giáo viên đó tạo chuyển sang người xoá.
// Giáo viên đang đăng nhập sẽ bị đăng xuất ở lần gọi máy chủ tới (ACCOUNT_DELETED).
// Chuyển lớp của giáo viên `teacher` sang `to` rồi xoá tài khoản. Trả về số đã chuyển.
function removeTeacher(teacher, to) {
  // Đếm trước khi chuyển (giống số đã báo trong hộp xác nhận xoá).
  const moved = ownedCounts()(teacher.id);
  dataAccess.updateMany('users', (u) => u.role === 'student' && u.teacherId === teacher.id, { teacherId: to });
  dataAccess.updateMany('exams', { createdBy: teacher.id }, { createdBy: to });
  dataAccess.updateMany('student_groups', { createdBy: teacher.id }, { createdBy: to });
  dataAccess.updateMany('question_banks', { createdBy: teacher.id }, { createdBy: to });
  dataAccess.updateMany('announcements', { authorId: teacher.id }, { authorId: to });
  dataAccess.removeById('users', teacher.id);
  loginGuard.clearFailures(teacher.email);
  return moved;
}

function deleteTeacher(req, res) {
  const teacher = findTeacher(req.params.teacherId);
  if (!teacher) return res.status(404).json(NOT_FOUND);
  if (teacher.id === req.user.id) return res.status(400).json({ message: 'Không thể xoá tài khoản bạn đang dùng' });
  if (isTeacherAdmin(teacher)) return res.status(400).json({ message: 'Không thể xoá tài khoản quản trị' });
  const moved = removeTeacher(teacher, req.user.id);
  return res.json({ deletedId: teacher.id, name: teacher.name, moved });
}

// Xoá nhiều tài khoản giáo viên (chọn hoặc "Xoá tất cả"). body: { teacherIds }.
// Bỏ qua tài khoản quản trị và chính mình. Lớp của các giáo viên này chuyển sang
// người xoá.
function bulkDeleteTeachers(req, res) {
  const wanted = new Set(Array.isArray(req.body?.teacherIds) ? req.body.teacherIds : []);
  const teachers = dataAccess.findMany('users', (u) => u.role === 'teacher' && wanted.has(u.id)
    && u.id !== req.user.id && !isTeacherAdmin(u));
  if (!teachers.length) return res.status(400).json({ message: 'Chọn ít nhất 1 tài khoản giáo viên để xoá' });
  const moved = { students: 0, exams: 0, groups: 0, banks: 0, announcements: 0 };
  teachers.forEach((t) => {
    const m = removeTeacher(t, req.user.id);
    Object.keys(moved).forEach((k) => { moved[k] += m[k] || 0; });
  });
  return res.json({ deleted: teachers.length, deletedIds: teachers.map((t) => t.id), moved });
}

module.exports = {
  listTeachers, createTeacher, updateTeacher, resetTeacherPassword, deleteTeacher, bulkDeleteTeachers,
};
