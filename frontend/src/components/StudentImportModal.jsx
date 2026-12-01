import { useEffect, useId, useRef, useState } from 'react';
import api from '../services/api';
import UiIcon from './UiIcon';
import { MAX_IMPORT_ROWS, checkImportRows, downloadImportTemplate, parseStudentFile } from '../utils/studentImport';
import { exportAccountsToXlsx } from '../utils/studentAccountsExport';

// Nhập file Excel để tạo tài khoản học sinh hàng loạt:
// 1) chọn file (có file mẫu)  2) xem trước, dòng lỗi được đánh dấu
// 3) tạo tài khoản  4) xem kết quả và tải file tài khoản vừa tạo để phát cho lớp.
// Học sinh dùng mật khẩu này đăng nhập lần đầu rồi bắt buộc đổi mật khẩu mới.
export default function StudentImportModal({ existingAccounts, onClose, onImported }) {
  const titleId = useId();
  const fileRef = useRef(null);
  const [step, setStep] = useState('pick'); // pick | preview | done
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState([]);
  const [readError, setReadError] = useState('');
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null); // { created, errors, message }
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !importing) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, importing]);

  async function readFile(file) {
    if (!file) return;
    setReadError('');
    if (!/\.xlsx$/i.test(file.name)) {
      setReadError('Chỉ nhận file Excel .xlsx. File .xls hoặc .csv: mở bằng Excel rồi "Lưu thành" .xlsx.');
      return;
    }
    setReading(true);
    try {
      const { rows: parsed } = await parseStudentFile(file);
      if (parsed.length === 0) {
        setReadError('Không thấy học sinh nào trong file. Kiểm tra lại file theo đúng mẫu.');
        return;
      }
      if (parsed.length > MAX_IMPORT_ROWS) {
        setReadError(`File có ${parsed.length} dòng. Mỗi lần nhập tối đa ${MAX_IMPORT_ROWS} học sinh, hãy chia nhỏ file.`);
        return;
      }
      setFileName(file.name);
      setRows(checkImportRows(parsed, existingAccounts));
      setStep('preview');
    } catch (err) {
      console.error(err);
      setReadError('Không đọc được file. Hãy chắc chắn đây là file Excel .xlsx và không đặt mật khẩu mở file.');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const validRows = rows.filter((r) => !r.error);
  const invalidCount = rows.length - validRows.length;
  const autoPasswordCount = validRows.filter((r) => !r.password).length;
  const autoAccountCount = validRows.filter((r) => r.autoAccount).length;

  async function handleImport() {
    setImporting(true);
    try {
      // Gửi kèm tài khoản đã xem trước; dòng tự tạo tài khoản thì máy chủ tạo lại
      // theo cùng quy tắc (nếu vừa có người lấy mất tên thì tự thêm số).
      const payload = validRows.map(({ row, name, className, account, autoAccount, password, recoveryEmail }) => ({
        row, name, className, email: account, autoAccount, password, recoveryEmail,
      }));
      const { data } = await api.post('/teacher/students/bulk', { students: payload });
      setResult(data);
      setStep('done');
      if (data.created?.length) onImported();
    } catch (err) {
      setReadError(err.response?.data?.message || 'Không tạo được tài khoản. Hãy thử lại.');
    } finally {
      setImporting(false);
    }
  }

  async function downloadCreated() {
    const list = result.created.map((s) => ({ name: s.name, className: s.className || '', email: s.email, password: s.password || '' }));
    const classes = Array.from(new Set(list.map((s) => s.className)));
    await exportAccountsToXlsx(list, classes.length === 1 ? classes[0] : '');
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !importing) onClose(); }}>
      <div className="sim-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="sim-head">
          <span className="sim-head-icon" aria-hidden="true"><UiIcon name="upload" size={20} /></span>
          <div className="sim-head-text">
            <h2 id={titleId}>Nhập học sinh từ file Excel</h2>
            <p>Tạo nhiều tài khoản cùng lúc. Học sinh đăng nhập lần đầu sẽ phải đổi mật khẩu.</p>
          </div>
          <button type="button" className="ce-close" aria-label="Đóng" onClick={onClose} disabled={importing}>
            <UiIcon name="close" size={18} />
          </button>
        </div>

        <ol className="sim-steps" aria-label="Các bước">
          {['Chọn file', 'Kiểm tra', 'Hoàn tất'].map((label, i) => {
            const idx = ['pick', 'preview', 'done'].indexOf(step);
            return (
              <li key={label} className={i < idx ? 'is-done' : i === idx ? 'is-current' : ''} aria-current={i === idx ? 'step' : undefined}>
                <span className="sim-step-num">{i < idx ? '✓' : i + 1}</span>{label}
              </li>
            );
          })}
        </ol>

        {step === 'pick' && (
          <div className="sim-body">
            <div className="sim-template">
              <div>
                <b>Bước 1: Tải file mẫu và điền danh sách</b>
                <p>Chỉ cần điền <b>Họ và tên</b> và <b>Lớp</b>. Tài khoản tự tạo từ họ tên, viết liền không dấu (Nguyễn Văn An → <b translate="no">nguyenvanan</b>); mật khẩu để trống thì hệ thống tự tạo. Các cột Tài khoản, Mật khẩu, Email khôi phục không bắt buộc.</p>
              </div>
              <button type="button" className="btn sm secondary" onClick={() => downloadImportTemplate()}>
                <UiIcon name="download" size={15} /> Tải file mẫu
              </button>
            </div>

            <label
              className={`sim-drop${dragOver ? ' is-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); readFile(e.dataTransfer.files?.[0]); }}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => readFile(e.target.files?.[0])}
                className="visually-hidden"
              />
              {reading ? <span className="spinner" /> : <UiIcon name="upload" size={26} />}
              <b>{reading ? 'Đang đọc file…' : 'Bước 2: Kéo thả file Excel vào đây'}</b>
              <span>hoặc <u>bấm để chọn file</u> (.xlsx)</span>
            </label>

            {readError && <p className="error-text" role="alert">{readError}</p>}
          </div>
        )}

        {step === 'preview' && (
          <div className="sim-body">
            <div className="sim-summary" role="status">
              <span className="sim-file"><UiIcon name="file" size={15} /> {fileName}</span>
              <span className="sim-chip is-ok">{validRows.length} dòng hợp lệ</span>
              {invalidCount > 0 && <span className="sim-chip is-bad">{invalidCount} dòng lỗi (sẽ bỏ qua)</span>}
              {autoAccountCount > 0 && <span className="sim-chip">{autoAccountCount} tài khoản tự tạo từ họ tên</span>}
              {autoPasswordCount > 0 && <span className="sim-chip">{autoPasswordCount} mật khẩu tự tạo</span>}
            </div>

            <div className="sim-table-wrap">
              <table className="sim-table">
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Họ và tên</th>
                    <th>Lớp</th>
                    <th>Tài khoản</th>
                    <th>Mật khẩu</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.row} className={r.error ? 'is-bad' : ''}>
                      <td className="sim-rownum">{r.row}</td>
                      <td>{r.name || <i className="sim-empty">trống</i>}</td>
                      <td>{r.className}</td>
                      <td translate="no">
                        {r.account ? <span className="sim-account">{r.account}</span> : <i className="sim-empty">trống</i>}
                        {r.autoAccount && r.account && <span className="sim-auto" translate="yes">tự tạo</span>}
                      </td>
                      <td translate="no">{r.password || <i className="sim-empty">tự tạo</i>}</td>
                      <td>
                        {r.error ? (
                          <span className="sim-status is-bad"><UiIcon name="alert" size={13} /> {r.error}</span>
                        ) : (
                          <span className="sim-status is-ok"><UiIcon name="check" size={13} /> Hợp lệ</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {readError && <p className="error-text" role="alert">{readError}</p>}

            <div className="modal-actions">
              <button type="button" className="btn secondary" onClick={() => { setStep('pick'); setRows([]); setReadError(''); }} disabled={importing}>
                Chọn file khác
              </button>
              <button type="button" className="btn" onClick={handleImport} disabled={importing || validRows.length === 0}>
                {importing ? <><span className="spinner" /> Đang tạo {validRows.length} tài khoản…</> : `Tạo ${validRows.length} tài khoản`}
              </button>
            </div>
          </div>
        )}

        {step === 'done' && result && (
          <div className="sim-body">
            <div className={`sim-result${result.created.length ? '' : ' is-bad'}`} role="status">
              <span className="sim-result-icon" aria-hidden="true">
                <UiIcon name={result.created.length ? 'check' : 'alert'} size={26} />
              </span>
              <div>
                <b>{result.message}</b>
                <p>
                  {result.created.length
                    ? 'Hãy tải file tài khoản để phát cho học sinh. Mật khẩu chỉ dùng cho lần đăng nhập đầu, sau đó các em phải tự đổi.'
                    : 'Kiểm tra lại các dòng lỗi bên dưới rồi nhập lại.'}
                </p>
              </div>
            </div>

            {result.errors.length > 0 && (
              <div className="sim-errors">
                <b>Các dòng không tạo được:</b>
                <ul>
                  {result.errors.map((e) => (
                    <li key={`${e.row}-${e.email}`}>Dòng {e.row}{e.name ? ` (${e.name})` : ''}: {e.message}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn secondary" onClick={onClose}>Đóng</button>
              {result.created.length > 0 && (
                <button type="button" className="btn" onClick={downloadCreated}>
                  <UiIcon name="download" size={16} /> Tải file tài khoản ({result.created.length})
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
