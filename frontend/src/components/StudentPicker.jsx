import { useEffect, useId, useMemo, useRef, useState } from 'react';
import UiIcon from './UiIcon';
import { BuddyAvatar } from './Buddy';
import { highlightParts, matchesSearch } from '../utils/searchText';

// Ô chọn học sinh có thanh tìm kiếm (thay cho <select> dài cả lớp): bấm vào
// mở danh sách, gõ tên / tài khoản / lớp để lọc - không cần gõ dấu ("khanh an"
// ra "Bùi Thị Khánh An"). Dùng phím mũi tên lên xuống, Enter để chọn, Esc để đóng.

function Highlight({ text, query }) {
  return highlightParts(text, query).map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>));
}

export default function StudentPicker({ students, value, onChange, showClass = true, labelledBy, disabled = false }) {
  const uid = useId();
  const listId = `${uid}-list`;
  const optionId = (id) => `${uid}-opt-${id}`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const selected = students.find((s) => s.id === value) || null;
  const results = useMemo(
    () => students.filter((s) => matchesSearch(query, s.name, s.email, s.className ? `lop ${s.className}` : '')),
    [students, query],
  );

  function openWith(initialQuery = '') {
    if (disabled || students.length === 0) return;
    setQuery(initialQuery);
    const idx = initialQuery ? 0 : Math.max(0, students.findIndex((s) => s.id === value));
    setActiveIndex(idx);
    setOpen(true);
  }

  function close({ focusTrigger = true } = {}) {
    setOpen(false);
    setQuery('');
    if (focusTrigger) triggerRef.current?.focus();
  }

  function choose(student) {
    if (!student) return;
    onChange(student.id);
    close();
  }

  // Mở ra: đưa con trỏ vào ô tìm kiếm.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Gõ tìm kiếm: chọn sẵn kết quả đầu tiên.
  useEffect(() => {
    if (open) setActiveIndex(0);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  // Giữ dòng đang chọn trong vùng nhìn thấy khi di chuyển bằng phím.
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[activeIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  // Bấm ra ngoài thì đóng.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) close({ focusTrigger: false });
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function onTriggerKeyDown(e) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      openWith();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Gõ chữ ngay trên ô: mở danh sách và tìm luôn.
      e.preventDefault();
      openWith(e.key);
    }
  }

  function onInputKeyDown(e) {
    const count = results.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (count) setActiveIndex((i) => (i + 1) % count);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (count) setActiveIndex((i) => (i - 1 + count) % count);
    } else if (e.key === 'Home' && count) {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End' && count) {
      e.preventDefault();
      setActiveIndex(count - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      close({ focusTrigger: false });
    }
  }

  const active = results[activeIndex];

  return (
    <div className="sp" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="sp-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={labelledBy ? `${labelledBy} ${uid}-value` : undefined}
        onClick={() => (open ? close() : openWith())}
        onKeyDown={onTriggerKeyDown}
        disabled={disabled || students.length === 0}
      >
        {selected ? (
          <>
            <BuddyAvatar userId={selected.id} size={26} />
            <span className="sp-value" id={`${uid}-value`} translate="no">{selected.name}</span>
            {showClass && selected.className && <span className="sp-class">Lớp {selected.className}</span>}
          </>
        ) : (
          <span className="sp-value is-empty" id={`${uid}-value`}>{students.length ? 'Chọn học sinh' : 'Chưa có học sinh'}</span>
        )}
        <UiIcon name="chevronDown" size={16} className="sp-chevron" />
      </button>

      {open && (
        <div className="sp-pop">
          <div className="sp-search">
            <UiIcon name="search" size={16} />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={active ? optionId(active.id) : undefined}
              aria-label="Tìm học sinh theo tên, tài khoản hoặc lớp"
              placeholder="Tìm tên, tài khoản hoặc lớp…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKeyDown}
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button type="button" className="sp-clear" aria-label="Xoá ô tìm kiếm" onClick={() => { setQuery(''); inputRef.current?.focus(); }}>
                <UiIcon name="close" size={14} />
              </button>
            )}
          </div>

          <ul className="sp-list" id={listId} role="listbox" aria-label="Danh sách học sinh" ref={listRef}>
            {results.map((s, i) => {
              const isSelected = s.id === value;
              return (
                <li
                  key={s.id}
                  id={optionId(s.id)}
                  role="option"
                  aria-selected={isSelected}
                  className={`sp-option${i === activeIndex ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => { if (i !== activeIndex) setActiveIndex(i); }}
                  onClick={() => choose(s)}
                >
                  <BuddyAvatar userId={s.id} size={30} />
                  <span className="sp-option-text">
                    <span className="sp-option-name" translate="no"><Highlight text={s.name} query={query} /></span>
                    <span className="sp-option-meta">
                      {showClass && s.className ? <>Lớp <Highlight text={s.className} query={query} /> · </> : null}
                      <span translate="no"><Highlight text={s.email} query={query} /></span>
                    </span>
                  </span>
                  {isSelected && <UiIcon name="check" size={16} className="sp-check" />}
                </li>
              );
            })}
          </ul>
          {results.length === 0 && (
            <p className="sp-empty" role="status">Không tìm thấy học sinh nào khớp “{query}”.</p>
          )}
          <p className="sp-count" aria-live="polite">
            {query ? `${results.length}/${students.length} học sinh` : `${students.length} học sinh`}
            <span className="sp-keys">↑↓ để chọn, Enter để xem</span>
          </p>
        </div>
      )}
    </div>
  );
}
