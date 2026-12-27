import { useCallback, useEffect, useId, useRef, useState } from 'react';
import api, { postEventStream } from '../services/api';
import { renderMath } from '../utils/mathRender';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import UiIcon from './UiIcon';
import GameCharacter from './GameCharacters';
import { AnswerReview } from './ExamQuestion';
import { typeOf } from '../utils/questionType';

// "Giải cùng AI": bảng trượt bên phải trang kết quả. Mở ra là AI giải chi tiết
// câu học sinh làm sai, sau đó học sinh hỏi tiếp về đúng câu đó. Đoạn trò
// chuyện lưu ở localStorage theo từng câu của từng bài nộp, mở lại vẫn còn.

// Gợi ý câu hỏi nhanh. Chữ gợi ý cũng là tin nhắn gửi đi nên đổi theo ngôn ngữ
// ngay tại đây (bong bóng tin nhắn của học sinh không qua lớp dịch giao diện).
function quickAsks(selectedAnswer, lang) {
  if (lang === 'en') {
    return [
      selectedAnswer ? 'Why was my answer wrong?' : 'How can I spot the right answer faster?',
      'Can you explain it more simply?',
      'Give me a similar question to practise',
    ];
  }
  return [
    selectedAnswer ? 'Vì sao đáp án của mình lại sai?' : 'Làm sao nhận ra đáp án đúng nhanh hơn?',
    'Giải thích dễ hiểu hơn được không?',
    'Cho mình 1 câu tương tự để luyện',
  ];
}

function storageKey(userId, submissionId, questionId) {
  return `ai_explain_${userId}_${submissionId}_${questionId}`;
}

function loadSaved(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list.filter((m) => m && !m.streaming && !m.isError) : [];
  } catch {
    return [];
  }
}

// Gọi AI dạng luồng (chữ hiện dần); trình duyệt/proxy không đọc được luồng thì
// gọi bản chờ đủ câu trả lời. Trả về toàn bộ câu trả lời đã chuẩn hoá.
async function askAi(body, onDelta, signal) {
  let streamed = false;
  let doneText = null;
  let streamError = null;
  try {
    await postEventStream('/ai/explain/stream', body, (event, data) => {
      if (event === 'delta') { streamed = true; onDelta(data.text); }
      else if (event === 'done') doneText = data.text;
      else if (event === 'error') streamError = data.message;
    }, signal);
  } catch (err) {
    // Đã hiện chữ thì giữ lỗi; chưa có chữ (lỗi mạng, bài không hợp lệ...) thì
    // gọi bản thường bên dưới - nó trả về đúng câu báo lỗi của máy chủ.
    if (streamed || signal.aborted) throw err;
  }
  if (streamError) throw new Error(streamError);
  if (doneText != null) return doneText;
  if (streamed) return null; // kết nối đóng giữa chừng: giữ phần chữ đã nhận
  const res = await api.post('/ai/explain', body, { signal });
  return res.data.reply;
}

export default function AiExplainPanel({ submissionId, answer, label, onClose }) {
  const { user } = useAuth();
  const { lang } = usePreferences();
  const key = storageKey(user?.id, submissionId, answer.questionId);
  const [messages, setMessages] = useState(() => loadSaved(key));
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const abortRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const titleId = useId();

  const isStreaming = Boolean(messages[messages.length - 1]?.streaming);

  // Lưu đoạn trò chuyện (đợi câu trả lời hiện xong mới lưu).
  useEffect(() => {
    if (isStreaming) return;
    const keep = messages.filter((m) => !m.isError);
    if (keep.length) localStorage.setItem(key, JSON.stringify(keep));
    else localStorage.removeItem(key);
  }, [messages, isStreaming, key]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: isStreaming ? 'auto' : 'smooth' });
  }, [messages, busy, isStreaming]);

  const run = useCallback(async (history) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    const live = () => !controller.signal.aborted;

    const onDelta = (text) => {
      if (!live()) return;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.streaming) return [...prev.slice(0, -1), { ...last, content: last.content + text }];
        return [...prev, { role: 'assistant', content: text, streaming: true }];
      });
    };
    const finish = (content, extra = {}) => {
      if (!live()) return;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        const base = last?.streaming ? prev.slice(0, -1) : prev;
        if (content == null) return last?.streaming ? [...base, { ...last, streaming: false }] : prev;
        return [...base, { role: 'assistant', content, ...extra }];
      });
    };

    try {
      const reply = await askAi({
        submissionId,
        questionId: answer.questionId,
        messages: history.filter((m) => !m.isError).map(({ role, content }) => ({ role, content })),
        lang,
      }, onDelta, controller.signal);
      finish(reply);
    } catch (err) {
      if (!live()) return;
      const msg = err.response?.data?.message || err.message || 'Không kết nối được tới AI.';
      finish(`⚠️ **Chưa nhận được câu trả lời:** ${msg}`, { isError: true });
    } finally {
      if (live()) {
        setBusy(false);
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    }
  }, [submissionId, answer.questionId, lang]);

  // Mở lần đầu: xin lời giải chi tiết.
  useEffect(() => {
    if (messages.length === 0) run([]);
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Esc để đóng, khoá cuộn trang phía sau, trả focus về nút đã bấm khi đóng.
  useEffect(() => {
    const opener = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && panelRef.current) {
        // Giữ phím Tab trong bảng.
        const items = panelRef.current.querySelectorAll('button:not([disabled]), textarea:not([disabled]), summary, [href]');
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [onClose]);

  function send(text) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    const next = [...messages.filter((m) => !m.isError), { role: 'user', content: q }];
    setMessages(next);
    setInput('');
    run(next);
  }

  function restart() {
    if (busy) abortRef.current?.abort();
    setMessages([]);
    run([]);
  }

  function retry() {
    const clean = messages.filter((m) => !m.isError);
    if (!clean.length) { restart(); return; }
    setMessages(clean);
    run(clean);
  }

  const hasExplanation = messages.some((m) => m.role === 'assistant' && !m.isError && !m.streaming);
  const lastIsError = messages[messages.length - 1]?.isError;

  return (
    <div className="ai-explain-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside
        className="ai-explain"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={panelRef}
      >
        <header className="ai-explain-head">
          <span className="ai-explain-avatar" aria-hidden="true">
            <GameCharacter id="log" mood="happy" size={44} crop decorative />
          </span>
          <div className="ai-explain-title">
            <h2 id={titleId}>Giải cùng AI</h2>
            <span>{label}</span>
          </div>
          <button type="button" className="ai-explain-icon-btn" onClick={restart} title="Giải lại từ đầu" aria-label="Giải lại từ đầu">
            <UiIcon name="refresh" size={17} />
          </button>
          <button type="button" className="ai-explain-icon-btn" onClick={onClose} title="Đóng" aria-label="Đóng">
            <UiIcon name="close" size={18} />
          </button>
        </header>

        <details className="ai-explain-question">
          <summary>
            <span>Xem lại đề bài</span>
            <span className="ai-explain-answers">
              {typeOf(answer) === 'tf' ? (
                <span className="ai-explain-pick is-wrong">
                  {answer.selectedAnswer ? `Đúng ${answer.correctParts || 0}/${answer.options.length} ý` : 'Bỏ trống'}
                </span>
              ) : (
                <>
                  <span className="ai-explain-pick is-wrong">Bạn chọn: <b>{answer.selectedAnswer || 'Bỏ trống'}</b></span>
                  <span className="ai-explain-pick is-right">Đáp án: <b>{answer.correctAnswer}</b></span>
                </>
              )}
            </span>
          </summary>
          <div className="ai-explain-question-body">
            <div className="question-content" dangerouslySetInnerHTML={{ __html: renderMath(answer.content) }} />
            {typeOf(answer) === 'tf' && <AnswerReview answer={answer} />}
            {typeOf(answer) === 'mcq' && Array.isArray(answer.options) && answer.options.length > 0 && (
              <ul className="ai-explain-options">
                {answer.options.map((opt) => (
                  <li
                    key={opt.key}
                    className={opt.key === answer.correctAnswer ? 'is-right' : opt.key === answer.selectedAnswer ? 'is-wrong' : ''}
                  >
                    <span className="option-key">{opt.key}</span>
                    <span dangerouslySetInnerHTML={{ __html: renderMath(opt.text) }} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>

        <div className="ai-explain-body" ref={listRef} aria-live="polite" aria-busy={busy}>
          {messages.length === 0 && busy && (
            <div className="ai-explain-thinking">
              <span className="ai-explain-dots" aria-hidden="true"><i /><i /><i /></span>
              Cú pH đang đọc đề và soạn lời giải…
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={`ai-explain-msg is-${m.role === 'user' ? 'user' : 'ai'}${m.isError ? ' is-error' : ''}`}
            >
              {m.role === 'user' ? (
                <div className="ai-explain-bubble" translate="no">{m.content}</div>
              ) : (
                <div
                  className="ai-explain-bubble ai-chat-content"
                  translate="no"
                  dangerouslySetInnerHTML={{ __html: renderMath(m.content) }}
                />
              )}
            </div>
          ))}
          {busy && messages.length > 0 && !isStreaming && (
            <div className="ai-explain-msg is-ai">
              <div className="ai-explain-bubble">
                <span className="ai-explain-dots" aria-label="AI đang trả lời"><i /><i /><i /></span>
              </div>
            </div>
          )}
          {lastIsError && !busy && (
            <button type="button" className="btn sm secondary ai-explain-retry" onClick={retry}>
              <UiIcon name="refresh" size={14} /> Thử lại
            </button>
          )}
        </div>

        <footer className="ai-explain-foot">
          {hasExplanation && (
            <div className="ai-explain-chips">
              {quickAsks(answer.selectedAnswer, lang).map((q) => (
                <button key={q} type="button" translate="no" className="ai-explain-chip" onClick={() => send(q)} disabled={busy}>
                  {q}
                </button>
              ))}
            </div>
          )}
          <form
            className="ai-explain-form"
            onSubmit={(e) => { e.preventDefault(); send(); }}
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
              }}
              placeholder="Hỏi thêm về câu này…"
              aria-label="Câu hỏi của bạn về câu này"
              maxLength={2000}
            />
            <button type="submit" className="btn ai-explain-send" disabled={busy || !input.trim()} aria-label="Gửi">
              <UiIcon name="send" size={17} />
            </button>
          </form>
        </footer>
      </aside>
    </div>
  );
}
