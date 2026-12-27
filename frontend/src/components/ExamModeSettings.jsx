import {
  EXAM_MODES, PARTS, hasParts, maxPointsOf,
} from '../utils/questionType';
import UiIcon, { formatScore } from './UiIcon';

const RULES = {
  mcq: 'Mỗi câu đúng được 0.25 điểm.',
  tf: 'Mỗi câu đúng 1 ý được 0.1 điểm; 2 ý được 0.25 điểm; 3 ý được 0.5 điểm; cả 4 ý được 1 điểm.',
  short: 'Mỗi câu đúng được 0.25 điểm.',
};

// Cách tính điểm từng phần của đề 3 phần. `counts` = { mcq, tf, short }.
export function ScoringRules({ counts }) {
  if (!hasParts(counts)) return null;
  const max = maxPointsOf(counts);
  return (
    <div className="scoring-rules">
      <ul>
        {PARTS.filter((p) => counts[p.id] > 0).map((p) => (
          <li key={p.id}>
            <span className="scoring-part">{p.name}</span>
            <span className="scoring-text"><b>{p.title}</b> <span>{RULES[p.id]}</span></span>
            <span className="scoring-max">{`${counts[p.id]} câu, tối đa ${formatScore(counts[p.id] * p.maxEach)} điểm`}</span>
          </li>
        ))}
      </ul>
      {max !== 10 && (
        <p>{`Tổng tối đa của đề là ${formatScore(max)} điểm nên kết quả được quy về thang 10.`}</p>
      )}
    </div>
  );
}

// Chọn chế độ của đề (form tạo đề và sửa đề): Luyện đề chấm điểm, Ôn tập chỉ
// đếm số câu đúng và số câu sai.
export default function ExamModeSettings({ value, onChange, counts, name = 'exam-mode' }) {
  const mode = value === 'review' ? 'review' : 'practice';
  return (
    <fieldset className="ai-roadmap-settings exam-mode-settings">
      <legend><UiIcon name="target" size={15} /> Chế độ làm bài</legend>
      <div className="exam-mode-options">
        {EXAM_MODES.map((m) => (
          <label key={m.id} className={`check-row${mode === m.id ? ' is-checked' : ''}`}>
            <input type="radio" name={name} checked={mode === m.id} onChange={() => onChange(m.id)} />
            <span>
              <strong>{m.label}</strong>
              <span>{m.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {mode === 'practice' && <ScoringRules counts={counts} />}
    </fieldset>
  );
}
