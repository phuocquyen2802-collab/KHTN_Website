import { renderMath } from '../utils/mathRender';
import {
  PARTS, answeredParts, hasScore, parseTrueFalse, resultOutOfTen, setTrueFalse, truthLabel, typeOf,
} from '../utils/questionType';
import UiIcon, { formatScore, scoreLevel } from './UiIcon';

// Các mảnh giao diện dùng chung cho 3 dạng câu hỏi (nhiều lựa chọn, đúng/sai,
// trả lời ngắn): ô làm bài, đối chiếu đáp án, lời giải, kết quả theo phần.

const html = (value) => ({ __html: renderMath(value || '') });

export function PartHeading({ part }) {
  return (
    <div className="q-part">
      <span className="q-part-name">{part.name}</span>
      <span className="q-part-title">{part.title}</span>
    </div>
  );
}

export function TopicHeading({ name }) {
  return (
    <div className="q-topic">
      <span className="q-topic-label">Chuyên đề</span>
      <span className="q-topic-name">{name}</span>
    </div>
  );
}

// 2 nút Đúng | Sai của 1 ý. Dùng khi học sinh làm bài và khi giáo viên sửa đáp án.
export function TrueFalseChoice({ name, value, onChange, disabled = false, label }) {
  return (
    <span className="tf-choices" role="radiogroup" aria-label={label}>
      {['Đ', 'S'].map((truth) => (
        <label key={truth} className={`tf-choice is-${truth === 'Đ' ? 'true' : 'false'}${value === truth ? ' is-checked' : ''}`}>
          <input type="radio" name={name} checked={value === truth} disabled={disabled} onChange={() => onChange(truth)} />
          <span data-en={truth === 'Đ' ? 'True' : 'False'}>{truthLabel(truth)}</span>
        </label>
      ))}
    </span>
  );
}

// Nhãn trạng thái góc phải của câu khi đang làm bài.
export function AnswerStatus({ question, value }) {
  const type = typeOf(question);
  if (!value) return <span className="class-badge">{type === 'mcq' ? 'Chưa chọn' : 'Chưa trả lời'}</span>;
  if (type === 'tf') {
    const total = question.options.length;
    const done = answeredParts(value);
    return <span className={`class-badge${done === total ? ' is-answered' : ''}`}>{`Đã chọn ${done}/${total} ý`}</span>;
  }
  return <span className="class-badge is-answered">{type === 'short' ? 'Đã trả lời' : `Đã chọn ${value}`}</span>;
}

// Phần học sinh trả lời trong trang làm bài.
export function AnswerInput({ question, value, onChange, disabled, label }) {
  const type = typeOf(question);

  if (type === 'short') {
    return (
      <label className="short-answer">
        <span>Trả lời</span>
        <input
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          maxLength={60}
          placeholder="Nhập đáp án"
          aria-label={`${label}: đáp án`}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
      </label>
    );
  }

  if (type === 'tf') {
    const picked = parseTrueFalse(value);
    return (
      <div className="option-list">
        {question.options.map((opt) => (
          <div key={opt.key} className={`option-row tf-row${picked[opt.key] ? ' is-done' : ''}`}>
            <span className="option-key">{opt.key}</span>
            <span className="option-text" dangerouslySetInnerHTML={html(opt.text)} />
            <TrueFalseChoice
              name={`${question.id}-${opt.key}`}
              value={picked[opt.key]}
              onChange={(truth) => onChange(setTrueFalse(value, question.options, opt.key, truth))}
              disabled={disabled}
              label={`${label}, ý ${opt.key}`}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="option-list" role="radiogroup" aria-label={label}>
      {question.options.map((opt) => {
        const isChecked = value === opt.key;
        return (
          <label key={opt.key} className={`option-row is-choice${isChecked ? ' is-checked' : ''}`}>
            <input
              type="radio"
              name={question.id}
              checked={isChecked}
              disabled={disabled}
              onChange={() => onChange(opt.key)}
            />
            <span className="option-key">{opt.key}</span>
            <span className="option-text" dangerouslySetInnerHTML={html(opt.text)} />
          </label>
        );
      })}
    </div>
  );
}

function Tag({ right, children }) {
  return (
    <span className={`option-tag ${right ? 'is-right' : 'is-wrong'}`}>
      <UiIcon name={right ? 'check' : 'close'} size={12} /> {children}
    </span>
  );
}

// Đối chiếu câu trả lời với đáp án sau khi nộp. `who`: "Bạn" (học sinh xem) hoặc
// "Học sinh" (giáo viên xem).
export function AnswerReview({ answer, who = 'Bạn' }) {
  const type = typeOf(answer);

  if (type === 'tf') {
    const key = parseTrueFalse(answer.correctAnswer);
    const picked = parseTrueFalse(answer.selectedAnswer);
    return (
      <div className="option-list">
        {(answer.options || []).map((opt) => {
          const right = Boolean(picked[opt.key]) && picked[opt.key] === key[opt.key];
          return (
            <div key={opt.key} className={`option-row tf-row is-review ${right ? 'correct' : 'wrong'}`}>
              <span className="option-key">{opt.key}</span>
              <span className="option-text">
                <span dangerouslySetInnerHTML={html(opt.text)} />
                {opt.explanation && (
                  <span className="tf-note">
                    <b>Giải thích:</b> <span dangerouslySetInnerHTML={html(opt.explanation)} />
                  </span>
                )}
              </span>
              <span className="tf-tags">
                <Tag right={right}>{picked[opt.key] ? `${who} chọn ${truthLabel(picked[opt.key])}` : 'Bỏ trống'}</Tag>
                {!right && <Tag right>{`Đáp án: ${truthLabel(key[opt.key])}`}</Tag>}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  if (type === 'short' || !answer.options?.length) {
    return (
      <dl className="short-review">
        <div className={answer.isCorrect ? 'is-right' : 'is-wrong'}>
          <dt>{type === 'short' ? `${who} trả lời` : `${who} chọn`}</dt>
          <dd>{answer.selectedAnswer || 'Bỏ trống'}</dd>
        </div>
        <div className="is-right">
          <dt>Đáp án đúng</dt>
          <dd>{answer.correctAnswer}</dd>
        </div>
      </dl>
    );
  }

  return (
    <div className="option-list">
      {answer.options.map((opt) => {
        const isSelected = opt.key === answer.selectedAnswer;
        const isCorrectOpt = opt.key === answer.correctAnswer;
        let rowClass = 'option-row';
        if (isCorrectOpt) rowClass += ' correct';
        if (isSelected) rowClass += answer.isCorrect ? ' is-picked-right' : ' wrong';
        return (
          <div key={opt.key} className={rowClass}>
            <span className="option-key">{opt.key}</span>
            <span className="option-text" dangerouslySetInnerHTML={html(opt.text)} />
            {isSelected && <Tag right={answer.isCorrect}>{`${who} chọn`}</Tag>}
            {!isSelected && isCorrectOpt && <Tag right>Đáp án đúng</Tag>}
          </div>
        );
      })}
    </div>
  );
}

// Trạng thái Đúng / Sai / Bỏ trống của cả câu; câu đúng/sai làm đúng một phần
// thì ghi rõ số ý đúng.
export function ResultStatus({ answer, labels = ['Đúng', 'Sai'] }) {
  const partly = !answer.isCorrect && answer.correctParts > 0;
  return (
    <span className={`status-pill ${answer.isCorrect ? 'approved' : partly ? 'pending_review' : 'rejected'}`}>
      <UiIcon name={answer.isCorrect ? 'check' : 'close'} size={13} />
      {answer.isCorrect ? labels[0] : !answer.selectedAnswer ? 'Bỏ trống' : partly ? `Đúng ${answer.correctParts}/${answer.totalParts} ý` : labels[1]}
    </span>
  );
}

// Lời giải lấy từ file đề của giáo viên.
export function Solution({ content }) {
  if (!content) return null;
  return (
    <section className="q-solution">
      <div className="q-solution-label"><UiIcon name="book" size={15} /> Lời giải</div>
      <div className="q-solution-body" dangerouslySetInnerHTML={html(content)} />
    </section>
  );
}

// Kết quả từng phần: "Phần II · 3/4 câu đúng · 3.5/4 điểm". Đề chỉ có trắc
// nghiệm nhiều lựa chọn thì không hiện.
export function PartResults({ submission }) {
  const answers = submission.answers || [];
  if (!answers.some((a) => typeOf(a) !== 'mcq')) return null;
  const scored = hasScore(submission);
  const rows = PARTS.map((p) => {
    const list = answers.filter((a) => typeOf(a) === p.id);
    const sum = (field) => list.reduce((total, a) => total + (a[field] || 0), 0) / 100;
    return {
      ...p, total: list.length, correct: list.filter((a) => a.isCorrect).length, points: sum('points'), max: sum('maxPoints'),
    };
  }).filter((r) => r.total > 0);
  const scaled = scored && submission.maxPoints && submission.maxPoints !== 10;
  return (
    <div className="level-results part-results">
      <span className="level-results-title">Kết quả từng phần</span>
      <ul>
        {rows.map((r) => {
          const pct = Math.round((scored && r.max ? r.points / r.max : r.correct / r.total) * 100);
          return (
            <li key={r.id}>
              <span className="level-results-name">{r.name}</span>
              <span className="level-results-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
              <span className="level-results-value">
                <span className="part-count"><b>{r.correct}</b>{`/${r.total} câu`}</span>
                {scored && <span className="part-points"><b>{formatScore(r.points)}</b>{`/${formatScore(r.max)} điểm`}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {scaled && (
        <p className="part-results-note">
          {`Tổng ${formatScore(submission.points)}/${formatScore(submission.maxPoints)} điểm, quy về thang 10 là ${formatScore(submission.score)} điểm.`}
        </p>
      )}
    </div>
  );
}

// Các ô số liệu đầu trang kết quả: Luyện đề hiện điểm, Ôn tập chỉ hiện số câu đúng, câu sai.
export function ResultStats({ submission }) {
  const total = submission.totalQuestions || 0;
  const correct = submission.correctCount || 0;
  const level = scoreLevel(resultOutOfTen(submission));
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
  return (
    <dl className="profile-stats">
      {hasScore(submission) ? (
        <>
          <div className="profile-stat">
            <dt>Điểm</dt>
            <dd className={`score-text is-${level}`}>{formatScore(submission.score)}<small>/10</small></dd>
          </div>
          <div className="profile-stat">
            <dt>Số câu đúng</dt>
            <dd>{correct}<small>/{total}</small></dd>
          </div>
        </>
      ) : (
        <>
          <div className="profile-stat">
            <dt>Số câu đúng</dt>
            <dd className="score-text is-good">{correct}</dd>
          </div>
          <div className="profile-stat">
            <dt>Số câu sai</dt>
            <dd className={total - correct > 0 ? 'score-text is-low' : ''}>{total - correct}</dd>
          </div>
        </>
      )}
      <div className="profile-stat">
        <dt>Tỉ lệ đúng</dt>
        <dd>{accuracy}<small>%</small></dd>
      </div>
    </dl>
  );
}

// Điểm của 1 bài nộp trong danh sách. Bài Ôn tập không có điểm: hiện số câu
// đúng, hoặc chữ "Ôn tập" khi số câu đúng đã có ở cột bên cạnh (`countShown`).
export function ScorePill({ submission, countShown = false }) {
  if (!hasScore(submission)) {
    return (
      <span className="score-pill is-review">
        {countShown ? 'Ôn tập' : `Đúng ${submission?.correctCount || 0}/${submission?.totalQuestions || 0}`}
      </span>
    );
  }
  return (
    <span className={`score-pill is-${scoreLevel(submission.score)}`}>
      {formatScore(submission.score)}<small>/10</small>
    </span>
  );
}

// Chữ điểm nằm trong dòng "Lần 1 ... -> Lần 3 ...".
export function ScoreText({ submission, plain = false }) {
  const text = hasScore(submission)
    ? formatScore(submission.score)
    : `${submission?.correctCount || 0}/${submission?.totalQuestions || 0}`;
  return <b className={plain ? undefined : `score-text is-${scoreLevel(resultOutOfTen(submission))}`}>{text}</b>;
}
