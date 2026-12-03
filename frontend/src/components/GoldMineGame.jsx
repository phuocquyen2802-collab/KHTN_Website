import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import UiIcon from './UiIcon';
import LevelBadge from './LevelBadge';
import { confirmDialog } from './Notify';
import { renderMath } from '../utils/mathRender';
import { SCENE, KINDS, KIND_LIST, formatScore } from '../utils/goldMine';
import {
  GoldDefs, SceneBackground, Station, ItemArt, ItemIcon, Claw, useSvgPrefix,
} from './GoldMineArt';

// 1 màn của trò chơi "Đào vàng tri thức".
// Móc tự đung đưa; bấm phím cách / chạm vào bãi đào / nút "Thả móc" để thả.
// Móc trúng vật nào thì hỏi 1 câu ở mức độ của vật đó (máy chủ chọn câu và
// chấm): đúng thì kéo vật lên (vật nặng kéo chậm), sai thì vật vỡ.
// Đồng hồ chỉ chạy khi đang đào (dừng lúc trả lời câu hỏi, lúc tạm dừng).
// Vị trí móc được vẽ thẳng vào DOM mỗi khung hình (không qua React state)
// để chuyển động mượt.
//
// Props: round { number, target, seconds, items }, score (điểm máy chủ tính lúc
// bắt đầu màn), onGrab(itemId) -> { question }, onAnswer(itemId, key) ->
// { correct, correctAnswer, points, score }, onNextRound(), onFinish(reason), busy.

const PX = SCENE.pivotX;
const PY = SCENE.pivotY;
const MAX_ANGLE = (70 * Math.PI) / 180;
const SWING_PERIOD = 2.8; // giây cho 1 lần đưa qua lại
const REST_LEN = 26; // độ dài dây lúc móc treo chờ
const EXTEND_SPEED = 520;
const EMPTY_SPEED = 680;
const GRIP = 20; // từ đầu dây tới giữa 2 càng móc
const GRIP_RADIUS = 7;
// Bán kính "chuẩn" của từng loại: vật to hơn chuẩn thì kéo chậm hơn một chút.
const BASE_R = { rock: 26, gold: 17, 'big-gold': 37, diamond: 14 };

const speedOf = (item) => (KINDS[item.kind]?.speed || 200) * ((BASE_R[item.kind] || item.r) / item.r);

const OVER_KICKER = {
  timeout: 'Hết giờ!',
  cleared: 'Đã đào hết bãi!',
  skip: 'Hoàn thành màn sớm',
};

function QuestionModal({ modal, onChoose, onContinue, onRetry, onRelease }) {
  const { item, question, loading, error, result, chosen, checking, answerError } = modal;
  const kind = KINDS[item.kind];
  const firstOptionRef = useRef(null);

  useEffect(() => {
    if (question && !result) firstOptionRef.current?.focus({ preventScroll: true });
  }, [question, result]);

  return createPortal(
    <div className="gm-modal-backdrop">
      <div className={`gm-modal is-${item.kind}`} role="dialog" aria-modal="true" aria-labelledby="gm-modal-title">
        <div className="gm-modal-head">
          <span className="gm-modal-icon"><ItemIcon kind={item.kind} size={46} /></span>
          <div className="gm-modal-heading">
            <h2 id="gm-modal-title" className="gm-modal-title">
              {`Bạn móc được ${kind.label.toLowerCase()}!`}
            </h2>
            <div className="gm-modal-meta">
              <LevelBadge level={item.level} />
              <span className="gm-modal-points">{kind.points} điểm</span>
            </div>
          </div>
        </div>

        {loading && <div className="gm-modal-loading"><span className="spinner" /> Đang mở câu hỏi…</div>}

        {error && (
          <div className="gm-modal-error">
            <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{error}</div></div>
            <div className="gm-modal-actions">
              <button type="button" className="btn secondary" onClick={onRelease}>Thả vật này ra</button>
              <button type="button" className="btn" onClick={onRetry} autoFocus>Thử lại</button>
            </div>
          </div>
        )}

        {question && (
          <>
            <div className="question-content gm-modal-question" dangerouslySetInnerHTML={{ __html: renderMath(question.content) }} />
            <div className="game-options">
              {question.options.map((o, i) => {
                let state = '';
                if (result) {
                  if (o.key === result.correctAnswer) state = ' is-correct';
                  else if (o.key === chosen) state = ' is-wrong';
                  else state = ' is-dim';
                } else if (checking && o.key === chosen) {
                  state = ' is-picked';
                }
                return (
                  <button
                    key={o.key}
                    ref={i === 0 ? firstOptionRef : undefined}
                    type="button"
                    className={`game-option${state}`}
                    onClick={() => onChoose(o.key)}
                    disabled={Boolean(result) || checking}
                  >
                    <span className="game-option-key">{o.key}</span>
                    <span className="game-option-text" dangerouslySetInnerHTML={{ __html: renderMath(o.text) }} />
                  </button>
                );
              })}
            </div>
            {answerError && (
              <div className="notice is-danger gm-modal-answer-error"><UiIcon name="alert" size={18} /><div className="notice-body">{answerError}</div></div>
            )}
            {result && (
              <div className={`game-feedback ${result.correct ? 'is-correct' : 'is-wrong'}`} role="status" aria-live="polite">
                <div className="game-feedback-text">
                  {result.correct ? (
                    <><strong>{`Chính xác! +${formatScore(result.points)} điểm.`}</strong> {`Đang kéo ${kind.label.toLowerCase()} lên…`}</>
                  ) : result.missing ? (
                    <><strong>Câu hỏi này không còn trong ngân hàng đề.</strong> Vật này biến mất, không tính điểm.</>
                  ) : (
                    <><strong>Chưa đúng rồi.</strong> Đáp án đúng là <b>{result.correctAnswer}</b>{`. ${kind.label} bị vỡ mất.`}</>
                  )}
                </div>
                <button type="button" className="btn" onClick={onContinue} autoFocus>
                  {result.correct ? 'Kéo lên' : 'Tiếp tục đào'} <UiIcon name="arrow-right" size={16} />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default function GoldMineGame({ round, score, characterId, busy, onGrab, onAnswer, onNextRound, onFinish }) {
  const p = useSvgPrefix('gm');
  const [items, setItems] = useState(() => round.items.map((it) => ({ ...it, status: 'field' })));
  const [stage, setStage] = useState('intro'); // intro | play | over
  const [overReason, setOverReason] = useState(null);
  const [paused, setPaused] = useState(false);
  // Đang hiện hộp "Kết thúc lượt?": trò chơi dừng nhưng không hiện thêm khung Tạm dừng.
  const [quitting, setQuitting] = useState(false);
  const [timeShown, setTimeShown] = useState(round.seconds);
  // Điểm máy chủ đã tính (cập nhật sau mỗi câu trả lời).
  const [serverScore, setServerScore] = useState(score);
  const [modal, setModal] = useState(null);
  const [carried, setCarried] = useState(null); // { item, lx, ly } - vật đang được kéo lên
  const [pending, setPending] = useState(0); // điểm của vật đang kéo (chưa hiện)
  const [clawOpen, setClawOpen] = useState(false);
  const [reeling, setReeling] = useState(false);
  const [mood, setMood] = useState('neutral');
  const [pops, setPops] = useState([]);

  const eng = useRef({
    phase: 'swing', // swing | extend | wait | retract | stop
    t: 0,
    angle: 0,
    len: REST_LEN,
    speed: 0,
    carrying: null,
    grab: null,
    timeLeft: round.seconds,
    shown: round.seconds,
    last: 0,
  });
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const runningRef = useRef(false);
  runningRef.current = stage === 'play' && !paused;
  const quittingRef = useRef(false);
  const ropeRef = useRef(null);
  const clawRef = useRef(null);
  const stageRef = useRef(null);
  const moodTimer = useRef(0);
  const popId = useRef(0);
  const timers = useRef([]);
  const handlers = useRef({});

  const later = (fn, ms) => {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
  };
  useEffect(() => () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    window.clearTimeout(moodTimer.current);
  }, []);

  function flashMood(next) {
    setMood(next);
    window.clearTimeout(moodTimer.current);
    moodTimer.current = window.setTimeout(() => setMood('neutral'), 1600);
  }

  function startRetract(speed, item = null) {
    const e = eng.current;
    e.phase = 'retract';
    e.speed = speed;
    e.carrying = item;
    setReeling(true);
    setClawOpen(false);
  }

  function endRound(reason) {
    const e = eng.current;
    if (e.phase === 'stop') return;
    e.phase = 'stop';
    e.carrying = null;
    setCarried(null);
    setPending(0);
    setReeling(false);
    setClawOpen(false);
    setOverReason(reason);
    setStage('over');
  }

  async function openQuestion(item) {
    setModal({ item, loading: true });
    try {
      const data = await onGrab(item.id);
      setModal((m) => (m && m.item.id === item.id ? { ...m, loading: false, error: null, question: data.question } : m));
    } catch (err) {
      const message = err?.response?.data?.message || 'Không mở được câu hỏi. Kiểm tra mạng rồi thử lại nhé.';
      setModal((m) => (m && m.item.id === item.id ? { ...m, loading: false, error: message } : m));
    }
  }

  function grab(item) {
    const e = eng.current;
    e.phase = 'wait';
    // Giữ nguyên vị trí của vật so với móc để lúc kéo lên không bị giật.
    const dx = Math.sin(e.angle);
    const dy = Math.cos(e.angle);
    const vx = item.x - (PX + dx * e.len);
    const vy = item.y - (PY + dy * e.len);
    e.grab = { item, lx: vx * dy - vy * dx, ly: vx * dx + vy * dy };
    setClawOpen(false);
    setReeling(false);
    setItems((list) => list.map((it) => (it.id === item.id ? { ...it, status: 'grabbed' } : it)));
    openQuestion(item);
  }

  async function choose(key) {
    const m = modalRef.current;
    if (!m?.question || m.result || m.checking) return;
    // Cập nhật ref ngay để bấm 2 lần thật nhanh không gửi 2 câu trả lời.
    modalRef.current = { ...m, checking: true, chosen: key, answerError: null };
    setModal(modalRef.current);
    try {
      const res = await onAnswer(m.item.id, key);
      setModal((cur) => (cur && cur.item.id === m.item.id ? { ...cur, checking: false, result: res } : cur));
      if (typeof res.score === 'number') setServerScore(res.score);
      // Điểm của vật chỉ hiện khi vật được kéo lên tới nơi.
      if (res.correct) setPending(res.points || m.item.points);
      flashMood(res.correct ? 'happy' : 'sad');
    } catch (err) {
      const message = err?.response?.data?.message || 'Không gửi được câu trả lời. Thử lại nhé.';
      setModal((cur) => (cur && cur.item.id === m.item.id ? { ...cur, checking: false, chosen: null, answerError: message } : cur));
    }
  }

  function continueAfterAnswer() {
    const m = modalRef.current;
    if (!m?.result) return;
    const e = eng.current;
    const { item } = m;
    modalRef.current = null; // tự kéo lên + bấm "Kéo lên" cùng lúc: chỉ chạy 1 lần
    setModal(null);
    if (m.result.correct) {
      const g = e.grab && e.grab.item.id === item.id ? e.grab : { lx: 0, ly: GRIP + item.r * 0.6 };
      setItems((list) => list.filter((it) => it.id !== item.id));
      setCarried({ item, lx: g.lx, ly: g.ly });
      startRetract(speedOf(item), item);
    } else {
      setItems((list) => list.map((it) => (it.id === item.id ? { ...it, status: 'broken' } : it)));
      later(() => setItems((list) => list.filter((it) => it.id !== item.id)), 700);
      startRetract(EMPTY_SPEED);
    }
    e.grab = null;
    stageRef.current?.focus({ preventScroll: true });
  }

  // Không mở được câu hỏi: thả vật ra (vật vẫn nằm trong bãi), kéo móc về.
  function releaseItem() {
    const m = modalRef.current;
    if (!m) return;
    modalRef.current = null;
    setModal(null);
    setItems((list) => list.map((it) => (it.id === m.item.id ? { ...it, status: 'field' } : it)));
    eng.current.grab = null;
    startRetract(EMPTY_SPEED);
    stageRef.current?.focus({ preventScroll: true });
  }

  function arrive() {
    const e = eng.current;
    const item = e.carrying;
    e.carrying = null;
    e.phase = 'swing';
    e.len = REST_LEN;
    setReeling(false);
    if (item) {
      setCarried(null);
      setPending(0);
      popId.current += 1;
      const id = popId.current;
      setPops((list) => [...list, { id, text: `+${item.points}` }]);
      later(() => setPops((list) => list.filter((x) => x.id !== id)), 1300);
      flashMood('happy');
    }
    if (!itemsRef.current.some((it) => it.status === 'field' || it.status === 'grabbed')) endRound('cleared');
  }

  function launch() {
    const e = eng.current;
    if (!runningRef.current || modalRef.current || e.phase !== 'swing') return;
    e.phase = 'extend';
    setClawOpen(true);
    setReeling(true);
  }

  function togglePause() {
    if (quittingRef.current || stage !== 'play') return;
    setPaused((v) => !v);
  }

  async function quit() {
    if (quittingRef.current) return;
    quittingRef.current = true;
    const wasPaused = paused;
    setQuitting(true);
    setPaused(true);
    const ok = await confirmDialog({
      title: 'Kết thúc lượt đào?',
      message: `Điểm hiện tại (${formatScore(serverScore)} điểm) sẽ được lưu vào bảng xếp hạng.`,
      confirmText: 'Kết thúc',
      cancelText: 'Đào tiếp',
      tone: 'warning',
    });
    quittingRef.current = false;
    if (ok) {
      // Giữ quitting = true trong lúc lưu kết quả để khung Tạm dừng không hiện lại.
      onFinish('quit');
    } else {
      setQuitting(false);
      setPaused(wasPaused);
    }
  }

  handlers.current = { grab, arrive, endRound, launch, choose, togglePause };

  // Vòng lặp khung hình: cập nhật móc và đồng hồ, vẽ dây + móc thẳng vào DOM.
  useLayoutEffect(() => {
    const e = eng.current;
    let raf = 0;

    const draw = () => {
      const dx = Math.sin(e.angle);
      const dy = Math.cos(e.angle);
      const x = PX + dx * e.len;
      const y = PY + dy * e.len;
      ropeRef.current?.setAttribute('x2', x.toFixed(1));
      ropeRef.current?.setAttribute('y2', y.toFixed(1));
      clawRef.current?.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((-e.angle * 180) / Math.PI).toFixed(2)})`);
    };

    const step = (dt) => {
      const h = handlers.current;
      if (e.phase === 'swing' || e.phase === 'extend' || e.phase === 'retract') {
        e.timeLeft = Math.max(0, e.timeLeft - dt);
        const shown = Math.ceil(e.timeLeft);
        if (shown !== e.shown) {
          e.shown = shown;
          setTimeShown(shown);
        }
        if (e.timeLeft <= 0) {
          h.endRound('timeout');
          return;
        }
      }
      if (e.phase === 'swing') {
        e.t += dt;
        e.angle = MAX_ANGLE * Math.sin((2 * Math.PI * e.t) / SWING_PERIOD);
      } else if (e.phase === 'extend') {
        e.len += EXTEND_SPEED * dt;
        const gx = PX + Math.sin(e.angle) * (e.len + GRIP);
        const gy = PY + Math.cos(e.angle) * (e.len + GRIP);
        const hit = itemsRef.current.find((it) => it.status === 'field' && Math.hypot(it.x - gx, it.y - gy) < it.r + GRIP_RADIUS);
        if (hit) {
          h.grab(hit);
        } else if (gx < -10 || gx > SCENE.width + 10 || gy > SCENE.height + 10) {
          e.phase = 'retract';
          e.speed = EMPTY_SPEED;
          e.carrying = null;
          setClawOpen(false);
        }
      } else if (e.phase === 'retract') {
        e.len -= e.speed * dt;
        if (e.len <= REST_LEN) {
          e.len = REST_LEN;
          h.arrive();
        }
      }
    };

    const frame = (now) => {
      const dt = e.last ? Math.min(0.05, Math.max(0, (now - e.last) / 1000)) : 0;
      e.last = now;
      if (runningRef.current) step(dt);
      draw();
      raf = window.requestAnimationFrame(frame);
    };
    draw();
    raf = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Giới thiệu màn trong chốc lát rồi bắt đầu.
  useEffect(() => {
    if (stage !== 'intro') return undefined;
    const id = window.setTimeout(() => setStage('play'), 2000);
    return () => window.clearTimeout(id);
  }, [stage]);

  // Đang chơi thì ẩn nút chat nổi (xem body.gm-playing trong index.css).
  useEffect(() => {
    document.body.classList.add('gm-playing');
    return () => document.body.classList.remove('gm-playing');
  }, []);

  // Chuyển sang tab khác: tự tạm dừng.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && runningRef.current && !modalRef.current) setPaused(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Bàn phím: phím cách / mũi tên xuống thả móc, P tạm dừng, A-D hoặc 1-4 chọn đáp án.
  useEffect(() => {
    const onKey = (ev) => {
      if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const tag = ev.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.target?.isContentEditable) return;
      // Đang hỏi "Kết thúc lượt đào?": để hộp thoại tự xử lý phím.
      if (quittingRef.current) return;
      const h = handlers.current;
      const m = modalRef.current;
      if (m) {
        if (m.question && !m.result && !m.checking) {
          const key = ev.key.toLowerCase();
          const index = 'abcd'.includes(key) && key.length === 1 ? 'abcd'.indexOf(key) : '1234'.indexOf(ev.key);
          const option = index >= 0 ? m.question.options[index] : null;
          if (option) {
            ev.preventDefault();
            h.choose(option.key);
          }
        }
        return;
      }
      const onButton = tag === 'BUTTON' || tag === 'A';
      if (ev.key === 'ArrowDown' || (ev.key === ' ' && !onButton)) {
        ev.preventDefault();
        h.launch();
      } else if (ev.key === 'p' || ev.key === 'P') {
        h.togglePause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Câu trả lời đúng: tự kéo lên sau chốc lát (vẫn bấm "Kéo lên" được ngay).
  useEffect(() => {
    if (!modal?.result?.correct) return undefined;
    const id = window.setTimeout(() => continueAfterAnswer(), 1500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal?.result]);

  const shownScore = Math.max(0, serverScore - pending);
  const reached = serverScore >= round.target;
  const progress = Math.min(100, round.target ? (shownScore / round.target) * 100 : 0);
  const canLaunch = stage === 'play' && !paused && !modal && !reeling;
  const fieldLeft = items.filter((it) => it.status === 'field').length;

  return (
    <div className="gm-game">
      <div className="gm-hud">
        <div className="gm-hud-side">
          <div className="gm-stat is-score">
            <ItemIcon kind="gold" size={34} className="gm-stat-icon" />
            <span className="gm-stat-text">
              <span className="gm-stat-label">Điểm</span>
              <span key={shownScore} className="gm-stat-value is-bump">{formatScore(shownScore)}</span>
            </span>
          </div>
          <div className={`gm-stat is-target${reached ? ' is-reached' : ''}`}>
            <span className="gm-stat-badge" aria-hidden="true"><UiIcon name={reached ? 'check' : 'target'} size={18} /></span>
            <span className="gm-stat-text">
              <span className="gm-stat-label">Mục tiêu</span>
              <span className="gm-stat-value">{formatScore(round.target)}</span>
            </span>
          </div>
        </div>
        <div
          className={`gm-progress${reached ? ' is-reached' : ''}`}
          role="progressbar"
          aria-label="Tiến độ tới mục tiêu"
          aria-valuemin={0}
          aria-valuemax={round.target}
          aria-valuenow={shownScore}
        >
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="gm-hud-side is-right">
          <div className="gm-stat is-round">
            <span className="gm-stat-text">
              <span className="gm-stat-label">Màn</span>
              <span className="gm-stat-value">{round.number}</span>
            </span>
          </div>
          <div className={`gm-stat is-time${timeShown <= 10 && stage === 'play' ? ' is-urgent' : ''}`}>
            <span className="gm-stat-badge" aria-hidden="true"><UiIcon name="clock" size={18} /></span>
            <span className="gm-stat-text">
              <span className="gm-stat-label">Thời gian</span>
              <span className="gm-stat-value">{timeShown}s</span>
            </span>
          </div>
        </div>
      </div>

      <div
        ref={stageRef}
        className="gm-stage"
        tabIndex={0}
        role="group"
        aria-label={`Bãi đào màn ${round.number}: còn ${fieldLeft} vật. Bấm phím cách hoặc chạm vào bãi đào để thả móc.`}
      >
        <svg
          className="gm-scene"
          viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
          aria-hidden="true"
          focusable="false"
          onPointerDown={(ev) => {
            if (ev.pointerType === 'mouse' && ev.button !== 0) return;
            launch();
          }}
        >
          <GoldDefs p={p} />
          <SceneBackground p={p} night={round.number % 2 === 0} />
          <Station characterId={characterId} mood={mood} reeling={reeling} p={p} />
          <g className="gm-items">
            {items.map((it) => (
              <g key={it.id} className={`gm-item is-${it.kind} is-${it.status}`} transform={`translate(${it.x} ${it.y})`}>
                <g className="gm-item-art">
                  <ItemArt kind={it.kind} r={it.r} seed={it.seed} p={p} />
                </g>
              </g>
            ))}
          </g>
          <line ref={ropeRef} className="gm-rope" x1={PX} y1={PY} />
          <g ref={clawRef}>
            {carried && (
              <g transform={`translate(${carried.lx.toFixed(1)} ${carried.ly.toFixed(1)})`}>
                <ItemArt kind={carried.item.kind} r={carried.item.r} seed={carried.item.seed} p={p} />
              </g>
            )}
            <Claw open={clawOpen} />
          </g>
          {pops.map((pop) => (
            <text key={pop.id} className="gm-pop" x={PX} y={PY - 44} textAnchor="middle">{pop.text}</text>
          ))}
        </svg>

        {stage === 'intro' && (
          <button type="button" className="gm-overlay is-intro" onClick={() => setStage('play')}>
            <span className="gm-overlay-card">
              <span className="gm-overlay-kicker">{`Màn ${round.number} · ${round.number % 2 === 0 ? 'Trời tối' : 'Trời sáng'}`}</span>
              <span className="gm-overlay-title">{`Mục tiêu ${formatScore(round.target)} điểm`}</span>
              <span className="gm-overlay-text">{`${round.seconds} giây đào · Sẵn sàng!`}</span>
            </span>
          </button>
        )}

        {/* Chỉ 1 khung mỗi lúc: không hiện Tạm dừng khi đang có hộp câu hỏi hoặc hộp xác nhận */}
        {stage === 'play' && paused && !quitting && !modal && (
          <div className="gm-overlay">
            <div className="gm-overlay-card">
              <span className="gm-overlay-kicker">Tạm dừng</span>
              <span className="gm-overlay-title">Đồng hồ đang dừng</span>
              <button type="button" className="btn btn-lg" onClick={() => setPaused(false)} autoFocus>
                <UiIcon name="play" size={18} /> Đào tiếp
              </button>
            </div>
          </div>
        )}

        {stage === 'over' && (
          <div className="gm-overlay">
            <div className={`gm-overlay-card${reached ? ' is-win' : ''}`} role="status" aria-live="polite">
              <span className="gm-overlay-kicker">{OVER_KICKER[overReason] || 'Hết giờ!'}</span>
              {reached ? (
                <>
                  <span className="gm-overlay-title">{`Qua màn ${round.number}!`}</span>
                  <span className="gm-overlay-text">
                    Bạn có <b>{formatScore(serverScore)}</b>{` điểm, đạt mục tiêu ${formatScore(round.target)} điểm.`}
                  </span>
                  <span className="gm-overlay-actions">
                    <button type="button" className="btn secondary" onClick={() => onFinish('quit')} disabled={busy}>
                      Dừng và lưu điểm
                    </button>
                    <button type="button" className="btn btn-lg" onClick={onNextRound} disabled={busy} autoFocus>
                      {busy ? 'Đang chuẩn bị…' : <>{`Sang màn ${round.number + 1}`} <UiIcon name="arrow-right" size={16} /></>}
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <span className="gm-overlay-title">Chưa đạt mục tiêu</span>
                  <span className="gm-overlay-text">
                    Bạn có <b>{formatScore(serverScore)}</b>{`/${formatScore(round.target)} điểm. Lượt đào kết thúc tại đây.`}
                  </span>
                  <span className="gm-overlay-actions">
                    <button type="button" className="btn btn-lg" onClick={() => onFinish(overReason === 'cleared' ? 'cleared' : 'timeout')} disabled={busy} autoFocus>
                      {busy ? 'Đang lưu…' : 'Xem kết quả'}
                    </button>
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="gm-controls">
        <button type="button" className="btn btn-lg gm-drop" onClick={launch} disabled={!canLaunch}>
          <UiIcon name="chevron-down" size={18} /> Thả móc <kbd>Space</kbd>
        </button>
        {stage === 'play' && reached && (
          <button type="button" className="btn gm-skip" onClick={() => endRound('skip')} disabled={Boolean(modal) || reeling}>
            Đã đạt mục tiêu · Kết thúc màn
          </button>
        )}
        <span className="gm-controls-spacer" />
        <button type="button" className="btn secondary" onClick={togglePause} disabled={stage !== 'play'}>
          <UiIcon name={paused ? 'play' : 'clock'} size={16} /> {paused ? 'Đào tiếp' : 'Tạm dừng'}
        </button>
        <button type="button" className="btn secondary" onClick={quit} disabled={stage === 'over' || busy}>
          <UiIcon name="close" size={16} /> Kết thúc
        </button>
      </div>

      <ul className="gm-legend" aria-label="Giá trị các vật">
        {KIND_LIST.map((k) => (
          <li key={k.id}>
            <ItemIcon kind={k.id} size={30} />
            <span className="gm-legend-text"><b>{k.label}</b> {k.points} điểm</span>
            <LevelBadge level={k.level} />
          </li>
        ))}
      </ul>

      {modal && (
        <QuestionModal
          modal={modal}
          onChoose={choose}
          onContinue={continueAfterAnswer}
          onRetry={() => openQuestion(modal.item)}
          onRelease={releaseItem}
        />
      )}
    </div>
  );
}
