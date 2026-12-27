import { useRef, useState } from 'react';

// Khung nhập đáp án trả lời ngắn: các ô liền nhau, mỗi ô 1 ký tự, như dòng
// "Trả lời" trong file đề. Bên dưới vẫn là 1 ô nhập duy nhất (trong suốt, phủ
// lên các ô) nên dán, bàn phím điện thoại và trình đọc màn hình dùng bình thường.
export const DEFAULT_BOXES = 4;
const MAX_BOXES = 12; // đáp án dài hơn thì dùng ô nhập thường

// `boxes`: số ô. `grow`: gõ quá số ô thì tự thêm ô (giáo viên sửa đáp án).
export default function AnswerBoxes({
  value, onChange, boxes = DEFAULT_BOXES, grow = false, small = false, disabled = false, label,
}) {
  const inputRef = useRef(null);
  const [selection, setSelection] = useState(null); // { start, end } khi đang nhập
  const text = value || '';
  const count = Math.max(boxes, text.length);
  const plain = count > MAX_BOXES;

  function syncSelection() {
    const el = inputRef.current;
    setSelection(document.activeElement === el ? { start: el.selectionStart, end: el.selectionEnd } : null);
  }

  // Chọn ký tự ở ô thứ i để gõ là thay ký tự đó.
  function pickBox(i) {
    const el = inputRef.current;
    const at = Math.max(0, Math.min(i, el.value.length));
    el.setSelectionRange(at, Math.min(at + 1, el.value.length));
    syncSelection();
  }

  function handleClick(e) {
    if (plain) return;
    const el = inputRef.current;
    if (el.selectionStart !== el.selectionEnd && e.detail > 1) return; // bấm đúp: chọn cả đáp án
    const rect = el.getBoundingClientRect();
    const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    // Bấm vào chữ "Trả lời" (nhãn của ô) thì gõ tiếp ở cuối.
    pickBox(inside ? Math.floor(((e.clientX - rect.left) / rect.width) * count) : el.value.length);
  }

  function handleKeyDown(e) {
    if (plain || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    pickBox(inputRef.current.selectionStart + (e.key === 'ArrowLeft' ? -1 : 1));
  }

  function handleChange(e) {
    const el = e.target;
    onChange(el.value);
    const inserted = e.nativeEvent.inputType?.startsWith('insert') && !e.nativeEvent.isComposing;
    if (!plain && inserted && el.selectionStart < el.value.length) pickBox(el.selectionStart);
    else syncSelection();
  }

  const isActive = (i) => {
    if (!selection) return false;
    const { start, end } = selection;
    return start === end ? i === Math.min(start, count - 1) : i >= start && i < end;
  };

  return (
    <span
      className={`answer-boxes${plain ? ' is-plain' : ''}${small ? ' is-small' : ''}${disabled ? ' is-disabled' : ''}`}
      style={{ '--boxes': count }}
    >
      {!plain && Array.from({ length: count }, (_, i) => (
        <span key={i} className={`answer-box${isActive(i) ? ' is-active' : ''}`} aria-hidden="true" translate="no">{text[i] || ''}</span>
      ))}
      <input
        ref={inputRef}
        type="text"
        value={text}
        onChange={handleChange}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onSelect={syncSelection}
        onFocus={syncSelection}
        onBlur={() => setSelection(null)}
        disabled={disabled}
        maxLength={grow ? 60 : count}
        aria-label={label}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
    </span>
  );
}
