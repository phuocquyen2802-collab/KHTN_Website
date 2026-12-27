import { useState } from 'react';
import api from '../services/api';
import UiIcon from './UiIcon';
import { toast } from './Notify';
import { useAuth } from '../context/AuthContext';

// Trang Cài đặt của giáo viên: công tắc bật / tắt AI cho học sinh lớp mình.
// Bấm là lưu ngay. Chatbot luôn dùng được (xem backend/src/utils/studentAi.js).
export default function StudentAiCard({ initialEnabled }) {
  const { updateUser } = useAuth();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);

  async function toggle() {
    const next = !enabled;
    setEnabled(next);
    setSaving(true);
    try {
      await api.put('/teacher/student-ai', { enabled: next });
      updateUser({ studentAiEnabled: next });
      toast.success(next ? 'Đã bật AI cho học sinh' : 'Đã tắt AI cho học sinh');
    } catch (err) {
      setEnabled(!next);
      toast.error(err.response?.data?.message || 'Chưa lưu được, hãy thử lại');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2>AI dành cho học sinh</h2>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-describedby="student-ai-desc"
        className="theme-switch student-ai-switch"
        onClick={toggle}
        disabled={saving}
      >
        <span className="student-ai-label">Cho học sinh dùng AI</span>
        <span className={`status-pill ${enabled ? 'approved' : 'rejected'}`}>{enabled ? 'Đang bật' : 'Đang tắt'}</span>
        <span className="theme-switch-track" aria-hidden="true">
          <span className="theme-switch-thumb"><UiIcon name="sparkles" size={13} /></span>
        </span>
      </button>
      <div id="student-ai-desc" className="student-ai-desc">
        <p>
          {enabled
            ? 'Học sinh lớp bạn đang dùng được các tính năng AI dưới đây.'
            : 'Học sinh lớp bạn không thấy và không dùng được các tính năng AI dưới đây.'}
        </p>
        <ul>
          <li>Nút "Giải cùng AI" ở các câu làm sai</li>
          <li>AI tự soạn lộ trình ôn tập và bài tập luyện thêm sau khi nộp bài</li>
          <li>Mục Lộ trình ôn tập (lộ trình cũ vẫn được giữ, bật lại là hiện)</li>
        </ul>
        <p>Trợ lý AI - Chatbot luôn dùng được, không phụ thuộc công tắc này.</p>
      </div>
    </div>
  );
}
