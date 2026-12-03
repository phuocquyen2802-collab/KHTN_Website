import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import UiIcon from '../components/UiIcon';
import GameTabs from '../components/GameTabs';
import GameCharacter, { CHARACTERS } from '../components/GameCharacters';
import RaceGame from '../components/RaceGame';
import {
  RaceDefs, SkyLayer, MountainLayer, HillLayer, GroundLayer, LaneLayer, ObstacleArt, ObstacleIcon, FinishGate,
} from '../components/RaceArt';
import { useSvgPrefix } from '../components/GoldMineArt';
import { GoldPodium } from '../components/GoldLeaderboard';
import LevelBadge, { LevelResults } from '../components/LevelBadge';
import Celebration from '../components/Celebration';
import { toast } from '../components/Notify';
import { renderMath } from '../utils/mathRender';
import { formatScore, statsToAnswers } from '../utils/goldMine';
import { RACE_SCENE, RACE_LEVEL_LIST } from '../utils/raceGame';

// Trò chơi "Đường đua Khoa học" (theo màn): nhân vật tự chạy về đích, gặp
// chướng ngại vật to nhỏ theo 4 mức độ thì trả lời câu hỏi ngẫu nhiên từ ngân
// hàng đề của lớp (không chọn chủ đề). Qua màn thì đổi trời sáng / trời tối.
// Máy chủ: backend/src/services/raceService.js. Kỷ lục cộng với kỷ lục Đào vàng
// thành điểm "Tổng hợp" trên Bảng xếp hạng.

const CHARACTER_KEY = 'mi-game-character'; // dùng chung với Đào vàng tri thức
const isSessionGone = (err) => err?.response?.data?.code === 'SESSION_GONE';
const SAMPLE_KINDS = ['cone', 'crate', 'hurdle', 'rock'];
const SIZE_NAMES = ['Chướng ngại nhỏ', 'Chướng ngại vừa', 'Chướng ngại lớn', 'Chướng ngại khổng lồ'];

function loadCharacter() {
  try {
    const id = localStorage.getItem(CHARACTER_KEY);
    return CHARACTERS.some((c) => c.id === id) ? id : CHARACTERS[0].id;
  } catch {
    return CHARACTERS[0].id;
  }
}

const PREVIEW = [
  { kind: 'cone', level: 'nb', d: 120 },
  { kind: 'crate', level: 'th', d: 470 },
  { kind: 'hurdle', level: 'vd', d: 650 },
  { kind: 'rock', level: 'vdc', d: 840 },
];

function RacePreview({ characterId }) {
  const p = useSvgPrefix('rp');
  const { width: W, height: H, ground: G } = RACE_SCENE;
  return (
    <svg className="gm-preview" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <RaceDefs p={p} />
      <SkyLayer p={p} night={false} />
      <MountainLayer night={false} />
      <HillLayer night={false} />
      <GroundLayer night={false} />
      <LaneLayer night={false} />
      {PREVIEW.map((o) => (
        <g key={o.kind} transform={`translate(${o.d} ${G})`}><ObstacleArt kind={o.kind} level={o.level} seed={3} p={p} /></g>
      ))}
      <g transform={`translate(${470 - 42} ${G - 91 - 96})`}>
        <GameCharacter id={characterId} mood="happy" size={84} decorative />
      </g>
      <g transform={`translate(${W + 10} ${G})`}><FinishGate /></g>
    </svg>
  );
}

function resultTitle(final) {
  const r = final.result;
  if (final.isNewBest) return 'Kỷ lục mới!';
  if (r.roundsCleared >= 3) return 'Tay đua cừ khôi!';
  if (r.roundsCleared >= 1) return 'Chạy giỏi lắm!';
  return 'Cố lên nhé!';
}

export default function StudentGamesPage() {
  const { user } = useAuth();
  const [info, setInfo] = useState(null);
  const [infoError, setInfoError] = useState('');
  const [board, setBoard] = useState(null);
  const [characterId, setCharacterId] = useState(loadCharacter);
  const [phase, setPhase] = useState('lobby'); // lobby | play | over
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState('');
  const [final, setFinal] = useState(null);
  const [celebrate, setCelebrate] = useState(false);
  const [review, setReview] = useState([]); // câu đã trả lời trong lượt (xem lại câu sai)
  const liveRef = useRef(null);
  const character = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];

  const loadInfo = useCallback(() => {
    api.get('/student/games/race')
      .then(({ data }) => { setInfo(data); setInfoError(''); })
      .catch((err) => setInfoError(err.response?.data?.message || 'Không tải được thông tin trò chơi'));
    api.get('/student/leaderboard', { params: { game: 'all' } })
      .then(({ data }) => setBoard(data))
      .catch(() => setBoard(null));
  }, []);
  useEffect(() => { loadInfo(); }, [loadInfo]);

  // Rời trang giữa lượt: báo máy chủ kết thúc (điểm vẫn được giữ).
  useEffect(() => {
    const flush = () => {
      const id = liveRef.current;
      if (!id) return;
      liveRef.current = null;
      const token = localStorage.getItem('token');
      fetch(`${api.defaults.baseURL}/student/games/race/${id}/finish`, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ reason: 'quit' }),
      }).catch(() => {});
    };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, []);

  function chooseCharacter(id) {
    setCharacterId(id);
    try { localStorage.setItem(CHARACTER_KEY, id); } catch { /* bỏ qua */ }
  }

  function backToLobby() {
    liveRef.current = null;
    setPhase('lobby');
    setSession(null);
    setFinal(null);
    setCelebrate(false);
    window.scrollTo({ top: 0 });
  }

  function sessionGone() {
    toast.warning('Lượt đua này đã kết thúc (có thể bạn vừa mở trò chơi ở tab khác). Bắt đầu lượt mới nhé.');
    backToLobby();
    loadInfo();
  }

  async function startGame() {
    setBusy(true);
    setStartError('');
    try {
      const { data } = await api.post('/student/games/race/start', { characterId });
      liveRef.current = data.sessionId;
      setSession({ id: data.sessionId, score: data.score, round: data.round });
      setReview([]);
      setFinal(null);
      setCelebrate(false);
      setPhase('play');
      window.scrollTo({ top: 0 });
    } catch (err) {
      setStartError(err.response?.data?.message || 'Không bắt đầu được trò chơi. Thử lại nhé.');
    } finally {
      setBusy(false);
    }
  }

  async function call(path, body) {
    try {
      const { data } = await api.post(`/student/games/race/${session.id}/${path}`, body);
      return data;
    } catch (err) {
      if (isSessionGone(err)) sessionGone();
      throw err;
    }
  }

  async function nextRound() {
    setBusy(true);
    try {
      const data = await call('next');
      setSession((s) => ({ ...s, score: data.score, round: data.round }));
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (!isSessionGone(err)) toast.error(err.response?.data?.message || 'Không mở được màn mới. Thử lại nhé.');
    } finally {
      setBusy(false);
    }
  }

  async function finish(reason) {
    setBusy(true);
    try {
      const data = await call('finish', { reason });
      liveRef.current = null;
      setFinal(data);
      setCelebrate(Boolean(data.isNewBest && data.result.score > 0));
      setPhase('over');
      window.scrollTo({ top: 0 });
      loadInfo();
    } catch (err) {
      if (!isSessionGone(err)) toast.error(err.response?.data?.message || 'Không lưu được kết quả. Thử lại nhé.');
    } finally {
      setBusy(false);
    }
  }

  // ---------- Đang chơi ----------
  if (phase === 'play' && session) {
    return (
      <div className="container game-page gm-page is-playing">
        <div className="game-bar">
          <div className="game-bar-title">
            <span className="game-bar-topic">Đường đua Khoa học</span>
            <span className="game-bar-meta">Câu hỏi lấy ngẫu nhiên từ mọi chủ đề trong ngân hàng đề</span>
          </div>
        </div>
        <RaceGame
          key={`${session.id}-${session.round.number}`}
          round={session.round}
          score={session.score}
          character={character}
          busy={busy}
          onObstacle={(obstacleId) => call('obstacle', { obstacleId })}
          onAnswer={(obstacleId, key) => call('answer', { obstacleId, answer: key })}
          onAnswered={(item) => setReview((list) => [...list, item])}
          onNextRound={nextRound}
          onFinish={finish}
        />
      </div>
    );
  }

  // ---------- Kết quả ----------
  if (phase === 'over' && final) {
    const r = final.result;
    const wrong = review.filter((a) => !a.correct && !a.missing);
    const me = board?.me;
    return (
      <div className="container game-page gm-page">
        {celebrate && (
          <Celebration
            title="Kỷ lục mới!"
            message="Bạn vừa lập kỷ lục mới trong Đường đua Khoa học."
            highlight={`${formatScore(r.score)} điểm`}
            actionLabel="Xem kết quả"
            onClose={() => setCelebrate(false)}
          />
        )}
        <div className="game-bar">
          <div className="game-bar-title">
            <span className="game-bar-topic">Kết quả lượt đua</span>
            <span className="game-bar-meta">Đường đua Khoa học</span>
          </div>
        </div>
        <div className="card gm-result">
          <div className="gm-result-hero">
            <GameCharacter id={characterId} mood={r.score > 0 ? 'happy' : 'sad'} size={108} />
            <div className="gm-result-copy">
              <h2 className="game-result-title">{resultTitle(final)}</h2>
              <p className="game-result-text">
                {r.answered
                  ? `Bạn trả lời đúng ${r.correct}/${r.answered} câu${r.roundsCleared > 0 ? ` và vượt qua ${r.roundsCleared} màn` : ''}.`
                  : 'Lượt này bạn chưa vượt chướng ngại vật nào.'}
              </p>
            </div>
            <div className="gm-result-score">
              <span className="gm-result-number">{formatScore(r.score)}</span>
              <span>điểm</span>
            </div>
          </div>
          <dl className="game-result-stats">
            <div><dt>Màn đã qua</dt><dd>{r.roundsCleared}</dd></div>
            <div><dt>Câu trả lời đúng</dt><dd className="is-correct">{`${r.correct}/${r.answered}`}</dd></div>
            <div><dt>Kỷ lục Đường đua</dt><dd>{formatScore(final.best)}</dd></div>
          </dl>
          {me && (
            <div className="notice is-info gm-result-note" role="status">
              <UiIcon name="trophy" size={18} />
              <div className="notice-body">
                {`Hạng ${me.rank} trên Bảng xếp hạng tổng hợp: ${formatScore(me.score)} điểm (Đường đua ${formatScore(me.raceScore)} + Đào vàng ${formatScore(me.goldScore)}).`}
                {' '}
                <Link to="/student/leaderboard">Xem bảng xếp hạng</Link>
              </div>
            </div>
          )}
          <LevelResults answers={statsToAnswers(r.stats)} />
          <div className="game-result-actions">
            <button type="button" className="btn secondary" onClick={backToLobby}>Về sảnh trò chơi</button>
            <button type="button" className="btn" onClick={startGame} disabled={busy}>
              <UiIcon name="refresh" size={16} /> {busy ? 'Đang chuẩn bị…' : 'Đua lượt mới'}
            </button>
          </div>
          {startError && <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{startError}</div></div>}
        </div>

        {wrong.length > 0 && (
          <div className="card">
            <div className="card-header">
              <h2>Xem lại các câu sai <span className="count-badge">{wrong.length}</span></h2>
            </div>
            <ol className="game-review">
              {wrong.map((a, i) => (
                <li key={`${a.question.id}-${i}`}>
                  <LevelBadge level={a.level} />
                  <div className="question-content" dangerouslySetInnerHTML={{ __html: renderMath(a.question.content) }} />
                  <ul className="qb-preview-options">
                    {a.question.options.map((o) => (
                      <li key={o.key} className={o.key === a.correctAnswer ? 'is-correct' : o.key === a.chosen ? 'is-wrong' : ''}>
                        <b>{o.key}.</b> <span className="qb-option-text" dangerouslySetInnerHTML={{ __html: renderMath(o.text) }} />
                        {o.key === a.chosen && <em className="game-review-tag">Bạn chọn</em>}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    );
  }

  // ---------- Sảnh ----------
  const playable = info ? info.playable : true;
  return (
    <div className="container game-page gm-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Trò chơi</h1>
          <p className="page-subtitle">Chọn trò chơi rồi trả lời đúng để ghi điểm</p>
        </div>
        <div className="header-actions">
          <Link to="/student/leaderboard" className="btn secondary"><UiIcon name="trophy" size={16} /> Bảng xếp hạng</Link>
          <Link to="/student/games/history" className="btn secondary"><UiIcon name="history" size={16} /> Lịch sử chơi</Link>
        </div>
      </div>

      <GameTabs />

      <div className="gm-lobby">
        <div className="gm-lobby-main">
          <div className="card gm-hero">
            <div className="gm-hero-art rc-hero-art"><RacePreview characterId={characterId} /></div>
            <div className="gm-hero-body">
              <h2 className="gm-hero-title">Đường đua Khoa học</h2>
              <p className="gm-hero-text">
                Nhân vật của bạn tự chạy về đích. Trên đường có chướng ngại vật to nhỏ theo 4 mức độ:
                trả lời đúng câu hỏi để nhảy qua và ghi điểm. Qua màn thì trời chuyển sáng, tối.
              </p>
              <dl className="gm-standing">
                <div><dt>Kỷ lục của bạn</dt><dd>{info?.best ? formatScore(info.best) : '–'}</dd></div>
                <div><dt>Hạng tổng hợp</dt><dd>{board?.me?.rank ? `#${board.me.rank}` : '–'}</dd></div>
                <div><dt>Số lượt đã chơi</dt><dd>{info ? info.plays : '–'}</dd></div>
              </dl>
              <div className="gm-pick">
                <span className="gm-pick-label">Nhân vật</span>
                <div className="gm-character-row" role="group" aria-label="Chọn nhân vật">
                  {CHARACTERS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`gm-character-btn${c.id === characterId ? ' is-selected' : ''}`}
                      aria-pressed={c.id === characterId}
                      title={c.name}
                      onClick={() => chooseCharacter(c.id)}
                      style={{ background: c.belly }}
                    >
                      <GameCharacter id={c.id} size={44} crop decorative />
                      <span className="visually-hidden">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              {infoError && <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{infoError}</div></div>}
              {info && !playable && (
                <div className="notice is-warning">
                  <UiIcon name="alert" size={18} />
                  <div className="notice-body">
                    Ngân hàng đề chưa có câu hỏi được phân mức độ (Nhận biết, Thông hiểu, Vận dụng, Vận dụng cao) nên chưa chơi được.
                    Nhờ giáo viên tải lên ngân hàng đề có ghi mức độ nhé.
                  </div>
                </div>
              )}
              {startError && <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{startError}</div></div>}
              <button type="button" className="btn btn-lg gm-start" disabled={busy || !playable} onClick={startGame}>
                <UiIcon name="play" size={18} /> {busy ? 'Đang chuẩn bị đường đua…' : 'Bắt đầu đua'}
              </button>
            </div>
          </div>

          <div className="card gm-rules">
            <div className="card-header"><h2>Thể lệ</h2></div>
            <ul className="gm-rule-items">
              {RACE_LEVEL_LIST.map((l, i) => {
                const n = info?.levelCounts ? info.levelCounts[l.id] || 0 : null;
                return (
                  <li key={l.id} className={n === 0 ? 'is-off' : undefined}>
                    <ObstacleIcon kind={SAMPLE_KINDS[i]} level={l.id} size={46} p={`rr${l.id}`} />
                    <span className="gm-rule-name">
                      <b>{SIZE_NAMES[i]}</b>
                      <LevelBadge level={l.id} />
                    </span>
                    <span className="gm-rule-points">{l.points} <small>điểm</small></span>
                    {n !== null && <span className="gm-rule-count">{n === 0 ? 'Chưa có câu hỏi' : `${n} câu hỏi`}</span>}
                  </li>
                );
              })}
            </ul>
            <ol className="gm-rule-steps">
              <li>Nhân vật tự chạy. Gặp chướng ngại vật thì dừng lại trả lời câu hỏi ở mức độ của chướng ngại vật đó: càng to thì câu càng khó, điểm càng cao.</li>
              <li>Câu hỏi lấy ngẫu nhiên từ mọi chủ đề trong ngân hàng đề của lớp. Có 10 loại chướng ngại vật: cọc tiêu, hàng rào, tảng đá, thùng gỗ, chồng sách, bình thí nghiệm, xương rồng, lốp xe, nam châm, thùng phuy.</li>
              <li>Trả lời đúng: nhảy qua và được cộng điểm. Trả lời sai: vấp ngã, không có điểm.</li>
              <li>Về đích mà đạt mục tiêu thì sang màn mới, trời chuyển sáng hoặc tối; chưa đạt thì lượt đua kết thúc. Mỗi màn có số chướng ngại vật từng mức như nhau với mọi bạn.</li>
              <li>Kỷ lục Đường đua cộng kỷ lục Đào vàng tri thức là điểm Tổng hợp trên Bảng xếp hạng.</li>
            </ol>
          </div>
        </div>

        <div className="card gm-board-card">
          <div className="card-header gm-board-head">
            <h2><UiIcon name="trophy" size={20} /> Bảng xếp hạng tổng hợp</h2>
          </div>
          {board && board.items.length > 0 ? (
            <GoldPodium entries={board.items.slice(0, 3)} meId={user?.id} />
          ) : (
            <p className="gm-board-foot">Chưa có ai ghi điểm. Hãy là người đầu tiên lên bục vinh danh!</p>
          )}
          <div className="rc-board-link">
            <Link to="/student/leaderboard" className="btn secondary">Xem bảng xếp hạng đầy đủ <UiIcon name="arrow-right" size={16} /></Link>
          </div>
        </div>
      </div>
    </div>
  );
}
