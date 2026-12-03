// Giáo viên quản lý tài khoản học sinh: tạo, sửa, xoá. Học sinh KHÔNG được
// tự đăng ký (xem authController.register) - giáo viên là người duy nhất
// tạo tài khoản học sinh, để kiểm soát danh sách lớp và tránh tài khoản ảo.

const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const dataAccess = require('../models/dataAccess');
const { encryptPassword, decryptPassword } = require('../utils/passwordVault');
const loginGuard = require('../services/loginGuard');
const gameHistory = require('../services/gameHistoryService');
const goldMine = require('../services/goldMineService');
const { EMAIL_RE } = require('./passwordResetController');
const { MIN_PASSWORD_LENGTH, mustChangePassword, generatePassword } = require('../utils/passwordPolicy');
const {
  ACCOUNT_RE, accountKey, accountFromName, uniqueAccount, takenAccounts,
} = require('../utils/accountName');
const { findOwnStudent, ownStudents } = require('../utils/teacherScope');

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

const INVALID_ACCOUNT = 'Tài khoản chỉ gồm chữ không dấu và số (VD: nguyenvanan)';

// Kiểm tra 1 học sinh cần tạo. Trả về { error } hoặc { value } đã chuẩn hoá.
// Tài khoản (lưu ở trường `email`) để trống hoặc `autoAccount` thì tự tạo từ
// họ tên: viết liền, không dấu - trùng thì thêm số (utils/accountName.js).
// Giáo viên tự gõ thì bỏ dấu, bỏ khoảng trắng, chữ thường.
// `taken`: Set các tài khoản đã có (dạng chuẩn), kể cả các dòng trước trong cùng file.
function validateNewStudent(input, taken) {
  const name = String(input.name || '').trim().replace(/\s+/g, ' ');
  const typedAccount = accountKey(input.email);
  const className = String(input.className || '').trim();
  const recoveryEmail = String(input.recoveryEmail || '').trim();
  const password = String(input.password || '').trim();

  if (!name) return { error: 'Thiếu họ và tên' };

  let email;
  if (input.autoAccount || !typedAccount) {
    const base = accountFromName(name);
    if (!base) return { error: 'Họ tên phải có chữ cái để tạo tài khoản' };
    email = uniqueAccount(base, taken);
  } else {
    if (!ACCOUNT_RE.test(typedAccount)) return { error: INVALID_ACCOUNT };
    if (taken.has(typedAccount)) return { error: 'Tài khoản đã tồn tại' };
    email = typedAccount;
  }

  if (password && password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự` };
  }
  if (recoveryEmail && !EMAIL_RE.test(recoveryEmail)) return { error: INVALID_RECOVERY_EMAIL.message };
  return { value: { name, email, className, recoveryEmail, password } };
}

async function buildStudent({ name, email, className, recoveryEmail, password, teacherId }) {
  return {
    id: `u-${uuidv4()}`,
    // Học sinh thuộc giáo viên tạo tài khoản - mỗi giáo viên 1 danh sách riêng
    // (utils/teacherScope.js).
    teacherId,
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

// Tạo tài khoản học sinh mới
async function createStudent(req, res) {
  const body = req.body || {};
  if (!body.password) {
    return res.status(400).json({ message: 'Thiếu mật khẩu' });
  }
  const checked = validateNewStudent(body, takenAccounts());
  if (checked.error) {
    const conflict = checked.error === 'Tài khoản đã tồn tại';
    return res.status(conflict ? 409 : 400).json({ message: conflict ? 'Tài khoản này đã có người dùng, hãy chọn tài khoản khác' : checked.error });
  }

  const student = await buildStudent({ ...checked.value, teacherId: req.user.id });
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

  const taken = takenAccounts();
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
    const value = { ...checked.value, password: checked.value.password || generatePassword(), teacherId: req.user.id };
    // eslint-disable-next-line no-await-in-loop
    const student = await buildStudent(value);
    dataAccess.insert('users', student);
    taken.add(accountKey(value.email));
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
  const student = findOwnStudent(req.user.id, req.params.studentId);
  if (!student) {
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

// Sửa thông tin học sinh (họ tên, lớp; đổi tài khoản nếu tài khoản mới chưa
// ai dùng; đặt lại mật khẩu nếu giáo viên nhập mật khẩu mới)
async function updateStudent(req, res) {
  const student = findOwnStudent(req.user.id, req.params.studentId);
  if (!student) {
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
  // Đổi tài khoản (VD tài khoản cũ dạng email -> họ tên không dấu).
  if (email !== undefined && String(email).trim() !== student.email) {
    const account = accountKey(email);
    if (!account) return res.status(400).json({ message: 'Tài khoản không được để trống' });
    if (!ACCOUNT_RE.test(account)) return res.status(400).json({ message: INVALID_ACCOUNT });
    if (account !== student.email) {
      if (takenAccounts(student.id).has(account)) {
        return res.status(409).json({ message: 'Tài khoản này đã có người dùng, hãy chọn tài khoản khác' });
      }
      changes.email = account;
    }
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

// Xoá tài khoản học sinh (1 hoặc nhiều em), đồng thời dọn sạch dữ liệu liên
// quan (bài nộp, phiên làm bài, thống kê, đề xuất AI, lịch sử chơi, và gỡ khỏi
// danh sách được giao đề / nhóm) để tránh dữ liệu mồ côi tham chiếu tới học
// sinh không còn tồn tại. Mỗi bảng chỉ ghi file 1 lần dù xoá nhiều em.
function removeStudents(students) {
  const ids = new Set(students.map((s) => s.id));
  if (!ids.size) return 0;
  const submissionIds = new Set(dataAccess.findMany('submissions', (s) => ids.has(s.studentId)).map((s) => s.id));
  dataAccess.removeMany('submission_answers', (a) => submissionIds.has(a.submissionId));
  dataAccess.removeMany('submissions', (s) => ids.has(s.studentId));
  dataAccess.removeMany('exam_sessions', (s) => ids.has(s.studentId));
  dataAccess.removeMany('student_topic_stats', (s) => ids.has(s.studentId));
  dataAccess.removeMany('generated_exercises', (r) => ids.has(r.studentId));
  gameHistory.removeForStudents(ids);
  goldMine.removeForStudents(ids);

  dataAccess.findAll('exams').forEach((exam) => {
    if ((exam.assignedTo || []).some((id) => ids.has(id))) {
      dataAccess.updateById('exams', exam.id, { assignedTo: exam.assignedTo.filter((id) => !ids.has(id)) });
    }
  });
  dataAccess.findAll('student_groups').forEach((group) => {
    if ((group.studentIds || []).some((id) => ids.has(id))) {
      dataAccess.updateById('student_groups', group.id, { studentIds: group.studentIds.filter((id) => !ids.has(id)) });
    }
  });

  dataAccess.removeMany('users', (u) => ids.has(u.id));
  students.forEach((s) => loginGuard.clearFailures(s.email));
  return ids.size;
}

function deleteStudent(req, res) {
  const student = findOwnStudent(req.user.id, req.params.studentId);
  if (!student) {
    return res.status(404).json({ message: 'Không tìm thấy học sinh' });
  }
  removeStudents([student]);
  return res.status(204).send();
}

// Xoá nhiều tài khoản học sinh cùng lúc (chọn trong danh sách hoặc "Xoá tất cả").
// body: { studentIds: [...] } - chỉ xoá học sinh của chính giáo viên này.
function bulkDeleteStudents(req, res) {
  const wanted = new Set(Array.isArray(req.body?.studentIds) ? req.body.studentIds : []);
  const students = ownStudents(req.user.id).filter((s) => wanted.has(s.id));
  if (!students.length) return res.status(400).json({ message: 'Chọn ít nhất 1 học sinh để xoá' });
  const deleted = removeStudents(students);
  return res.json({ deleted });
}

module.exports = {
  createStudent, bulkCreateStudents, resetStudentPassword, updateStudent, deleteStudent, bulkDeleteStudents,
};
