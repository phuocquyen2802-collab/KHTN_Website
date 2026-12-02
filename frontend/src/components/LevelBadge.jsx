import { LEVELS, levelOf, hasLevels, levelResults } from '../utils/questionLevel';

// Kết quả 1 bài làm theo từng mức độ: "Nhận biết 8/10 câu" kèm thanh tỉ lệ.
// `answers`: [{ level, isCorrect }]. Đề không có câu nào phân mức thì không hiện.
export function LevelResults({ answers }) {
  const rows = levelResults(answers);
  if (!rows.length) return null;
  return (
    <div className="level-results">
      <span className="level-results-title">Kết quả theo mức độ</span>
      <ul>
        {rows.map((r) => {
          const pct = Math.round((r.correct / r.total) * 100);
          return (
            <li key={r.id} className={`is-${r.id}`}>
              <span className="level-results-name">{r.label}</span>
              <span className="level-results-bar" role="img" aria-label={`Đúng ${pct}%`}><i style={{ width: `${pct}%` }} /></span>
              <span className="level-results-value"><b>{r.correct}</b>/{r.total} câu</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Nhãn mức độ của 1 câu hỏi: Nhận biết / Thông hiểu / Vận dụng / Vận dụng cao.
// compact: chỉ hiện chữ viết tắt (NB, TH, VD, VDC), tên đầy đủ trong title.
export default function LevelBadge({ level, compact = false, className = '' }) {
  const info = levelOf(level);
  if (!info) return null;
  return (
    <span className={`level-badge is-${info.id}${className ? ` ${className}` : ''}`} title={`Mức độ: ${info.label}`}>
      {compact ? info.short : info.label}
    </span>
  );
}

// Ô chọn mức độ của 1 câu (giáo viên sửa khi xem trước file Word / sửa đề).
// onChange nhận 'nb' | 'th' | 'vd' | 'vdc' hoặc null (chưa phân mức).
export function LevelSelect({ value, onChange, small = false, label = 'Mức độ' }) {
  const info = levelOf(value);
  return (
    <select
      className={`level-select${small ? ' is-small' : ''}${info ? ` is-${info.id}` : ''}`}
      value={info ? info.id : ''}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label={label}
    >
      <option value="">Chưa phân mức</option>
      {LEVELS.map((l) => (
        <option key={l.id} value={l.id}>{l.label}</option>
      ))}
    </select>
  );
}

// Số câu theo từng mức: "NB 20 · TH 20 · VD 10 · VDC 10". Không có câu nào
// được phân mức thì hiện `emptyText` (mặc định không hiện gì).
export function LevelCounts({ counts, emptyText = null, compact = true }) {
  if (!hasLevels(counts)) return emptyText ? <span className="level-counts-empty">{emptyText}</span> : null;
  return (
    <span className="level-counts">
      {LEVELS.filter((l) => counts[l.id] > 0).map((l) => (
        <span key={l.id} className={`level-badge is-${l.id}`} title={`${l.label}: ${counts[l.id]} câu`}>
          {compact ? l.short : l.label} <b>{counts[l.id]}</b>
        </span>
      ))}
      {counts.none > 0 && (
        <span className="level-badge is-none" title={`Chưa phân mức: ${counts.none} câu`}>Khác <b>{counts.none}</b></span>
      )}
    </span>
  );
}
