import { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import UiIcon from '../components/UiIcon';
import { confirmDialog, toast } from '../components/Notify';
import { generatePassword } from '../utils/studentAccountsExport';
import { accountFromName, accountKey, uniqueAccount } from '../utils/studentImport';
import { matchesSearch } from '../utils/searchText';
import { BulkBar, SelectAllCheckbox, useSelection } from '../components/BulkSelect';

// Mục "Tài khoản giáo viên" - chỉ tài khoản quản trị (giáo viên chính, VD
// nguyenkimchi) thấy: thêm, sửa, đặt lại mật khẩu, xoá tài khoản giáo viên khác.
// Mỗi tài khoản giáo viên là 1 lớp học riêng (backend/src/utils/teacherScope.js):
// giáo viên mới bắt đầu với danh sách học sinh, đề thi, thông báo... trống.
// Máy chủ: backend/src/controllers/teacherAccountController.js.
// Mật khẩu giáo viên chỉ hiện 1 lần ngay sau khi tạo / đặt lại (máy chủ không
// lưu bản xem lại được); giáo viên phải đổi sang mật khẩu riêng khi đăng nhập.

const EMPTY_FORM = { name: '', email: '', recoveryEmail: '', password: '' };
const LOGIN_URL = `${window.location.origin}/login`;

function formatDate(iso, withTime = false) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('vi-VN', withTime
    ? { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }
    : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Bản gọn cho bảng: "30 học sinh · 3 đề thi · 1 nhóm · 2 thông báo".
function ownedShort(counts) {
  if (!counts) return '';
  return [
    counts.students ? `${counts.students} học sinh` : null,
    counts.exams ? `${counts.exams} đề thi` : null,
    counts.groups ? `${counts.groups} nhóm` : null,
    counts.announcements ? `${counts.announcements} thông báo` : null,
  ].filter(Boolean).join(' · ');
}

// "30 học sinh, 3 đề thi, 1 nhóm học sinh, 2 thông báo" (bỏ mục bằng 0).
function ownedText(counts) {
  if (!counts) return '';
  return [
    counts.students ? `${counts.students} học sinh` : null,
    counts.exams ? `${counts.exams} đề thi` : null,
    counts.groups ? `${counts.groups} nhóm học sinh` : null,
    counts.banks ? `${counts.banks} ngân hàng đề` : null,
    counts.announcements ? `${counts.announcements} thông báo` : null,
  ].filter(Boolean).join(', ');
}

function Modal({ titleId, icon, title, subtitle, busy, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="sim-panel is-small" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="sim-head">
          <span className={`sim-head-icon${icon === 'key' ? ' is-key' : ''}`} aria-hidden="true"><UiIcon name={icon} size={19} /></span>
          <div className="sim-head-text">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="ce-close" aria-label="Đóng" onClick={onClose} disabled={busy}>
            <UiIcon name="close" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Tài khoản + mật khẩu vừa đặt, kèm nút sao chép để gửi cho giáo viên.
function Credentials({ teacher, password, note, onClose }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(`Trang đăng nhập: ${LOGIN_URL}\nTài khoản: ${teacher.email}\nMật khẩu: ${password}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Trình duyệt chặn sao chép: vẫn đọc được trên màn hình.
    }
  }
  return (
    <div className="sim-body">
      <div className="rp-card" role="status">
        <div className="rp-row"><span>Họ và tên</span><b>{teacher.name}</b></div>
        <div className="rp-row"><span>Tài khoản</span><b className="credential" translate="no">{teacher.email}</b></div>
        <div className="rp-row"><span>Mật khẩu</span><b className="credential rp-password" translate="no">{password}</b></div>
      </div>
      <p className="field-hint">{note}</p>
      <div className="modal-actions">
        <button type="button" className="btn secondary" onClick={copy}>
          <UiIcon name={copied ? 'check' : 'file'} size={15} /> {copied ? 'Đã sao chép' : 'Sao chép'}
        </button>
        <button type="button" className="btn" onClick={onClose} autoFocus>Xong</button>
      </div>
    </div>
  );
}

// Thêm giáo viên (mode 'add') hoặc sửa thông tin (mode 'edit').
function TeacherFormModal({ mode, teacher, takenKeys, onClose, onSaved }) {
  const titleId = useId();
  const isAdd = mode === 'add';
  const [form, setForm] = useState(() => (isAdd
    ? { ...EMPTY_FORM, password: generatePassword() }
    : { name: teacher.name, email: teacher.email, recoveryEmail: teacher.recoveryEmail || '', password: '' }));
  // Tài khoản tự điền theo họ tên cho tới khi người dùng tự sửa.
  const [accountTouched, setAccountTouched] = useState(!isAdd);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null); // { teacher, password } sau khi tạo

  const suggest = (name) => {
    const base = accountFromName(name);
    return base ? uniqueAccount(base, takenKeys) : '';
  };
  const set = (changes) => { setForm((f) => ({ ...f, ...changes })); setError(''); };

  async function handleSubmit(e) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) { setError('Nhập họ và tên giáo viên'); return; }
    if (isAdd && form.password.trim().length < 6) { setError('Mật khẩu phải có ít nhất 6 ký tự'); return; }
    setSaving(true);
    setError('');
    try {
      if (isAdd) {
        const { data } = await api.post('/teacher/accounts', {
          name,
          // Chưa tự sửa tài khoản: để máy chủ tự tạo từ họ tên (tránh trùng cả với học sinh).
          email: accountTouched ? accountKey(form.email) : '',
          password: form.password.trim(),
          recoveryEmail: form.recoveryEmail.trim(),
        });
        setCreated({ teacher: data, password: data.password });
        onSaved(data, 'add');
      } else {
        const { data } = await api.put(`/teacher/accounts/${teacher.id}`, {
          name,
          email: accountKey(form.email),
          recoveryEmail: form.recoveryEmail.trim(),
        });
        onSaved(data, 'edit');
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.message || (isAdd ? 'Không tạo được tài khoản' : 'Không lưu được thay đổi'));
    } finally {
      setSaving(false);
    }
  }

  if (created) {
    return (
      <Modal titleId={titleId} icon="check" title="Đã tạo tài khoản giáo viên" subtitle={created.teacher.name} onClose={onClose}>
        <Credentials
          teacher={created.teacher}
          password={created.password}
          note="Gửi tài khoản và mật khẩu này cho giáo viên (mật khẩu chỉ hiện lần này). Lần đăng nhập đầu, giáo viên sẽ phải đổi sang mật khẩu riêng."
          onClose={onClose}
        />
      </Modal>
    );
  }

  return (
    <Modal
      titleId={titleId}
      icon={isAdd ? 'plus' : 'edit'}
      title={isAdd ? 'Thêm giáo viên' : 'Sửa tài khoản giáo viên'}
      subtitle={isAdd ? 'Tạo tài khoản đăng nhập cho giáo viên cùng dạy' : teacher.name}
      busy={saving}
      onClose={onClose}
    >
      <form className="sim-body" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="ta-name">Họ và tên <span className="ta-required">*</span></label>
          <input
            id="ta-name"
            type="text"
            placeholder="Trần Thị Bình…"
            value={form.name}
            onChange={(e) => {
              const name = e.target.value;
              set(accountTouched ? { name } : { name, email: suggest(name) });
            }}
            autoComplete="off"
            maxLength={100}
            autoFocus
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="ta-account">Tài khoản đăng nhập</label>
          <input
            id="ta-account"
            type="text"
            placeholder="tranthibinh"
            value={form.email}
            onChange={(e) => { set({ email: e.target.value }); setAccountTouched(e.target.value.trim() !== ''); }}
            onBlur={(e) => {
              const key = accountKey(e.target.value);
              if (!key && isAdd) setAccountTouched(false);
              set({ email: key || (isAdd ? suggest(form.name) : teacher.email) });
            }}
            autoComplete="off"
            spellCheck={false}
            translate="no"
            maxLength={60}
            aria-describedby="ta-account-hint"
          />
          <p className="field-hint" id="ta-account-hint">
            {isAdd
              ? 'Tự tạo từ họ tên: viết liền, không dấu. Có thể sửa.'
              : 'Đổi tài khoản thì giáo viên đăng nhập bằng tài khoản mới (mật khẩu giữ nguyên).'}
          </p>
        </div>

        <div className="form-group">
          <label htmlFor="ta-recovery">
            Email khôi phục mật khẩu <span className="label-optional">(không bắt buộc)</span>
          </label>
          <input
            id="ta-recovery"
            type="email"
            inputMode="email"
            placeholder="binh.tran@gmail.com"
            value={form.recoveryEmail}
            onChange={(e) => set({ recoveryEmail: e.target.value })}
            autoComplete="off"
            spellCheck={false}
          />
          <p className="field-hint">Giáo viên quên mật khẩu sẽ nhận đường dẫn đặt lại qua email này.</p>
        </div>

        {isAdd && (
          <div className="form-group">
            <div className="label-row">
              <label htmlFor="ta-password">Mật khẩu tạm <span className="ta-required">*</span></label>
              <button type="button" className="text-btn" onClick={() => set({ password: generatePassword() })}>
                Tạo mật khẩu khác
              </button>
            </div>
            <input
              id="ta-password"
              type="text"
              value={form.password}
              onChange={(e) => set({ password: e.target.value })}
              autoComplete="off"
              spellCheck={false}
              minLength={6}
              required
            />
            <p className="field-hint">Lần đăng nhập đầu, giáo viên phải đổi sang mật khẩu riêng.</p>
          </div>
        )}

        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Huỷ</button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? 'Đang lưu…' : isAdd ? 'Tạo tài khoản' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({ teacher, onClose, onDone }) {
  const titleId = useId();
  const [password, setPassword] = useState(() => generatePassword());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    const value = password.trim();
    if (value.length < 6) { setError('Mật khẩu phải có ít nhất 6 ký tự'); return; }
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post(`/teacher/accounts/${teacher.id}/reset-password`, { password: value });
      setDone(data.password);
      onDone(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Không đặt lại được mật khẩu');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal titleId={titleId} icon="key" title={done ? 'Đã đặt lại mật khẩu' : 'Đặt lại mật khẩu'} subtitle={teacher.name} busy={saving} onClose={onClose}>
      {done ? (
        <Credentials
          teacher={teacher}
          password={done}
          note="Gửi mật khẩu này cho giáo viên. Khi đăng nhập, giáo viên sẽ phải đặt mật khẩu mới của riêng mình. Nếu tài khoản đang bị khoá do nhập sai nhiều lần thì cũng đã được mở khoá."
          onClose={onClose}
        />
      ) : (
        <form className="sim-body" onSubmit={handleSubmit}>
          <div className="form-group">
            <div className="label-row">
              <label htmlFor="ta-reset-password">Mật khẩu mới</label>
              <button type="button" className="text-btn" onClick={() => { setPassword(generatePassword()); setError(''); }}>
                Tạo mật khẩu khác
              </button>
            </div>
            <input
              id="ta-reset-password"
              type="text"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(''); }}
              autoComplete="off"
              spellCheck={false}
              minLength={6}
              autoFocus
              required
            />
            <p className="field-hint">Mật khẩu cũ sẽ không dùng được nữa. Giáo viên đăng nhập bằng mật khẩu này rồi bắt buộc đổi sang mật khẩu riêng.</p>
          </div>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Huỷ</button>
            <button type="submit" className="btn" disabled={saving}>{saving ? 'Đang lưu…' : 'Đặt lại mật khẩu'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function TeacherAccountsPage() {
  const { user, updateUser } = useAuth();
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [formTarget, setFormTarget] = useState(null); // { mode: 'add' } | { mode: 'edit', teacher }
  const [resetTarget, setResetTarget] = useState(null);

  async function load() {
    try {
      const { data } = await api.get('/teacher/accounts');
      setTeachers(data);
      setLoadError('');
    } catch (err) {
      setLoadError(err.response?.data?.message || 'Không tải được danh sách giáo viên');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.isAdmin) load();
    else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.isAdmin]);

  const takenKeys = useMemo(() => new Set(teachers.map((t) => accountKey(t.email))), [teachers]);
  const rows = useMemo(
    () => teachers.filter((t) => matchesSearch(search, t.name, t.email, t.recoveryEmail || '')),
    [teachers, search],
  );

  // Chọn nhiều giáo viên để xoá (không chọn được tài khoản quản trị / chính mình).
  const deletable = rows.filter((t) => !t.isMe && !t.isAdmin);
  const selection = useSelection(deletable.map((t) => t.id));
  const selectedTeachers = deletable.filter((t) => selection.isSelected(t.id));
  const [bulkDeleting, setBulkDeleting] = useState(false);

  async function handleBulkDelete(targets, scope) {
    if (!targets.length) return;
    const total = targets.reduce((sum, t) => {
      Object.entries(t.counts || {}).forEach(([k, v]) => { sum[k] = (sum[k] || 0) + v; });
      return sum;
    }, {});
    const owned = ownedText(total);
    const ok = await confirmDialog({
      title: scope === 'all'
        ? `Xoá tất cả ${targets.length} tài khoản giáo viên khác?`
        : `Xoá ${targets.length} tài khoản giáo viên đã chọn?`,
      message: `Các giáo viên này sẽ không đăng nhập được nữa. ${owned
        ? `Lớp của họ (${owned}) sẽ chuyển sang tài khoản của bạn, học sinh không mất tài khoản và bài làm.`
        : 'Các giáo viên này chưa có học sinh, đề thi hay thông báo nào.'}`,
      confirmText: 'Xoá tài khoản',
      cancelText: 'Huỷ',
      tone: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const { data } = await api.post('/teacher/accounts/bulk-delete', { teacherIds: targets.map((t) => t.id) });
      const gone = new Set(data.deletedIds);
      setTeachers((list) => list.filter((t) => !gone.has(t.id)));
      selection.clear();
      const moved = ownedText(data.moved);
      toast.success(moved
        ? `Đã xoá ${data.deleted} tài khoản giáo viên và chuyển ${moved} sang tài khoản của bạn.`
        : `Đã xoá ${data.deleted} tài khoản giáo viên.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không xoá được tài khoản');
    } finally {
      setBulkDeleting(false);
    }
  }

  function handleSaved(saved, mode) {
    const { password, ...data } = saved; // mật khẩu chỉ hiện trong hộp vừa tạo
    setTeachers((list) => (mode === 'add' ? [...list, data] : list.map((t) => (t.id === data.id ? data : t))));
    if (mode === 'edit') {
      toast.success(`Đã lưu thông tin ${data.name}.`);
      // Sửa chính tài khoản của mình: cập nhật tên trên menu.
      if (data.isMe) updateUser({ name: data.name, email: data.email });
    }
  }

  async function handleDelete(teacher) {
    const owned = ownedText(teacher.counts);
    const ok = await confirmDialog({
      title: `Xoá tài khoản giáo viên "${teacher.name}"?`,
      message: `${teacher.name} sẽ không đăng nhập được nữa. ${owned
        ? `Lớp của giáo viên này (${owned}) sẽ chuyển sang tài khoản của bạn, học sinh không mất tài khoản và bài làm.`
        : 'Giáo viên này chưa có học sinh, đề thi hay thông báo nào.'}`,
      confirmText: 'Xoá tài khoản',
      cancelText: 'Huỷ',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const { data } = await api.delete(`/teacher/accounts/${teacher.id}`);
      setTeachers((list) => list.filter((t) => t.id !== teacher.id));
      const moved = ownedText(data.moved);
      toast.success(moved
        ? `Đã xoá tài khoản ${teacher.name} và chuyển ${moved} sang tài khoản của bạn.`
        : `Đã xoá tài khoản ${teacher.name}.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không xoá được tài khoản');
    }
  }

  if (!user?.isAdmin) {
    return (
      <div className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Tài khoản giáo viên</h1>
          </div>
        </div>
        <div className="notice is-warning">
          <UiIcon name="alert" size={18} />
          <div className="notice-body">Chỉ tài khoản quản trị (giáo viên chính) mới quản lý được tài khoản giáo viên.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="container ta-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Tài khoản giáo viên</h1>
          <p className="page-subtitle">Thêm, sửa, đặt lại mật khẩu và xoá tài khoản cho các giáo viên cùng dạy</p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn secondary is-danger-outline"
            onClick={() => handleBulkDelete(teachers.filter((t) => !t.isMe && !t.isAdmin), 'all')}
            disabled={bulkDeleting || !teachers.some((t) => !t.isMe && !t.isAdmin)}
            title="Xoá tất cả tài khoản giáo viên, trừ tài khoản quản trị"
          >
            <UiIcon name="trash" size={16} /> Xoá tất cả
          </button>
          <button type="button" className="btn" onClick={() => setFormTarget({ mode: 'add' })}>
            <UiIcon name="plus" size={16} /> Thêm giáo viên
          </button>
        </div>
      </div>

      <div className="notice is-info ta-intro">
        <UiIcon name="key" size={18} />
        <div className="notice-body">
          Chỉ tài khoản quản trị (bạn) thấy mục này. Giáo viên mới đăng nhập bằng tài khoản và mật khẩu bạn cấp,
          lần đầu phải đổi sang mật khẩu riêng. Mỗi tài khoản giáo viên là một lớp học riêng, bắt đầu hoàn toàn trống:
          học sinh, đề thi, nhóm, thông báo, ngân hàng đề, trò chơi và bảng xếp hạng không dùng chung với giáo viên khác.
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title-row">
            <h2>Danh sách giáo viên</h2>
            <span className="count-badge">{teachers.length}</span>
          </div>
          <div className="search-field">
            <UiIcon name="search" size={16} />
            <input
              type="search"
              placeholder="Tìm tên hoặc tài khoản"
              aria-label="Tìm giáo viên theo tên hoặc tài khoản"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              spellCheck={false}
              style={{ width: 220 }}
            />
          </div>
        </div>

        {loadError && <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{loadError}</div></div>}

        <BulkBar
          count={selectedTeachers.length}
          noun="giáo viên"
          actionLabel="Xoá tài khoản đã chọn"
          onAction={() => handleBulkDelete(selectedTeachers, 'selected')}
          onClear={selection.clear}
          busy={bulkDeleting}
        />

        {loading ? (
          <div className="empty-state"><div className="empty-state-title">Đang tải…</div></div>
        ) : (
          <div className="table-responsive">
            <table className="ta-table">
              <thead>
                <tr>
                  <th className="check-col">
                    <SelectAllCheckbox
                      total={deletable.length}
                      selected={selectedTeachers.length}
                      onChange={selection.setAll}
                      label="Chọn tất cả giáo viên (trừ tài khoản quản trị)"
                    />
                  </th>
                  <th>Giáo viên</th>
                  <th>Tài khoản</th>
                  <th>Trạng thái</th>
                  <th>Đã tạo</th>
                  <th>Đăng nhập gần nhất</th>
                  <th style={{ textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className={t.isMe ? 'is-me' : selection.isSelected(t.id) ? 'is-checked' : undefined}>
                    <td className="check-col">
                      {!t.isMe && !t.isAdmin && (
                        <input
                          type="checkbox"
                          className="bulk-check"
                          checked={selection.isSelected(t.id)}
                          onChange={() => selection.toggle(t.id)}
                          aria-label={`Chọn ${t.name}`}
                        />
                      )}
                    </td>
                    <td>
                      <div className="table-avatar-cell">
                        <span className={`user-avatar teacher${t.isAdmin ? ' is-admin' : ''}`} aria-hidden="true">
                          {String(t.name || '?').trim().charAt(0).toUpperCase()}
                        </span>
                        <div className="ta-name" title={t.createdAt ? `Tạo ngày ${formatDate(t.createdAt)}` : undefined}>
                          <b>{t.name}</b>
                          {(t.isAdmin || t.isMe) && (
                            <span className="ta-badges">
                              {t.isAdmin && <span className="role-badge is-admin">Quản trị</span>}
                              {t.isMe && <span className="role-badge">Bạn</span>}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="ta-account">
                        <span className="credential" translate="no">{t.email}</span>
                        {t.recoveryEmail && <small title="Email khôi phục mật khẩu">{t.recoveryEmail}</small>}
                      </div>
                    </td>
                    <td>
                      {t.mustChangePassword ? (
                        <span className="status-pill pending_review" title="Giáo viên chưa đăng nhập để đổi mật khẩu tạm">
                          <span className="status-dot" aria-hidden="true" /> Chờ đổi mật khẩu
                        </span>
                      ) : (
                        <span className="status-pill approved">
                          <span className="status-dot" aria-hidden="true" /> Đang hoạt động
                        </span>
                      )}
                    </td>
                    <td className="text-muted-cell" title={ownedText(t.counts) || undefined}>{ownedShort(t.counts) || '–'}</td>
                    <td className="text-muted-cell">{formatDate(t.lastActiveAt, true) || 'Chưa đăng nhập'}</td>
                    <td>
                      <div className="row-actions">
                        {t.isMe ? (
                          <Link to="/settings" className="icon-btn" aria-label="Đổi mật khẩu của bạn trong Cài đặt" title="Đổi mật khẩu của bạn trong Cài đặt">
                            <UiIcon name="key" size={15} />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setResetTarget(t)}
                            aria-label={`Đặt lại mật khẩu cho ${t.name}`}
                            title="Đặt lại mật khẩu"
                          >
                            <UiIcon name="key" size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setFormTarget({ mode: 'edit', teacher: t })}
                          aria-label={`Sửa tài khoản ${t.name}`}
                          title="Sửa thông tin"
                        >
                          <UiIcon name="edit" size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn is-danger"
                          onClick={() => handleDelete(t)}
                          disabled={t.isMe || t.isAdmin}
                          aria-label={`Xoá tài khoản ${t.name}`}
                          title={t.isMe || t.isAdmin ? 'Không thể xoá tài khoản quản trị' : 'Xoá tài khoản'}
                        >
                          <UiIcon name="trash" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-muted-cell" style={{ textAlign: 'center' }}>
                      {search ? `Không có giáo viên nào khớp “${search}”.` : 'Chưa có tài khoản giáo viên nào.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {!loading && teachers.length === 1 && (
          <div className="ta-empty-hint">
            <p>Chưa có giáo viên nào khác. Bấm <b>Thêm giáo viên</b> để tạo tài khoản cho đồng nghiệp.</p>
          </div>
        )}
      </div>

      {formTarget && (
        <TeacherFormModal
          mode={formTarget.mode}
          teacher={formTarget.teacher}
          takenKeys={takenKeys}
          onClose={() => setFormTarget(null)}
          onSaved={handleSaved}
        />
      )}
      {resetTarget && (
        <ResetPasswordModal
          teacher={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={({ password, ...data }) => setTeachers((list) => list.map((t) => (t.id === data.id ? data : t)))}
        />
      )}
    </div>
  );
}
