import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import UiIcon from './UiIcon';
import LevelBadge from './LevelBadge';
import GameCharacter from './GameCharacters';
import { confirmDialog } from './Notify';
import { renderMath } from '../utils/mathRender';
import { formatScore } from '../utils/goldMine';
import { RACE_SCENE, RACE_LEVELS, RACE_LEVEL_LIST, obstacleName } from '../utils/raceGame';
import {
  RaceDefs, SkyLayer, MountainLayer, HillLayer, GroundLayer, LaneLayer, ObstacleArt, ObstacleIcon,
  FinishGate, OBSTACLE_HEIGHT,
} from './RaceArt';
import { useSvgPrefix } from './GoldMineArt';

// 1 màn của "Đường đua Khoa học": nhân vật tự chạy về đích, gặp chướng ngại
// vật (to nhỏ theo 4 mức độ) thì dừng lại trả lời 1 câu ở mức đó (máy chủ chọn
// câu từ ngân hàng đề và chấm). Đúng: nhảy qua + cộng điểm; sai: vấp ngã.
// Về đích thì xét mục tiêu: đạt -> sang màn mới (đổi trời sáng / tối).
// Vị trí nhân vật và các lớp nền được vẽ thẳng vào DOM mỗi khung hình.

const { width: W, ground: GROUND, runnerX: RUNNER_X } = RACE_SCENE;
const STOP_GAP = 130; // dừng trước chướng ngại vật
const JUMP_TIME = 0.95;
const TRIP_TIME = 1.0;
const RUNNER_SIZE = 84;
const RUNNER_H = RUNNER_SIZE * (130 / 120);

const speedOf = (round) => Math.min(420, 300 + (round - 1) * 20);

function QuestionModal({ modal, characterName, onChoose, onContinue, onRetry, onSkip }) {
  const { obstacle, question, loading, error, result, chosen, checking, answerError } = modal;
  const lv = RACE_LEVELS[obstacle.level];
  const firstRef = useRef(null);
  useEffect(() => {
    if (question && !result) firstRef.current?.focus({ preventScroll: true });
  }, [question, result]);

  return createPortal(
    <div className="gm-modal-backdrop">
      <div className={`gm-modal rc-modal is-${obstacle.level}`} role="dialog" aria-modal="true" aria-labelledby="rc-modal-title">
        <div className="gm-modal-head">
          <span className="gm-modal-icon rc-modal-icon"><ObstacleIcon kind={obstacle.kind} level={obstacle.level} size={50} p="rcm" /></span>
          <div className="gm-modal-heading">
            <h2 id="rc-modal-title" className="gm-modal-title">{`Chướng ngại vật: ${obstacleName(obstacle.kind)}`}</h2>
            <div className="gm-modal-meta">
              <LevelBadge level={obstacle.level} />
              <span className="gm-modal-points">{`${lv.points} điểm`}</span>
            </div>
          </div>
        </div>

        {loading && <div className="gm-modal-loading"><span className="spinner" /> Đang mở câu hỏi…</div>}
        {error && (
          <div className="gm-modal-error">
            <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{error}</div></div>
            <div className="gm-modal-actions">
              <button type="button" className="btn secondary" onClick={onSkip}>Bỏ qua chướng ngại vật</button>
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
                } else if (checking && o.key === chosen) state = ' is-picked';
                return (
                  <button
                    key={o.key}
                    ref={i === 0 ? firstRef : undefined}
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
            {answerError && <div className="notice is-danger gm-modal-answer-error"><UiIcon name="alert" size={18} /><div className="notice-body">{answerError}</div></div>}
            {result && (
              <div className={`game-feedback ${result.correct ? 'is-correct' : 'is-wrong'}`} role="status" aria-live="polite">
                <div className="game-feedback-text">
                  {result.correct ? (
                    <><strong>{`Chính xác! +${formatScore(result.points)} điểm.`}</strong> {`${characterName} nhảy qua chướng ngại vật!`}</>
                  ) : result.missing ? (
                    <><strong>Câu hỏi này không còn trong ngân hàng đề.</strong> Chướng ngại vật được bỏ qua, không tính điểm.</>
                  ) : (
                    <><strong>Chưa đúng rồi.</strong> Đáp án đúng là <b>{result.correctAnswer}</b>{`. ${characterName} vấp ngã.`}</>
                  )}
                </div>
                <button type="button" className="btn" onClick={onContinue} autoFocus>
                  Chạy tiếp <UiIcon name="arrow-right" size={16} />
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

export default function RaceGame({
  round, score, character, busy, onObstacle, onAnswer, onAnswered, onNextRound, onFinish,
}) {
  const p = useSvgPrefix('rc');
  const night = Boolean(round.night);
  const [obstacles, setObstacles] = useState(() => round.obstacles
    .slice().sort((a, b) => a.d - b.d).map((o) => ({ ...o, status: 'track' })));
  const [stage, setStage] = useState('intro'); // intro | play | over
  const [paused, setPaused] = useState(false);
  // Đang hiện hộp "Kết thúc lượt?": trò chơi dừng nhưng không hiện thêm khung Tạm dừng.
  const [quitting, setQuitting] = useState(false);
  const [serverScore, setServerScore] = useState(score);
  const [pending, setPending] = useState(0);
  const [modal, setModal] = useState(null);
  const [mood, setMood] = useState('neutral');
  const [pops, setPops] = useState([]);

  const eng = useRef({ phase: 'run', d: 0, t: 0, jumpH: 80, speed: speedOf(round.number), last: 0, running: null });
  const obstaclesRef = useRef(obstacles);
  obstaclesRef.current = obstacles;
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const runningRef = useRef(false);
  runningRef.current = stage === 'play' && !paused;
  const quittingRef = useRef(false);
  const handlers = useRef({});
  const refs = {
    world: useRef(null), mountains: useRef(null), hills: useRef(null), lanes: useRef(null),
    runner: useRef(null), marker: useRef(null),
  };
  const moodTimer = useRef(0);
  const popId = useRef(0);
  const timers = useRef([]);
  const later = (fn, ms) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    window.clearTimeout(moodTimer.current);
  }, []);

  function flashMood(next) {
    setMood(next);
    window.clearTimeout(moodTimer.current);
    moodTimer.current = window.setTimeout(() => setMood('neutral'), 1500);
  }

  const setStatus = (id, status) => setObstacles((list) => list.map((o) => (o.id === id ? { ...o, status } : o)));

  async function openQuestion(o) {
    setModal({ obstacle: o, loading: true });
    try {
      const data = await onObstacle(o.id);
      setModal((m) => (m && m.obstacle.id === o.id ? { ...m, loading: false, error: null, question: data.question } : m));
    } catch (err) {
      const message = err?.response?.data?.message || 'Không mở được câu hỏi. Kiểm tra mạng rồi thử lại nhé.';
      setModal((m) => (m && m.obstacle.id === o.id ? { ...m, loading: false, error: message } : m));
    }
  }

  function reach(o) {
    const e = eng.current;
    e.phase = 'ask';
    e.d = o.d - STOP_GAP;
    setStatus(o.id, 'asked');
    openQuestion(o);
  }

  async function choose(key) {
    const m = modalRef.current;
    if (!m?.question || m.result || m.checking) return;
    modalRef.current = { ...m, checking: true, chosen: key, answerError: null };
    setModal(modalRef.current);
    try {
      const res = await onAnswer(m.obstacle.id, key);
      setModal((cur) => (cur && cur.obstacle.id === m.obstacle.id ? { ...cur, checking: false, result: res } : cur));
      if (typeof res.score === 'number') setServerScore(res.score);
      if (res.correct) setPending(res.points);
      flashMood(res.correct ? 'happy' : 'sad');
      onAnswered?.({ question: m.question, level: m.obstacle.level, chosen: key, ...res });
    } catch (err) {
      const message = err?.response?.data?.message || 'Không gửi được câu trả lời. Thử lại nhé.';
      setModal((cur) => (cur && cur.obstacle.id === m.obstacle.id ? { ...cur, checking: false, chosen: null, answerError: message } : cur));
    }
  }

  function continueRun() {
    const m = modalRef.current;
    if (!m?.result) return;
    modalRef.current = null;
    setModal(null);
    const e = eng.current;
    const o = m.obstacle;
    e.t = 0;
    if (m.result.correct) {
      const lv = RACE_LEVELS[o.level];
      e.jumpH = (OBSTACLE_HEIGHT[o.kind] || 66) * lv.scale + 46;
      e.phase = 'jump';
      setStatus(o.id, 'cleared');
      setPending(0);
      popId.current += 1;
      const id = popId.current;
      setPops((list) => [...list, { id, text: `+${m.result.points}` }]);
      later(() => setPops((list) => list.filter((x) => x.id !== id)), 1300);
    } else {
      e.phase = 'trip';
      setStatus(o.id, 'crashed');
    }
  }

  // Không mở được câu hỏi: bỏ qua chướng ngại vật (không tính điểm).
  function skipObstacle() {
    const m = modalRef.current;
    if (!m) return;
    modalRef.current = null;
    setModal(null);
    setStatus(m.obstacle.id, 'crashed');
    eng.current.phase = 'trip';
    eng.current.t = 0;
  }

  function endRound() {
    const e = eng.current;
    if (e.phase === 'stop') return;
    e.phase = 'stop';
    setPending(0);
    setStage('over');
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
      title: 'Kết thúc lượt đua?',
      message: `Điểm hiện tại (${formatScore(serverScore)} điểm) sẽ được lưu vào bảng xếp hạng.`,
      confirmText: 'Kết thúc',
      cancelText: 'Đua tiếp',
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

  handlers.current = { reach, endRound, choose, togglePause };

  // Vòng lặp khung hình.
  useLayoutEffect(() => {
    const e = eng.current;
    let raf = 0;
    const draw = () => {
      const x = (factor) => -((e.d * factor) % W);
      refs.world.current?.setAttribute('transform', `translate(${(RUNNER_X - e.d).toFixed(1)} 0)`);
      refs.mountains.current?.setAttribute('transform', `translate(${x(0.12).toFixed(1)} 0)`);
      refs.hills.current?.setAttribute('transform', `translate(${x(0.35).toFixed(1)} 0)`);
      refs.lanes.current?.setAttribute('transform', `translate(${x(1).toFixed(1)} 0)`);
      let lift = 0;
      let tilt = 0;
      if (e.phase === 'jump') lift = Math.sin(Math.PI * Math.min(1, e.t / JUMP_TIME)) * e.jumpH;
      if (e.phase === 'trip') {
        const k = Math.min(1, e.t / TRIP_TIME);
        tilt = k < 0.5 ? -38 * Math.sin(Math.PI * k * 2) : 0;
        lift = k < 0.5 ? Math.sin(Math.PI * k * 2) * 12 : 0;
      }
      refs.runner.current?.setAttribute('transform', `translate(${RUNNER_X} ${(GROUND - lift).toFixed(1)}) rotate(${tilt.toFixed(1)})`);
      const running = e.phase === 'run' && runningRef.current;
      if (running !== e.running) {
        e.running = running;
        refs.runner.current?.classList.toggle('is-running', running);
      }
      if (refs.marker.current) refs.marker.current.style.left = `${Math.min(100, (e.d / round.trackLength) * 100).toFixed(2)}%`;
    };
    const step = (dt) => {
      const h = handlers.current;
      if (e.phase === 'run') {
        e.d += e.speed * dt;
        const next = obstaclesRef.current.find((o) => o.status === 'track');
        if (next && e.d >= next.d - STOP_GAP) {
          h.reach(next);
        } else if (e.d >= round.trackLength) {
          e.d = round.trackLength;
          h.endRound();
        }
      } else if (e.phase === 'jump') {
        e.t += dt;
        e.d += e.speed * dt;
        if (e.t >= JUMP_TIME) e.phase = 'run';
      } else if (e.phase === 'trip') {
        e.t += dt;
        if (e.t > TRIP_TIME * 0.55) e.d += e.speed * 0.7 * dt;
        if (e.t >= TRIP_TIME) e.phase = 'run';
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (stage !== 'intro') return undefined;
    const id = window.setTimeout(() => setStage('play'), 2200);
    return () => window.clearTimeout(id);
  }, [stage]);

  useEffect(() => {
    document.body.classList.add('gm-playing');
    const onVisibility = () => { if (document.hidden && runningRef.current && !modalRef.current) setPaused(true); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.body.classList.remove('gm-playing');
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    const onKey = (ev) => {
      if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const tag = ev.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || quittingRef.current) return;
      const m = modalRef.current;
      const h = handlers.current;
      if (m) {
        if (m.question && !m.result && !m.checking) {
          const key = ev.key.toLowerCase();
          const index = key.length === 1 && 'abcd'.includes(key) ? 'abcd'.indexOf(key) : '1234'.indexOf(ev.key);
          const option = index >= 0 ? m.question.options[index] : null;
          if (option) { ev.preventDefault(); h.choose(option.key); }
        }
        return;
      }
      if (ev.key === 'p' || ev.key === 'P') h.togglePause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Trả lời đúng: tự chạy tiếp sau chốc lát.
  useEffect(() => {
    if (!modal?.result?.correct) return undefined;
    const id = window.setTimeout(() => continueRun(), 1400);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal?.result]);

  const shownScore = Math.max(0, serverScore - pending);
  const reached = serverScore >= round.target;
  const progress = Math.min(100, round.target ? (shownScore / round.target) * 100 : 0);
  const done = obstacles.filter((o) => o.status === 'cleared' || o.status === 'crashed').length;
  const nextNight = !night;

  return (
    <div className={`gm-game rc-game${night ? ' is-night' : ''}`}>
      <div className={`gm-hud rc-hud${night ? ' is-night' : ''}`}>
        <div className="gm-hud-side">
          <div className="gm-stat is-score">
            <span className="gm-stat-badge" aria-hidden="true"><UiIcon name="trophy" size={17} /></span>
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
        <div className={`gm-progress${reached ? ' is-reached' : ''}`} role="progressbar" aria-label="Tiến độ tới mục tiêu" aria-valuemin={0} aria-valuemax={round.target} aria-valuenow={shownScore}>
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="gm-hud-side is-right">
          <div className="gm-stat is-round">
            <span className="rc-daynight" aria-hidden="true">{night ? '🌙' : '☀️'}</span>
            <span className="gm-stat-text">
              <span className="gm-stat-label">Màn</span>
              <span className="gm-stat-value">{round.number}</span>
            </span>
          </div>
          <div className="gm-stat">
            <span className="gm-stat-text">
              <span className="gm-stat-label">Chướng ngại vật</span>
              <span className="gm-stat-value">{`${done}/${obstacles.length}`}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="rc-track-progress" aria-hidden="true">
        {obstacles.map((o) => (
          <span
            key={o.id}
            className={`rc-dot is-${o.level} is-${o.status}`}
            style={{ left: `${(o.d / round.trackLength) * 100}%` }}
          />
        ))}
        <span className="rc-flag">🏁</span>
        <span ref={refs.marker} className="rc-marker" style={{ background: character.main }} />
      </div>

      <div className={`gm-stage rc-stage${night ? ' is-night' : ''}`} role="group" aria-label={`Đường đua màn ${round.number}${night ? ' (trời tối)' : ' (trời sáng)'}: đã qua ${done}/${obstacles.length} chướng ngại vật.`}>
        <svg className="gm-scene rc-scene" viewBox={`0 0 ${W} ${RACE_SCENE.height}`} aria-hidden="true" focusable="false">
          <RaceDefs p={p} />
          <SkyLayer p={p} night={night} />
          <g ref={refs.mountains}><MountainLayer night={night} /></g>
          <g ref={refs.hills}><HillLayer night={night} /></g>
          <GroundLayer night={night} />
          <g ref={refs.lanes}><LaneLayer night={night} /></g>
          <g ref={refs.world}>
            <g transform={`translate(${round.trackLength} ${GROUND})`}><FinishGate /></g>
            {obstacles.map((o) => (
              <g key={o.id} transform={`translate(${o.d} ${GROUND})`}>
                <g className={`rc-obstacle is-${o.status}`}>
                  <ObstacleArt kind={o.kind} level={o.level} seed={o.seed} p={p} showTag={o.status === 'track' || o.status === 'asked'} />
                </g>
              </g>
            ))}
          </g>
          <g ref={refs.runner} className="rc-runner">
            <ellipse className="rc-runner-shadow" cx="0" cy="2" rx="30" ry="6" fill="rgba(20,20,40,0.25)" />
            <g className="rc-runner-body" transform={`translate(${-RUNNER_SIZE / 2} ${(-RUNNER_H + 8).toFixed(1)})`}>
              <g className="rc-bob"><GameCharacter id={character.id} mood={mood} size={RUNNER_SIZE} decorative /></g>
            </g>
          </g>
          {pops.map((pop) => (
            <text key={pop.id} className="gm-pop" x={RUNNER_X + 70} y={GROUND - RUNNER_H - 110} textAnchor="middle">{pop.text}</text>
          ))}
          {/* Sang màn mới: trời chuyển dần từ sáng sang tối (hoặc ngược lại) */}
          {round.number > 1 && (
            <rect className="rc-sky-fade" width={W} height={RACE_SCENE.height} fill={night ? '#79c6ff' : '#0b1238'} />
          )}
        </svg>

        {stage === 'intro' && (
          <button type="button" className="gm-overlay is-intro" onClick={() => setStage('play')}>
            <span className="gm-overlay-card">
              <span className="gm-overlay-kicker">{`Màn ${round.number} · ${night ? 'Trời tối' : 'Trời sáng'}`}</span>
              <span className="gm-overlay-title">{`Mục tiêu ${formatScore(round.target)} điểm`}</span>
              <span className="gm-overlay-text">{`${obstacles.length} chướng ngại vật trên đường · Sẵn sàng!`}</span>
            </span>
          </button>
        )}

        {/* Chỉ 1 khung mỗi lúc: không hiện Tạm dừng khi đang có hộp câu hỏi hoặc hộp xác nhận */}
        {stage === 'play' && paused && !quitting && !modal && (
          <div className="gm-overlay">
            <div className="gm-overlay-card">
              <span className="gm-overlay-kicker">Tạm dừng</span>
              <span className="gm-overlay-title">Nhân vật đang đứng chờ</span>
              <button type="button" className="btn btn-lg" onClick={() => setPaused(false)} autoFocus>
                <UiIcon name="play" size={18} /> Đua tiếp
              </button>
            </div>
          </div>
        )}

        {stage === 'over' && (
          <div className="gm-overlay">
            <div className={`gm-overlay-card${reached ? ' is-win' : ''}`} role="status" aria-live="polite">
              <span className="gm-overlay-kicker">Về đích!</span>
              {reached ? (
                <>
                  <span className="gm-overlay-title">{`Qua màn ${round.number}!`}</span>
                  <span className="gm-overlay-text">
                    Bạn có <b>{formatScore(serverScore)}</b>{` điểm, đạt mục tiêu ${formatScore(round.target)} điểm.`}
                  </span>
                  <span className="gm-overlay-actions">
                    <button type="button" className="btn secondary" onClick={() => onFinish('finish')} disabled={busy}>Dừng và lưu điểm</button>
                    <button type="button" className="btn btn-lg" onClick={onNextRound} disabled={busy} autoFocus>
                      {busy ? 'Đang chuẩn bị…' : <>{`Sang màn ${round.number + 1} · ${nextNight ? 'Trời tối' : 'Trời sáng'}`} <UiIcon name="arrow-right" size={16} /></>}
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <span className="gm-overlay-title">Chưa đạt mục tiêu</span>
                  <span className="gm-overlay-text">
                    Bạn có <b>{formatScore(serverScore)}</b>{`/${formatScore(round.target)} điểm. Lượt đua kết thúc tại đây.`}
                  </span>
                  <span className="gm-overlay-actions">
                    <button type="button" className="btn btn-lg" onClick={() => onFinish('finish')} disabled={busy} autoFocus>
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
        <span className="rc-hint"><UiIcon name="play" size={15} /> Nhân vật tự chạy, tới chướng ngại vật thì trả lời câu hỏi</span>
        <span className="gm-controls-spacer" />
        <button type="button" className="btn secondary" onClick={togglePause} disabled={stage !== 'play'}>
          <UiIcon name={paused ? 'play' : 'clock'} size={16} /> {paused ? 'Đua tiếp' : 'Tạm dừng'}
        </button>
        <button type="button" className="btn secondary" onClick={quit} disabled={stage === 'over' || busy}>
          <UiIcon name="close" size={16} /> Kết thúc
        </button>
      </div>

      <ul className="gm-legend" aria-label="Chướng ngại vật theo mức độ">
        {RACE_LEVEL_LIST.map((l) => (
          <li key={l.id}>
            <ObstacleIcon kind={['cone', 'crate', 'hurdle', 'rock'][RACE_LEVEL_LIST.indexOf(l)]} level={l.id} size={30} p={`rl${l.id}`} />
            <span className="gm-legend-text"><b>{l.label}</b> {`${l.points} điểm`}</span>
          </li>
        ))}
      </ul>

      {modal && (
        <QuestionModal
          modal={modal}
          characterName={character.name}
          onChoose={choose}
          onContinue={continueRun}
          onRetry={() => openQuestion(modal.obstacle)}
          onSkip={skipObstacle}
        />
      )}
    </div>
  );
}
