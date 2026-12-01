// Giáo viên quản lý tài khoản học sinh: tạo, sửa, xoá. Học sinh KHÔNG được
// tự đăng ký (xem authController.register) - giáo viên là người duy nhất
// tạo tài khoản học sinh, để kiểm soát danh sách lớp và tránh tài khoản ảo.

const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const dataAccess = require('../models/dataAccess');
const { encryptPassword, decryptPassword } = require('../utils/passwordVault');
const loginGuard = require('../services/loginGuard');
const gameHistory = require('../services/gameHistoryService');
const { EMAIL_RE } = require('./passwordResetController');
const { MIN_PASSWORD_LENGTH, mustChangePassword, generatePassword } = require('../utils/passwordPolicy');

const SALT_ROUNDS = 10;
const INVALID_RECOVERY_EMAIL = { message: 'Email khôi phục không hợp lệ' };

// Dữ liệu trả về cho giáo viên (kèm mật khẩu giải mã để hiển thị / xuất Excel).
function publicStudent(student) {
  return {
    id: student.id,
    name: student.name,
    email: student.email,
    role: student.role,
    className: student.className,
    recoveryEmail: student.recoveryEmail || null,
    password: decryptPassword(student.passwordEnc),
    mustChangePassword: mustChangePassword(student),
  };
}

// Kiểm tra 1 học sinh cần tạo. Trả về { error } hoặc { value } đã chuẩn hoá.
// `takenEmails`: các tài khoản đã có (để báo trùng, kể cả trùng trong cùng file).
function validateNewStudent(input, takenEmails) {
  const name = String(input.name || '').trim();
  const email = String(input.email || '').trim();
  const className = String(input.className || '').trim();
  const recoveryEmail = String(input.recoveryEmail || '').trim();
  const password = String(input.password || '').trim();

  if (!name) return { error: 'Thiếu họ và tên' };
  if (!email) return { error: 'Thiếu tài khoản / email đăng nhập' };
  if (/\s/.test(email)) return { error: 'Tài khoản không được có dấu cách' };
  if (password && password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự` };
  }
  if (recoveryEmail && !EMAIL_RE.test(recoveryEmail)) return { error: INVALID_RECOVERY_EMAIL.message };
  if (takenEmails.has(email.toLowerCase())) return { error: 'Tài khoản đã tồn tại' };
  return { value: { name, email, className, recoveryEmail, password } };
}

async function buildStudent({ name, email, className, recoveryEmail, password }) {
  return {
    id: `u-${uuidv4()}`,
    name,
    email,
    passwordHash: await bcrypt.hash(password, SALT_ROUNDS),
    // Bản mã hoá hai chiều để giáo viên xem lại và xuất file Excel (xem utils/passwordVault.js)
    passwordEnc: encryptPassword(password),
    // Mật khẩu do giáo viên đặt: học sinh phải đổi ở lần đăng nhập đầu (utils/passwordPolicy.js)
    passwordChangedByStudent: false,
    role: 'student',
    className: className || null,
    // Email nhận link khôi phục mật khẩu khi học sinh quên (không bắt buộc)
    recoveryEmail: recoveryEmail || null,
    createdAt: new Date().toISOString(),
  };
}

function takenEmailSet() {
  return new Set(dataAccess.findAll('users').map((u) => String(u.email || '').toLowerCase()));
}

// Tạo tài khoản học sinh mới
async function createStudent(req, res) {
  const body = req.body || {};
  if (!body.password) {
    return res.status(400).json({ message: 'Thiếu mật khẩu' });
  }
  const checked = validateNewStudent(body, takenEmailSet());
  if (checked.error) {
    const conflict = checked.error === 'Tài khoản đã tồn tại';
    return res.status(conflict ? 409 : 400).json({ message: conflict ? 'Email đã được sử dụng' : checked.error });
  }

  const student = await buildStudent(checked.value);
  dataAccess.insert('users', student);
  return res.status(201).json(publicStudent(student));
}

// Tạo nhiều tài khoản cùng lúc (giáo viên nhập file Excel). Dòng hợp lệ được
// tạo, dòng lỗi được bỏ qua và báo lại lý do; dòng thiếu mật khẩu thì máy chủ
// tự tạo mật khẩu ngẫu nhiên.
const MAX_BULK_STUDENTS = 300;
async function bulkCreateStudents(req, res) {
  const rows = Array.isArray(req.body?.students) ? req.body.students : null;
  if (!rows || rows.length === 0) {
    return res.status(400).json({ message: 'Danh sách học sinh trống' });
  }
  if (rows.length > MAX_BULK_STUDENTS) {
    return res.status(400).json({ message: `Mỗi lần nhập tối đa ${MAX_BULK_STUDENTS} học sinh` });
  }

  const taken = takenEmailSet();
  const created = [];
  const errors = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i] || {};
    const rowNumber = Number(row.row) || i + 1; // số dòng trong file Excel để giáo viên dò lại
    const checked = validateNewStudent(row, taken);
    if (checked.error) {
      errors.push({ row: rowNumber, name: String(row.name || ''), email: String(row.email || ''), message: checked.error });
      continue;
    }
    const value = { ...checked.value, password: checked.value.password || generatePassword() };
    // eslint-disable-next-line no-await-in-loop
    const student = await buildStudent(value);
    dataAccess.insert('users', student);
    taken.add(value.email.toLowerCase());
    created.push({ row: rowNumber, ...publicStudent(student) });
  }

  return res.status(created.length ? 201 : 200).json({
    created,
    errors,
    message: created.length
      ? `Đã tạo ${created.length} tài khoản${errors.length ? `, bỏ qua ${errors.length} dòng lỗi` : ''}`
      : 'Không tạo được tài khoản nào',
  });
}

// Đặt lại mật khẩu cho học sinh (VD học sinh quên). Không gửi mật khẩu thì
// máy chủ tự tạo ngẫu nhiên. Học sinh sẽ phải đổi lại ở lần đăng nhập tới.
async function resetStudentPassword(req, res) {
  const student = dataAccess.findById('users', req.params.studentId);
  if (!student || student.role !== 'student') {
    return res.status(404).json({ message: 'Không tìm thấy học sinh' });
  }
  const password = String(req.body?.password || '').trim() || generatePassword();
  if (password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ message: `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự` });
  }
  const updated = dataAccess.updateById('users', student.id, {
    passwordHash: await bcrypt.hash(password, SALT_ROUNDS),
    passwordEnc: encryptPassword(password),
    passwordChangedByStudent: false,
  });
  // Mở khoá luôn nếu học sinh đang bị khoá do nhập sai nhiều lần.
  loginGuard.clearFailures(updated.email);
  return res.json({ ...publicStudent(updated), password });
}

// Sửa thông tin học sinh (họ tên, lớp; đổi email nếu email mới chưa dùng;
// đặt lại mật khẩu nếu giáo viên nhập mật khẩu mới)
async function updateStudent(req, res) {
  const student = dataAccess.findById('users', req.params.studentId);
  if (!student || student.role !== 'student') {
    return res.status(404).json({ message: 'Không tìm thấy học sinh' });
  }

  const { name, className, email, password, recoveryEmail } = req.body;
  const changes = {};

  if (name) changes.name = name;
  if (className !== undefined) changes.className = className || null;
  if (recoveryEmail !== undefined) {
    const value = String(recoveryEmail || '').trim();
    if (value && !EMAIL_RE.test(value)) return res.status(400).json(INVALID_RECOVERY_EMAIL);
    changes.recoveryEmail = value || null;
  }
  if (email && email !== student.email) {
    const emailTaken = dataAccess.findOne('users', { email });
    if (emailTaken) {
      return res.status(409).json({ message: 'Email đã được sử dụng bởi tài khoản khác' });
    }
    changes.email = email;
  }
  if (password) {
    if (password.length < 6) {
      return res.status(400).json({ message: 'Mật khẩu phải có ít nhất 6 ký tự' });
    }
    changes.passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    changes.passwordEnc = encryptPassword(password);
    changes.passwordChangedByStudent = false;
  }

  const updated = dataAccess.updateById('users', student.id, changes);
  // Giáo viên đặt lại mật khẩu: mở khoá luôn nếu học sinh đang bị khoá do nhập sai nhiều lần.
  if (password) loginGuard.clearFailures(updated.email);
  return res.json(publicStudent(updated));
}

// Xoá tài khoản học sinh, đồng thời dọn sạch dữ liệu liên quan (bài nộp,
// thống kê, đề xuất AI, và gỡ khỏi danh sách được giao đề) để tránh dữ liệu
// mồ côi tham chiếu tới 1 học sinh không còn tồn tại.
function deleteStudent(req, res) {
  const student = dataAccess.findById('users', req.params.studentId);
  if (!student || student.role !== 'student') {
    return res.status(404).json({ message: 'Không tìm thấy học sinh' });
  }

  const submissions = dataAccess.findMany('submissions', { studentId: student.id });
  submissions.forEach((submission) => {
    dataAccess
      .findMany('submission_answers', { submissionId: submission.id })
      .forEach((answer) => dataAccess.removeById('submission_answers', answer.id));
    dataAccess.removeById('submissions', submission.id);
  });

  dataAccess
    .findMany('student_topic_stats', { studentId: student.id })
    .forEach((stat) => dataAccess.removeById('student_topic_stats', stat.id));

  dataAccess
    .findMany('generated_exercises', { studentId: student.id })
    .forEach((record) => dataAccess.removeById('generated_exercises', record.id));

  gameHistory.removeStudentData(student.id);

  dataAccess.findAll('exams').forEach((exam) => {
    if (exam.assignedTo.includes(student.id)) {
      dataAccess.updateById('exams', exam.id, {
        assignedTo: exam.assignedTo.filter((id) => id !== student.id),
      });
    }
  });

  dataAccess.removeById('users', student.id);

  return res.status(204).send();
}

module.exports = {
  createStudent, bulkCreateStudents, resetStudentPassword, updateStudent, deleteStudent,
};
