import { useEffect, useRef, useState } from 'react';
import UiIcon from './UiIcon';

// Chọn nhiều dòng trong bảng để xoá một lần (Quản lý học sinh, Tài khoản giáo
// viên, Lịch sử trò chơi). Chỉ tính các dòng đang hiển thị: đổi bộ lọc thì
// dòng bị ẩn không bị xoá nhầm.

export function useSelection(visibleIds) {
  const [selected, setSelected] = useState(() => new Set());
  const visibleSelected = visibleIds.filter((id) => selected.has(id));
  return {
    visibleSelected,
    isSelected: (id) => selected.has(id),
    toggle: (id) => setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    }),
    setAll: (on) => setSelected((prev) => {
      const next = new Set(prev);
      visibleIds.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    }),
    clear: () => setSelected(new Set()),
  };
}

// Ô "chọn tất cả" ở đầu bảng: có dấu gạch khi mới chọn một phần.
export function SelectAllCheckbox({ total, selected, onChange, label = 'Chọn tất cả' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = selected > 0 && selected < total;
  }, [selected, total]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="bulk-check"
      checked={total > 0 && selected === total}
      disabled={total === 0}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
      title={label}
    />
  );
}

// Thanh thao tác hiện khi đã chọn ít nhất 1 dòng.
export function BulkBar({ count, noun, actionLabel, onAction, onClear, busy = false }) {
  if (!count) return null;
  return (
    <div className="bulk-bar" role="region" aria-label="Thao tác với các dòng đã chọn">
      <span className="bulk-bar-count">
        <UiIcon name="check" size={16} /> {`Đã chọn ${count} ${noun}`}
      </span>
      <button type="button" className="text-btn" onClick={onClear} disabled={busy}>Bỏ chọn</button>
      <span className="bulk-bar-spacer" />
      <button type="button" className="btn sm danger" onClick={onAction} disabled={busy}>
        <UiIcon name="trash" size={15} /> {busy ? 'Đang xoá…' : actionLabel}
      </button>
    </div>
  );
}
