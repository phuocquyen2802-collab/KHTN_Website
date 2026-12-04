import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import CountUp from '../components/CountUp';
import UiIcon from '../components/UiIcon';
import { confirmDialog, toast } from '../components/Notify';
import { exportAccountsToXlsx, generatePassword } from '../utils/studentAccountsExport';
import { BuddyAvatar } from '../components/Buddy';
import StudentImportModal from '../components/StudentImportModal';
import ResetStudentPasswordModal from '../components/ResetStudentPasswordModal';
import { useAuth } from '../context/AuthContext';
import { accountFromName, accountKey, uniqueAccount } from '../utils/studentImport';
import { matchesSearch } from '../utils/searchText';
import { BulkBar, SelectAllCheckbox, useSelection } from '../components/BulkSelect';

const EMPTY_STUDENT_FORM = { name: '', email: '', password: '', className: '', recoveryEmail: '' };

export default function TeacherDashboard() {
  const [students, setStudents] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [studentSearch, setStudentSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');

  // Modal tạo/sửa nhóm học sinh
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null); // null = tạo mới, object = đang sửa
  const [groupForm, setGroupForm] = useState({ name: '', studentIds: [] });
  const [groupSearch, setGroupSearch] = useState('');
  const [groupError, setGroupError] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  // Modal thêm học sinh
  const [showAddModal, setShowAddModal] = useState(false);
  const [newStudent, setNewStudent] = useState(EMPTY_STUDENT_FORM);
  const [addError, setAddError] = useState('');
  const [adding, setAdding] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', className: '', password: '' });
  const [savingEdit, setSavingEdit] = useState(false);

  // Xuất file Excel (Họ tên, Lớp, Tài khoản, Mật khẩu) theo danh sách đang lọc
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState(null); // { type, text }
  const [addSuccess, setAddSuccess] = useState('');

  // Nhập file Excel tạo tài khoản hàng loạt / đặt lại mật khẩu 1 học sinh
  const [showImport, setShowImport] = useState(false);
  // Tài khoản trong form "Thêm học sinh" tự điền theo họ tên cho tới khi giáo viên tự sửa
  const [accountTouched, setAccountTouched] = useState(false);
  const { user } = useAuth();
  const [resetTarget, setResetTarget] = useState(null);

  // Các tài khoản đã dùng (dạng chuẩn) để gợi ý tài khoản không trùng: nguyenvanan, nguyenvanan2...
  function takenAccountKeys() {
    const keys = new Set(students.map((st) => accountKey(st.email)));
    if (user?.email) keys.add(accountKey(user.email));
    return keys;
  }

  function suggestAccount(name) {
    const base = accountFromName(name);
    return base ? uniqueAccount(base, takenAccountKeys()) : '';
  }

  function openAddModal() {
    setAddError('');
    setAddSuccess('');
    setAccountTouched(false);
    setShowAddModal(true);
  }

  async function loadData() {
    setLoading(true);
    try {
      const [studentsRes, groupsRes] = await Promise.all([
        api.get('/teacher/students'),
        api.get('/teacher/groups'),
      ]);
      setStudents(studentsRes.data);
      setGroups(groupsRes.data);
    } catch (err) {
      console.error('Lỗi khi tải dữ liệu:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleAddStudent(e) {
    e.preventDefault();
    // Nút "Lưu và thêm tiếp" giữ modal mở và giữ nguyên lớp
    const keepOpen = e.nativeEvent?.submitter?.dataset?.action === 'continue';
    setAddError('');
    setAddSuccess('');
    setAdding(true);
    try {
      const payload = {
        ...newStudent,
        name: newStudent.name.trim(),
        // Để trống thì máy chủ tự tạo từ họ tên
        email: accountKey(newStudent.email),
        className: newStudent.className.trim(),
        recoveryEmail: newStudent.recoveryEmail.trim(),
      };
      const { data } = await api.post('/teacher/students', payload);
      if (keepOpen) {
        setNewStudent({ ...EMPTY_STUDENT_FORM, className: payload.className });
        setAccountTouched(false);
        setAddSuccess(`Đã tạo tài khoản ${data.email} cho ${data.name}. Nhập học sinh tiếp theo.`);
        setTimeout(() => document.getElementById('add-student-name')?.focus(), 0);
      } else {
        setNewStudent(EMPTY_STUDENT_FORM);
        setShowAddModal(false);
      }
      loadData();
    } catch (err) {
      setAddError(err.response?.data?.message || 'Tạo tài khoản thất bại');
    } finally {
      setAdding(false);
    }
  }

  function startEdit(student) {
    setEditingId(student.id);
    setEditForm({ name: student.name, email: student.email, className: student.className || '', password: '', recoveryEmail: student.recoveryEmail || '' });
  }

  function editingStudentEmail() {
    return students.find((st) => st.id === editingId)?.email;
  }

  async function handleSaveEdit(studentId) {
    try {
      const payload = { name: editForm.name, className: editForm.className, recoveryEmail: (editForm.recoveryEmail || '').trim() };
      const account = accountKey(editForm.email);
      if (account && account !== editingStudentEmail()) payload.email = account;
      if (editForm.password && editForm.password.trim()) payload.password = editForm.password.trim();
      await api.put(`/teacher/students/${studentId}`, payload);
      setEditingId(null);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi cập nhật');
    }
  }

  async function handleDeleteStudent(student) {
    const ok = await confirmDialog({
      title: 'Xoá tài khoản học sinh?',
      message: `Tài khoản "${student.name}" cùng toàn bộ bài làm, kết quả và lịch sử chơi sẽ bị xoá. Không thể hoàn tác.`,
      confirmText: 'Xoá tài khoản',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/teacher/students/${student.id}`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi xoá tài khoản');
    }
  }

  function openCreateGroupModal() {
    setEditingGroup(null);
    setGroupForm({ name: '', studentIds: [] });
    setGroupSearch('');
    setGroupError('');
    setShowGroupModal(true);
  }

  function openEditGroupModal(group) {
    setEditingGroup(group);
    setGroupForm({ name: group.name, studentIds: group.studentIds });
    setGroupSearch('');
    setGroupError('');
    setShowGroupModal(true);
  }

  function toggleGroupStudent(studentId) {
    setGroupForm((prev) => {
      const has = prev.studentIds.includes(studentId);
      return {
        ...prev,
        studentIds: has ? prev.studentIds.filter((id) => id !== studentId) : [...prev.studentIds, studentId],
      };
    });
  }

  async function handleSaveGroup(e) {
    e.preventDefault();
    setGroupError('');
    if (!groupForm.name.trim()) {
      setGroupError('Vui lòng đặt tên nhóm');
      return;
    }
    if (groupForm.studentIds.length === 0) {
      setGroupError('Vui lòng chọn ít nhất 1 học sinh cho nhóm');
      return;
    }
    setSavingGroup(true);
    try {
      if (editingGroup) {
        await api.put(`/teacher/groups/${editingGroup.id}`, groupForm);
      } else {
        await api.post('/teacher/groups', groupForm);
      }
      setShowGroupModal(false);
      loadData();
    } catch (err) {
      setGroupError(err.response?.data?.message || 'Lỗi khi lưu nhóm');
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleDeleteGroup(group) {
    const ok = await confirmDialog({
      title: 'Xoá nhóm?',
      message: `Nhóm "${group.name}" sẽ bị xoá. Các đề đã giao trước đó không bị ảnh hưởng.`,
      confirmText: 'Xoá nhóm',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/teacher/groups/${group.id}`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi xoá nhóm');
    }
  }

  // Danh sách các lớp
  const distinctClasses = Array.from(new Set(students.map((s) => s.className).filter(Boolean)));

  // Lọc học sinh
  const filteredStudents = students.filter((s) => {
    // Tìm không phân biệt dấu: "khanh an" ra "Khánh An" (utils/searchText.js)
    if (!matchesSearch(studentSearch, s.name, s.email, s.className ? `lop ${s.className}` : '')) return false;
    if (classFilter === 'all') return true;
    return s.className === classFilter;
  });

  // Chọn nhiều học sinh để xoá một lần (chỉ tính các em đang hiển thị).
  const selection = useSelection(filteredStudents.map((s) => s.id));
  const [bulkDeleting, setBulkDeleting] = useState(false);

  async function handleBulkDelete(targets, scope) {
    if (!targets.length) return;
    const filtered = classFilter !== 'all' || studentSearch.trim();
    let title;
    if (scope === 'all') {
      title = filtered
        ? `Xoá ${targets.length} tài khoản học sinh đang hiển thị${classFilter !== 'all' ? ` (lớp ${classFilter})` : ''}?`
        : `Xoá tất cả ${targets.length} tài khoản học sinh?`;
    } else {
      title = `Xoá ${targets.length} tài khoản học sinh đã chọn?`;
    }
    const ok = await confirmDialog({
      title,
      message: 'Toàn bộ bài làm, kết quả, lộ trình ôn tập và lịch sử chơi của các em cũng bị xoá. Không thể hoàn tác.',
      confirmText: 'Xoá tài khoản',
      cancelText: 'Huỷ',
      tone: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const { data } = await api.post('/teacher/students/bulk-delete', { studentIds: targets.map((s) => s.id) });
      toast.success(`Đã xoá ${data.deleted} tài khoản học sinh.`);
      selection.clear();
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Lỗi xoá tài khoản');
    } finally {
      setBulkDeleting(false);
    }
  }
  const selectedStudents = filteredStudents.filter((s) => selection.isSelected(s.id));

  // Xuất đúng danh sách đang hiển thị (theo lớp đang lọc và từ khoá tìm kiếm)
  async function handleExport() {
    setExportNotice(null);
    setExporting(true);
    try {
      const rows = filteredStudents.map((st) => ({
        name: st.name,
        className: st.className || '',
        email: st.email,
        password: st.password || '',
      }));
      const classes = Array.from(new Set(rows.map((r) => r.className)));
      const fileClass = classFilter !== 'all' ? classFilter : classes.length === 1 ? classes[0] : '';
      await exportAccountsToXlsx(rows, fileClass);
      const missing = rows.filter((r) => !r.password).length;
      if (missing > 0) {
        setExportNotice({
          type: 'warning',
          text: `Đã tải file. ${missing} học sinh chưa có mật khẩu lưu sẵn (đã tự đổi mật khẩu hoặc tạo trước khi có tính năng này) nên ô mật khẩu để trống. Em nào quên mật khẩu thì bấm nút chìa khoá (Đặt lại mật khẩu) ở dòng của em đó.`,
        });
      }
    } catch (err) {
      console.error(err);
      setExportNotice({ type: 'danger', text: 'Không tạo được file Excel. Hãy thử lại hoặc dùng trình duyệt khác.' });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Quản lý học sinh</h1>
          <p className="page-subtitle">Tài khoản học sinh, lớp học và nhóm để giao bài nhanh</p>
        </div>
        <div className="header-actions">
          <button className="btn secondary" onClick={() => setShowImport(true)} title="Tạo nhiều tài khoản học sinh từ file Excel">
            <UiIcon name="upload" size={17} />
            Nhập từ Excel
          </button>
          <button className="btn" onClick={openAddModal}>
            <UiIcon name="plus" size={17} />
            Thêm học sinh
          </button>
        </div>
      </div>

      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-info">
            <span className="metric-title">Tổng số học sinh</span>
            <span className="metric-value"><CountUp value={students.length} /></span>
            <span className="metric-sub">Tài khoản đang hoạt động</span>
          </div>
          <div className="metric-icon-box blue"><UiIcon name="users" size={20} /></div>
        </div>
        <div className="metric-card">
          <div className="metric-info">
            <span className="metric-title">Số lớp học</span>
            <span className="metric-value"><CountUp value={distinctClasses.length} /></span>
            <span className="metric-sub">Lớp đang phụ trách</span>
          </div>
          <div className="metric-icon-box green"><UiIcon name="book" size={20} /></div>
        </div>
        <div className="metric-card">
          <div className="metric-info">
            <span className="metric-title">Nhóm học sinh</span>
            <span className="metric-value"><CountUp value={groups.length} /></span>
            <span className="metric-sub">Dùng để giao bài nhanh</span>
          </div>
          <div className="metric-icon-box slate"><UiIcon name="folder" size={20} /></div>
        </div>
      </div>

      {/* Danh sách học sinh */}
      <div className="card">
        <div className="card-header">
          <div className="card-title-row">
            <h2>Danh sách học sinh</h2>
            <span className="count-badge">{filteredStudents.length}</span>
          </div>
          <div className="toolbar">
            <select aria-label="Lọc theo lớp" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="all">Tất cả lớp ({students.length})</option>
              {distinctClasses.map((cls) => (
                <option key={cls} value={cls}>Lớp {cls}</option>
              ))}
            </select>
            <div className="search-field">
              <UiIcon name="search" size={16} />
              <input
                type="search"
                placeholder="Tìm tên hoặc tài khoản"
                aria-label="Tìm học sinh theo tên hoặc tài khoản"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                spellCheck={false}
                style={{ width: 220 }}
              />
            </div>
            <button
              type="button"
              className="btn sm secondary"
              onClick={handleExport}
              disabled={exporting || filteredStudents.length === 0}
              title="Tải danh sách đang hiển thị (họ tên, lớp, tài khoản, mật khẩu) dưới dạng file Excel"
            >
              {exporting ? <span className="spinner" /> : <UiIcon name="download" size={15} />}
              Tải Excel
            </button>
            <button
              type="button"
              className="btn sm secondary is-danger-outline"
              onClick={() => handleBulkDelete(filteredStudents, 'all')}
              disabled={bulkDeleting || filteredStudents.length === 0}
              title="Xoá tất cả tài khoản học sinh đang hiển thị (theo lớp đang lọc và từ khoá tìm kiếm)"
            >
              <UiIcon name="trash" size={15} />
              Xoá tất cả
            </button>
          </div>
        </div>

        <BulkBar
          count={selectedStudents.length}
          noun="học sinh"
          actionLabel="Xoá tài khoản đã chọn"
          onAction={() => handleBulkDelete(selectedStudents, 'selected')}
          onClear={selection.clear}
          busy={bulkDeleting}
        />

        {exportNotice && (
          <div className={`notice is-${exportNotice.type}`} style={{ marginBottom: 12 }}>
            <UiIcon name="alert" size={18} />
            <div className="notice-body">{exportNotice.text}</div>
            <button type="button" className="text-btn is-muted" onClick={() => setExportNotice(null)}>Đóng</button>
          </div>
        )}

        {loading ? (
          <div className="empty-state">
            <div className="spinner" style={{ margin: '0 auto 12px' }} />
            <div className="empty-state-title">Đang tải danh sách…</div>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon is-svg"><UiIcon name="users" size={22} /></div>
            {students.length === 0 ? (
              <>
                <div className="empty-state-title">Chưa có học sinh nào</div>
                <p className="empty-state-desc">Tạo tài khoản cho học sinh để giao bài và theo dõi kết quả học tập.</p>
                <div className="empty-state-actions">
                  <button className="btn secondary" onClick={() => setShowImport(true)}>
                    <UiIcon name="upload" size={17} />
                    Nhập từ Excel
                  </button>
                  <button className="btn" onClick={openAddModal}>
                    <UiIcon name="plus" size={17} />
                    Thêm học sinh
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="empty-state-title">Không tìm thấy học sinh phù hợp</div>
                <p className="empty-state-desc">Thử đổi từ khoá tìm kiếm hoặc chọn lớp khác.</p>
              </>
            )}
          </div>
        ) : (
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th className="check-col">
                    <SelectAllCheckbox
                      total={filteredStudents.length}
                      selected={selectedStudents.length}
                      onChange={selection.setAll}
                      label="Chọn tất cả học sinh đang hiển thị"
                    />
                  </th>
                  <th>Họ và tên</th>
                  <th style={{ width: 130 }}>Lớp</th>
                  <th>Tài khoản</th>
                  <th style={{ width: 220 }}>Mật khẩu</th>
                  <th style={{ textAlign: 'right', width: 140 }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((s) => {
                  const isEditing = editingId === s.id;

                  if (isEditing) {
                    return (
                      <tr key={s.id} className="is-editing">
                        <td className="check-col" />
                        <td>
                          <input
                            type="text"
                            aria-label="Họ và tên"
                            value={editForm.name}
                            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                            autoFocus
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            aria-label="Lớp học"
                            value={editForm.className}
                            onChange={(e) => setEditForm({ ...editForm, className: e.target.value })}
                          />
                        </td>
                        <td className="text-muted-cell">
                          <input
                            type="text"
                            className="account-edit"
                            aria-label="Tài khoản đăng nhập"
                            placeholder="nguyenvanan"
                            value={editForm.email || ''}
                            onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                            onBlur={(e) => setEditForm((f) => ({ ...f, email: accountKey(e.target.value) || s.email }))}
                            autoComplete="off"
                            spellCheck={false}
                            translate="no"
                          />
                          <input
                            type="email"
                            className="recovery-edit"
                            aria-label="Email khôi phục mật khẩu"
                            placeholder="Email khôi phục (Gmail)"
                            value={editForm.recoveryEmail || ''}
                            onChange={(e) => setEditForm({ ...editForm, recoveryEmail: e.target.value })}
                            autoComplete="off"
                            spellCheck={false}
                          />
                        </td>
                        <td>
                          <div className="password-edit">
                            <input
                              type="text"
                              aria-label="Mật khẩu mới"
                              placeholder="Giữ nguyên"
                              value={editForm.password || ''}
                              onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                              autoComplete="off"
                              spellCheck={false}
                            />
                            <button
                              type="button"
                              className="text-btn"
                              onClick={() => setEditForm({ ...editForm, password: generatePassword() })}
                              title="Tạo mật khẩu ngẫu nhiên"
                            >
                              Tạo
                            </button>
                          </div>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button className="btn sm" onClick={() => handleSaveEdit(s.id)}>Lưu</button>
                            <button className="btn sm secondary" onClick={() => setEditingId(null)}>Huỷ</button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={s.id} className={selection.isSelected(s.id) ? 'is-checked' : undefined}>
                      <td className="check-col">
                        <input
                          type="checkbox"
                          className="bulk-check"
                          checked={selection.isSelected(s.id)}
                          onChange={() => selection.toggle(s.id)}
                          aria-label={`Chọn ${s.name}`}
                        />
                      </td>
                      <td>
                        <Link
                          to={`/teacher/analytics?studentId=${s.id}`}
                          className="person-link"
                          title="Xem kết quả học tập của học sinh này"
                        >
                          <BuddyAvatar userId={s.id} size={34} />
                          <span className="person-name">{s.name}</span>
                        </Link>
                      </td>
                      <td>
                        <span className="class-badge">{s.className ? `Lớp ${s.className}` : 'Chưa phân lớp'}</span>
                      </td>
                      <td className="text-muted-cell">
                        {s.email}
                        {s.recoveryEmail && (
                          <span className="account-recovery" title="Email khôi phục mật khẩu">
                            <UiIcon name="mail" size={13} />
                            <span translate="no">{s.recoveryEmail}</span>
                          </span>
                        )}
                      </td>
                      <td>
                        {s.password && !s.passwordChangedByStudent ? (
                          <span className="password-cell">
                            <span className="credential">{s.password}</span>
                            <span className="pw-status is-pending" title="Học sinh chưa đăng nhập để đổi mật khẩu. Lần đăng nhập tới em sẽ phải đặt mật khẩu mới.">
                              Chờ đổi
                            </span>
                          </span>
                        ) : (
                          <span
                            className="password-missing"
                            title={s.passwordChangedByStudent
                              ? 'Học sinh đã tự đổi mật khẩu. Bấm nút chìa khoá để đặt lại nếu học sinh quên.'
                              : 'Tài khoản tạo trước khi có tính năng lưu mật khẩu. Bấm nút chìa khoá để đặt mật khẩu mới.'}
                          >
                            {s.passwordChangedByStudent ? 'Học sinh đã tự đổi' : 'Chưa lưu'}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setResetTarget(s)}
                            aria-label={`Đặt lại mật khẩu cho ${s.name}`}
                            title="Đặt lại mật khẩu"
                          >
                            <UiIcon name="key" size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => startEdit(s)}
                            aria-label={`Sửa thông tin ${s.name}`}
                            title="Sửa thông tin"
                          >
                            <UiIcon name="edit" size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn is-danger"
                            onClick={() => handleDeleteStudent(s)}
                            aria-label={`Xoá học sinh ${s.name}`}
                            title="Xoá học sinh"
                          >
                            <UiIcon name="trash" size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Nhóm học sinh - giao bài nhanh cho 1 tập học sinh tuỳ ý (không nhất thiết cùng lớp) */}
      <div className="card">
        <div className="card-header">
          <div className="card-title-group">
            <div className="card-title-row">
              <h2>Nhóm học sinh</h2>
              <span className="count-badge">{groups.length}</span>
            </div>
            <p className="card-hint">Gom học sinh thành nhóm để giao bài nhanh, VD nhóm ôn thêm hoặc đội tuyển.</p>
          </div>
          <button className="btn sm secondary" onClick={openCreateGroupModal}>
            <UiIcon name="plus" size={15} />
            Tạo nhóm
          </button>
        </div>

        {groups.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon is-svg"><UiIcon name="folder" size={22} /></div>
            <div className="empty-state-title">Chưa có nhóm nào</div>
            <p className="empty-state-desc">Tạo nhóm để giao bài cho nhiều học sinh cùng lúc, không phải chọn tay từng người.</p>
          </div>
        ) : (
          <ul className="group-list">
            {groups.map((g) => (
              <li key={g.id} className="group-row">
                <span className="group-icon" aria-hidden="true"><UiIcon name="folder" size={18} /></span>
                <div className="group-info">
                  <div className="group-name">
                    {g.name}
                    <span className="count-badge">{g.students.length} học sinh</span>
                  </div>
                  <div className="group-members" title={g.students.map((st) => st.name).join(', ')}>
                    {g.students.map((st) => st.name).join(', ') || 'Chưa có thành viên'}
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => openEditGroupModal(g)}
                    aria-label={`Sửa nhóm ${g.name}`}
                    title="Sửa nhóm"
                  >
                    <UiIcon name="edit" size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn is-danger"
                    onClick={() => handleDeleteGroup(g)}
                    aria-label={`Xoá nhóm ${g.name}`}
                    title="Xoá nhóm"
                  >
                    <UiIcon name="trash" size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Modal Tạo/Sửa nhóm học sinh */}
      {showGroupModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.4)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
          onClick={() => setShowGroupModal(false)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 480, margin: 0, boxShadow: 'var(--shadow-lg)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header">
              <h2>{editingGroup ? 'Sửa nhóm học sinh' : 'Tạo nhóm học sinh'}</h2>
              <button type="button" className="ce-close" aria-label="Đóng" onClick={() => setShowGroupModal(false)}>
                <UiIcon name="close" size={18} />
              </button>
            </div>

            <form className="form-panel" onSubmit={handleSaveGroup}>
              <div className="form-group">
                <label htmlFor="group-name">Tên nhóm <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input
                  id="group-name"
                  type="text"
                  placeholder="VD: Nhóm ôn thi lại, Đội tuyển HSG…"
                  value={groupForm.name}
                  onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                  autoComplete="off"
                  required
                />
              </div>

              <div className="form-group">
                <label>
                  Chọn học sinh <span style={{ color: 'var(--danger)' }}>*</span>{' '}
                  <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>({groupForm.studentIds.length} đã chọn)</span>
                </label>
                <div className="search-field" style={{ display: 'flex', marginBottom: 8 }}>
                  <UiIcon name="search" size={16} />
                  <input
                    type="search"
                    placeholder="Tìm tên học sinh"
                    aria-label="Tìm học sinh"
                    value={groupSearch}
                    onChange={(e) => setGroupSearch(e.target.value)}
                    spellCheck={false}
                  />
                </div>
                <div className="pick-list">
                  {students
                    .filter((s) => matchesSearch(groupSearch, s.name, s.email, s.className ? `lop ${s.className}` : ''))
                    .map((s) => {
                      const isChecked = groupForm.studentIds.includes(s.id);
                      return (
                        <label key={s.id} className={`ce-student${isChecked ? ' is-checked' : ''}`}>
                          <input type="checkbox" checked={isChecked} onChange={() => toggleGroupStudent(s.id)} />
                          <span className="ce-student-name">{s.name}</span>
                          <span className="ce-student-class">{s.className ? `Lớp ${s.className}` : 'Chưa phân lớp'}</span>
                        </label>
                      );
                    })}
                  {students.length === 0 && <div className="ce-empty">Chưa có học sinh nào.</div>}
                </div>
              </div>

              {groupError && (
                <p className="error-text" role="alert" aria-live="polite">
                  {groupError}
                </p>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
                <button type="button" className="btn secondary" onClick={() => setShowGroupModal(false)}>
                  Huỷ
                </button>
                <button className="btn" type="submit" disabled={savingGroup}>
                  {savingGroup ? 'Đang lưu…' : editingGroup ? 'Lưu thay đổi' : 'Tạo nhóm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showImport && (
        <StudentImportModal
          existingAccounts={takenAccountKeys()}
          onClose={() => setShowImport(false)}
          onImported={loadData}
        />
      )}
      {resetTarget && (
        <ResetStudentPasswordModal
          student={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={loadData}
        />
      )}

      {/* Modal Thêm học sinh */}
      {showAddModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.4)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20,
          }}
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 460, margin: 0, boxShadow: 'var(--shadow-lg)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header">
              <h2>Thêm học sinh mới</h2>
              <button type="button" className="ce-close" aria-label="Đóng" onClick={() => setShowAddModal(false)}>
                <UiIcon name="close" size={18} />
              </button>
            </div>

            <form className="form-panel" onSubmit={handleAddStudent}>
              <div className="form-group">
                <label htmlFor="add-student-name">Họ và tên học sinh <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input
                  id="add-student-name"
                  type="text"
                  placeholder="Nguyễn Văn An…"
                  value={newStudent.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setNewStudent((prev) => ({ ...prev, name, email: accountTouched ? prev.email : suggestAccount(name) }));
                  }}
                  autoComplete="name"
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="add-student-email">Tài khoản đăng nhập</label>
                  <input
                    id="add-student-email"
                    type="text"
                    placeholder="nguyenvanan"
                    value={newStudent.email}
                    onChange={(e) => {
                      setNewStudent({ ...newStudent, email: e.target.value });
                      setAccountTouched(e.target.value.trim() !== '');
                    }}
                    onBlur={(e) => setNewStudent((prev) => ({ ...prev, email: accountKey(e.target.value) || suggestAccount(prev.name) }))}
                    autoComplete="off"
                    spellCheck={false}
                    translate="no"
                    aria-describedby="add-student-email-hint"
                  />
                  <p className="field-hint" id="add-student-email-hint">Tự tạo từ họ tên: viết liền, không dấu. Có thể sửa.</p>
                </div>
                <div className="form-group">
                  <label htmlFor="add-student-class">Lớp học</label>
                  <input
                    id="add-student-class"
                    type="text"
                    placeholder="8A3…"
                    value={newStudent.className}
                    onChange={(e) => setNewStudent({ ...newStudent, className: e.target.value })}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="add-student-recovery">
                  Email khôi phục mật khẩu <span className="label-optional">(không bắt buộc)</span>
                </label>
                <input
                  id="add-student-recovery"
                  type="email"
                  inputMode="email"
                  placeholder="an.nguyen@gmail.com"
                  value={newStudent.recoveryEmail}
                  onChange={(e) => setNewStudent({ ...newStudent, recoveryEmail: e.target.value })}
                  autoComplete="off"
                  spellCheck={false}
                />
                <p className="field-hint">Học sinh quên mật khẩu sẽ nhận đường dẫn đặt lại qua email này.</p>
              </div>

              <div className="form-group">
                <div className="label-row">
                  <label htmlFor="add-student-password">Mật khẩu <span style={{ color: 'var(--danger)' }}>*</span></label>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => setNewStudent({ ...newStudent, password: generatePassword() })}
                  >
                    Tạo ngẫu nhiên
                  </button>
                </div>
                <input
                  id="add-student-password"
                  type="text"
                  placeholder="Tối thiểu 6 ký tự"
                  value={newStudent.password}
                  onChange={(e) => setNewStudent({ ...newStudent, password: e.target.value })}
                  autoComplete="off"
                  spellCheck={false}
                  minLength={6}
                  required
                />
                <p className="field-hint">Mật khẩu hiện trong danh sách học sinh và trong file Excel. Lần đăng nhập đầu, học sinh sẽ phải đổi sang mật khẩu riêng.</p>
              </div>

              {addError && (
                <p className="error-text" role="alert" aria-live="polite">
                  {addError}
                </p>
              )}
              {addSuccess && (
                <div className="notice is-success" role="status" aria-live="polite">
                  <UiIcon name="check" size={18} />
                  <div className="notice-body">{addSuccess}</div>
                </div>
              )}

              <div className="modal-actions">
                <button type="button" className="btn secondary" onClick={() => setShowAddModal(false)}>
                  {addSuccess ? 'Xong' : 'Huỷ'}
                </button>
                <button className="btn secondary" type="submit" data-action="continue" disabled={adding}>
                  Lưu và thêm tiếp
                </button>
                <button className="btn" type="submit" disabled={adding}>
                  {adding ? 'Đang tạo…' : 'Thêm học sinh'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
