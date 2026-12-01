// Nhập danh sách học sinh từ file Excel (.xlsx) để tạo tài khoản hàng loạt.
//
// Nhận ra cột theo TIÊU ĐỀ (không phân biệt hoa thường, có dấu hay không):
//   Họ và tên | Lớp | Tài khoản (hoặc Email / Tên đăng nhập) | Mật khẩu | Email khôi phục
// nên dùng được cả file mẫu lẫn file "Tải Excel" xuất từ trang Quản lý học sinh.
// Không tìm thấy dòng tiêu đề thì đọc theo thứ tự cột của file mẫu.

export const MAX_IMPORT_ROWS = 300;
const TEMPLATE_COLUMNS = ['name', 'className', 'email', 'password', 'recoveryEmail'];

function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Tiêu đề cột -> trường dữ liệu (null nếu không phải cột cần đọc, VD "STT").
function fieldOfHeader(header) {
  const h = normalize(header);
  if (!h) return null;
  if (h.includes('khoi phuc')) return 'recoveryEmail';
  if (h.includes('mat khau') || h === 'password') return 'password';
  if (h.includes('ho va ten') || h.includes('ho ten') || h === 'ten hoc sinh' || h === 'name') return 'name';
  if (h === 'lop' || h.startsWith('lop ') || h === 'class') return 'className';
  if (h.includes('tai khoan') || h.includes('dang nhap') || h.includes('email') || h === 'username') return 'email';
  return null;
}

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  // Mật khẩu toàn số Excel lưu thành số (123456) - đổi lại thành chữ.
  return String(value).trim();
}

// Đọc sheet đầu tiên. Trả về { rows, usedHeader } với rows[i] =
// { row: số dòng trong Excel, name, className, email, password, recoveryEmail }.
export async function parseStudentFile(file) {
  const { readSheet } = await import('read-excel-file/browser');
  const data = await readSheet(file);

  // Tìm dòng tiêu đề trong 10 dòng đầu: dòng có cả cột họ tên và cột tài khoản.
  let headerIndex = -1;
  let columns = null;
  for (let i = 0; i < Math.min(data.length, 10); i += 1) {
    const fields = data[i].map(fieldOfHeader);
    if (fields.includes('name') && fields.includes('email')) {
      headerIndex = i;
      columns = fields;
      break;
    }
  }
  if (!columns) columns = TEMPLATE_COLUMNS;

  const rows = [];
  for (let i = headerIndex + 1; i < data.length; i += 1) {
    const record = { row: i + 1, name: '', className: '', email: '', password: '', recoveryEmail: '' };
    columns.forEach((field, col) => {
      if (field) record[field] = cellText(data[i][col]);
    });
    // Bỏ dòng trống hoàn toàn.
    if (!record.name && !record.email && !record.className && !record.password) continue;
    rows.push(record);
  }
  return { rows, usedHeader: headerIndex >= 0 };
}

// Kiểm tra trước ở trình duyệt để giáo viên sửa file trước khi tạo (máy chủ
// vẫn kiểm tra lại). `existing`: tập tài khoản đã có (chữ thường).
export function checkImportRows(rows, existing) {
  const seen = new Set();
  return rows.map((r) => {
    let error = '';
    const key = r.email.toLowerCase();
    if (!r.name) error = 'Thiếu họ và tên';
    else if (!r.email) error = 'Thiếu tài khoản';
    else if (/\s/.test(r.email)) error = 'Tài khoản có dấu cách';
    else if (r.password && r.password.length < 6) error = 'Mật khẩu dưới 6 ký tự';
    else if (r.recoveryEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.recoveryEmail)) error = 'Email khôi phục sai';
    else if (existing.has(key)) error = 'Tài khoản đã có trên hệ thống';
    else if (seen.has(key)) error = 'Trùng tài khoản trong file';
    if (r.email) seen.add(key);
    return { ...r, error };
  });
}

// File mẫu để giáo viên điền.
export async function downloadImportTemplate() {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const head = ['Họ và tên', 'Lớp', 'Tài khoản', 'Mật khẩu', 'Email khôi phục'].map((value) => ({ value, fontWeight: 'bold' }));
  const text = (value) => ({ value, format: '@' });
  const examples = [
    [text('Nguyễn Văn An'), text('8A1'), text('an.nguyen'), text('an123456'), text('')],
    [text('Trần Thị Bình'), text('8A1'), text('binh.tran'), text(''), text('binh@gmail.com')],
  ];
  await writeExcelFile([head, ...examples], {
    sheet: 'Danh sách học sinh',
    columns: [{ width: 28 }, { width: 10 }, { width: 22 }, { width: 16 }, { width: 28 }],
  }).toFile('mau-nhap-hoc-sinh.xlsx');
}
