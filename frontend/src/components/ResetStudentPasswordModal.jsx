import { useEffect, useId, useState } from 'react';
import api from '../services/api';
import UiIcon from './UiIcon';
import { generatePassword } from '../utils/studentAccountsExport';

// Giáo viên đặt lại mật khẩu cho 1 học sinh (VD em quên mật khẩu). Mật khẩu
// mới là mật khẩu tạm: học sinh đăng nhập xong sẽ phải đổi lại mật khẩu riêng.
export default function ResetStudentPasswordModal({ student, onClose, onDone }) {
  const titleId = useId();
  const [password, setPassword] = useState(() => generatePassword());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null); // mật khẩu đã đặt
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  async function handleSubmit(e) {
    e.preventDefault();
    const value = password.trim();
    if (value.length < 6) { setError('Mật khẩu phải có ít nhất 6 ký tự'); return; }
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post(`/teacher/students/${student.id}/reset-password`, { password: value });
      setDone(data.password);
      onDone();
    } catch (err) {
      setError(err.response?.data?.message || 'Không đặt lại được mật khẩu');
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Tài khoản: ${student.email}\nMật khẩu: ${done}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Trình duyệt chặn sao chép: giáo viên vẫn đọc được mật khẩu trên màn hình.
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div className="sim-panel is-small" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="sim-head">
          <span className="sim-head-icon is-key" aria-hidden="true"><UiIcon name="key" size={19} /></span>
          <div className="sim-head-text">
            <h2 id={titleId}>{done ? 'Đã đặt lại mật khẩu' : 'Đặt lại mật khẩu'}</h2>
            <p>{student.name}{student.className ? ` · Lớp ${student.className}` : ''}</p>
          </div>
          <button type="button" className="ce-close" aria-label="Đóng" onClick={onClose} disabled={saving}>
            <UiIcon name="close" size={18} />
          </button>
        </div>

        {done ? (
          <div className="sim-body">
            <div className="rp-card" role="status">
              <div className="rp-row"><span>Tài khoản</span><b translate="no">{student.email}</b></div>
              <div className="rp-row"><span>Mật khẩu mới</span><b className="credential rp-password" translate="no">{done}</b></div>
            </div>
            <p className="field-hint">Đưa mật khẩu này cho học sinh. Khi đăng nhập, em sẽ phải đặt mật khẩu mới của riêng mình. Nếu tài khoản đang bị khoá do nhập sai nhiều lần thì cũng đã được mở khoá.</p>
            <div className="modal-actions">
              <button type="button" className="btn secondary" onClick={copy}>
                <UiIcon name={copied ? 'check' : 'file'} size={15} /> {copied ? 'Đã sao chép' : 'Sao chép'}
              </button>
              <button type="button" className="btn" onClick={onClose} autoFocus>Xong</button>
            </div>
          </div>
        ) : (
          <form className="sim-body" onSubmit={handleSubmit}>
            <div className="form-group">
              <div className="label-row">
                <label htmlFor="reset-student-password">Mật khẩu mới</label>
                <button type="button" className="text-btn" onClick={() => { setPassword(generatePassword()); setError(''); }}>
                  Tạo mật khẩu khác
                </button>
              </div>
              <input
                id="reset-student-password"
                type="text"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                autoComplete="off"
                spellCheck={false}
                minLength={6}
                autoFocus
                required
              />
              <p className="field-hint">Mật khẩu cũ sẽ không dùng được nữa. Học sinh đăng nhập bằng mật khẩu này rồi bắt buộc đổi sang mật khẩu riêng.</p>
            </div>
            {error && <p className="error-text" role="alert">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Huỷ</button>
              <button type="submit" className="btn" disabled={saving}>{saving ? 'Đang lưu…' : 'Đặt lại mật khẩu'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
