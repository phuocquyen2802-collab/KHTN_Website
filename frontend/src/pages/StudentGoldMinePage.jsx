import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import UiIcon from '../components/UiIcon';
import GameTabs from '../components/GameTabs';
import GameCharacter, { CHARACTERS } from '../components/GameCharacters';
import GoldMineGame from '../components/GoldMineGame';
import GoldLeaderboard, { PeriodSwitch } from '../components/GoldLeaderboard';
import { GoldMinePreview, ItemIcon } from '../components/GoldMineArt';
import LevelBadge, { LevelResults } from '../components/LevelBadge';
import Celebration from '../components/Celebration';
import { toast } from '../components/Notify';
import { KIND_LIST, formatScore, statsToAnswers } from '../utils/goldMine';

// Trò chơi "Đào vàng tri thức" của học sinh: sảnh (thể lệ, chọn nhân vật,
// bảng xếp hạng) -> chơi từng màn (GoldMineGame) -> kết quả lượt đào.
// Câu hỏi lấy từ mọi chủ đề trong ngân hàng đề theo mức độ của vật móc được;
// máy chủ chấm và giữ điểm (services/goldMineService.js ở backend).

const CHARACTER_KEY = 'mi-game-character'; // dùng chung với Đường đua Khoa học
const ROUND_SECONDS = 60;

function loadCharacter() {
  try {
    const id = localStorage.getItem(CHARACTER_KEY);
    return CHARACTERS.some((c) => c.id === id) ? id : CHARACTERS[0].id;
  } catch {
    return CHARACTERS[0].id;
  }
}

const isSessionGone = (err) => err?.response?.data?.code === 'SESSION_GONE';

function resultTitle(final) {
  const r = final.result;
  if (final.isNewBest) return 'Kỷ lục mới!';
  if (r.roundsCleared >= 3) return 'Thợ đào cừ khôi!';
  if (r.roundsCleared >= 1) return 'Đào giỏi lắm!';
  return 'Cố lên nhé!';
}

function resultText(r) {
  if (!r.answered) return 'Lượt này bạn chưa móc được vật nào. Thử thả móc nhắm vào cục vàng nhé!';
  const rounds = r.roundsCleared > 0 ? ` và vượt qua ${r.roundsCleared} màn` : '';
  return `Bạn trả lời đúng ${r.correct}/${r.answered} câu${rounds}.`;
}

export default function StudentGoldMinePage() {
  const { user } = useAuth();
  const [info, setInfo] = useState(null);
  const [infoError, setInfoError] = useState('');
  const [board, setBoard] = useState(null);
  const [boardError, setBoardError] = useState('');
  const [period, setPeriod] = useState('all');
  const [characterId, setCharacterId] = useState(loadCharacter);

  const [phase, setPhase] = useState('lobby'); // lobby | play | over
  const [session, setSession] = useState(null); // { id, score, round }
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState('');
  const [final, setFinal] = useState(null);
  const [celebrate, setCelebrate] = useState(false);
  // Lượt đang chơi: rời trang giữa chừng thì báo máy chủ kết thúc (điểm vẫn giữ).
  const liveRef = useRef(null);
  const boardRef = useRef(null);

  const loadInfo = useCallback(() => {
    api.get('/student/games/gold')
      .then(({ data }) => { setInfo(data); setInfoError(''); })
      .catch((err) => setInfoError(err.response?.data?.message || 'Không tải được thông tin trò chơi'));
  }, []);

  const loadBoard = useCallback((p) => {
    setBoardError('');
    api.get('/student/games/gold/leaderboard', { params: { period: p } })
      .then(({ data }) => setBoard(data))
      .catch((err) => setBoardError(err.response?.data?.message || 'Không tải được bảng xếp hạng'));
  }, []);

  useEffect(() => { loadInfo(); }, [loadInfo]);
  useEffect(() => { loadBoard(period); }, [loadBoard, period]);

  useEffect(() => {
    const flush = () => {
      const id = liveRef.current;
      if (!id) return;
      liveRef.current = null;
      const token = localStorage.getItem('token');
      fetch(`${api.defaults.baseURL}/student/games/gold/${id}/finish`, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ reason: 'quit' }),
      }).catch(() => {});
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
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
    toast.warning('Lượt đào này đã kết thúc (có thể bạn vừa mở trò chơi ở tab khác). Bắt đầu lượt mới nhé.');
    backToLobby();
    loadInfo();
    loadBoard(period);
  }

  async function startGame() {
    setBusy(true);
    setStartError('');
    try {
      const { data } = await api.post('/student/games/gold/start', { characterId });
      liveRef.current = data.sessionId;
      setSession({ id: data.sessionId, score: data.score, round: data.round });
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

  async function grab(itemId) {
    try {
      const { data } = await api.post(`/student/games/gold/${session.id}/grab`, { itemId });
      return data;
    } catch (err) {
      if (isSessionGone(err)) sessionGone();
      throw err;
    }
  }

  async function answer(itemId, key) {
    try {
      const { data } = await api.post(`/student/games/gold/${session.id}/answer`, { itemId, answer: key });
      return data;
    } catch (err) {
      if (isSessionGone(err)) sessionGone();
      throw err;
    }
  }

  async function nextRound() {
    setBusy(true);
    try {
      const { data } = await api.post(`/student/games/gold/${session.id}/next`);
      setSession((s) => ({ ...s, score: data.score, round: data.round }));
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (isSessionGone(err)) sessionGone();
      else toast.error(err.response?.data?.message || 'Không mở được màn mới. Thử lại nhé.');
    } finally {
      setBusy(false);
    }
  }

  async function finish(reason) {
    setBusy(true);
    try {
      const { data } = await api.post(`/student/games/gold/${session.id}/finish`, { reason });
      liveRef.current = null;
      setFinal(data);
      setCelebrate(Boolean(data.isNewBest && data.result.score > 0));
      setPhase('over');
      window.scrollTo({ top: 0 });
      loadInfo();
      loadBoard(period);
    } catch (err) {
      if (isSessionGone(err)) sessionGone();
      else toast.error(err.response?.data?.message || 'Không lưu được kết quả. Thử lại nhé.');
    } finally {
      setBusy(false);
    }
  }

  const boardCard = (
    <div className="card gm-board-card" ref={boardRef}>
      <div className="card-header gm-board-head">
        <h2><UiIcon name="trophy" size={20} /> Bảng xếp hạng</h2>
        <PeriodSwitch value={period} onChange={setPeriod} />
      </div>
      {boardError ? (
        <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{boardError}</div></div>
      ) : !board ? (
        <div className="empty-state"><div className="empty-state-title">Đang tải…</div></div>
      ) : (
        <>
          <GoldLeaderboard
            items={board.items}
            me={board.me}
            meId={user?.id}
            emptyText={period === 'all' ? undefined : 'Chưa có ai ghi điểm trong thời gian này. Vào đào ngay để giành hạng 1!'}
          />
          <div className="rc-board-link">
            <Link to="/student/leaderboard" className="btn secondary">Bảng xếp hạng chung 2 trò <UiIcon name="arrow-right" size={16} /></Link>
          </div>
          {board.total > 0 && (
            <p className="gm-board-foot">
              {`${board.total} học sinh đã ghi điểm · Mỗi bạn tính lượt có điểm cao nhất`}
            </p>
          )}
        </>
      )}
    </div>
  );

  // ---------- Đang chơi ----------
  if (phase === 'play' && session) {
    return (
      <div className="container game-page gm-page is-playing">
        <div className="game-bar">
          <div className="game-bar-title">
            <span className="game-bar-topic">Đào vàng tri thức</span>
            <span className="game-bar-meta">Câu hỏi lấy ngẫu nhiên từ mọi chủ đề trong ngân hàng đề</span>
          </div>
        </div>
        <GoldMineGame
          key={`${session.id}-${session.round.number}`}
          round={session.round}
          score={session.score}
          characterId={characterId}
          busy={busy}
          onGrab={grab}
          onAnswer={answer}
          onNextRound={nextRound}
          onFinish={finish}
        />
      </div>
    );
  }

  // ---------- Kết quả lượt đào ----------
  if (phase === 'over' && final) {
    const r = final.result;
    const standing = final.standing || {};
    return (
      <div className="container game-page gm-page">
        {celebrate && (
          <Celebration
            title="Kỷ lục mới!"
            message={`Bạn vừa lập kỷ lục mới trong Đào vàng tri thức${standing.rank ? ` và đang đứng hạng ${standing.rank}` : ''}.`}
            highlight={`${formatScore(r.score)} điểm`}
            actionLabel="Xem bảng xếp hạng"
            onClose={() => {
              setCelebrate(false);
              boardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />
        )}
        <div className="game-bar">
          <div className="game-bar-title">
            <span className="game-bar-topic">Kết quả lượt đào</span>
            <span className="game-bar-meta">Đào vàng tri thức</span>
          </div>
        </div>

        <div className="gm-over-grid">
          <div className="card gm-result">
            <div className="gm-result-hero">
              <GameCharacter id={characterId} mood={r.score > 0 ? 'happy' : 'sad'} size={108} />
              <div className="gm-result-copy">
                <h2 className="game-result-title">{resultTitle(final)}</h2>
                <p className="game-result-text">{resultText(r)}</p>
              </div>
              <div className="gm-result-score">
                <span className="gm-result-number">{formatScore(r.score)}</span>
                <span>điểm</span>
              </div>
            </div>

            <dl className="game-result-stats">
              <div><dt>Màn đã qua</dt><dd>{r.roundsCleared}</dd></div>
              <div><dt>Câu trả lời đúng</dt><dd className="is-correct">{r.correct}/{r.answered}</dd></div>
              <div><dt>Hạng của bạn</dt><dd>{standing.rank ? `#${standing.rank}` : '–'}</dd></div>
            </dl>

            {final.isNewBest && r.score > 0 ? (
              <div className="notice is-success gm-result-note" role="status">
                <UiIcon name="trophy" size={18} />
                <div className="notice-body">Kỷ lục mới của bạn đã được ghi lên bảng xếp hạng.</div>
              </div>
            ) : standing.best ? (
              <div className="notice is-info gm-result-note" role="status">
                <UiIcon name="trophy" size={18} />
                <div className="notice-body">{`Kỷ lục của bạn vẫn là ${formatScore(standing.best.score)} điểm. Cố gắng vượt qua nhé!`}</div>
              </div>
            ) : null}

            <LevelResults answers={statsToAnswers(r.stats)} />

            <div className="game-result-actions">
              <button type="button" className="btn secondary" onClick={backToLobby}>
                Về sảnh trò chơi
              </button>
              <button type="button" className="btn" onClick={startGame} disabled={busy}>
                <UiIcon name="refresh" size={16} /> {busy ? 'Đang chuẩn bị…' : 'Đào lượt mới'}
              </button>
            </div>
            {startError && <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{startError}</div></div>}
          </div>
          {boardCard}
        </div>
      </div>
    );
  }

  // ---------- Sảnh ----------
  const standing = info?.standing;
  const playable = info ? info.playable : true;
  const seconds = info?.roundSeconds || ROUND_SECONDS;

  return (
    <div className="container game-page gm-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Trò chơi</h1>
          <p className="page-subtitle">Chọn trò chơi rồi trả lời đúng để ghi điểm</p>
        </div>
      </div>

      <GameTabs />

      <div className="gm-lobby">
        <div className="gm-lobby-main">
          <div className="card gm-hero">
            <div className="gm-hero-art">
              <GoldMinePreview characterId={characterId} />
            </div>
            <div className="gm-hero-body">
              <h2 className="gm-hero-title">Đào vàng tri thức</h2>
              <p className="gm-hero-text">
                Thả móc xuống bãi đào. Móc trúng vật nào, bạn trả lời 1 câu hỏi ở mức độ của vật đó.
                Trả lời đúng thì mang vật về và được cộng điểm!
              </p>

              <dl className="gm-standing">
                <div><dt>Điểm cao nhất</dt><dd>{standing?.best ? formatScore(standing.best.score) : '–'}</dd></div>
                <div><dt>Hạng của bạn</dt><dd>{standing?.rank ? `#${standing.rank}` : '–'}</dd></div>
                <div><dt>Số lượt đã chơi</dt><dd>{standing ? standing.plays : '–'}</dd></div>
              </dl>

              <div className="gm-pick">
                <span className="gm-pick-label">Nhân vật kéo tời</span>
                <div className="gm-character-row" role="group" aria-label="Chọn nhân vật kéo tời">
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
                <UiIcon name="play" size={18} /> {busy ? 'Đang chuẩn bị bãi đào…' : 'Bắt đầu đào'}
              </button>
            </div>
          </div>

          <div className="card gm-rules">
            <div className="card-header"><h2>Thể lệ</h2></div>
            <ul className="gm-rule-items">
              {KIND_LIST.map((k) => {
                const n = info?.levelCounts ? info.levelCounts[k.level] || 0 : null;
                return (
                  <li key={k.id} className={n === 0 ? 'is-off' : undefined}>
                    <ItemIcon kind={k.id} size={46} />
                    <span className="gm-rule-name">
                      <b>{k.label}</b>
                      <LevelBadge level={k.level} />
                    </span>
                    <span className="gm-rule-points">{k.points} <small>điểm</small></span>
                    {n !== null && (
                      <span className="gm-rule-count">{n === 0 ? 'Chưa có câu hỏi' : `${n} câu hỏi`}</span>
                    )}
                  </li>
                );
              })}
            </ul>
            <ol className="gm-rule-steps">
              <li>Móc tự đung đưa. Bấm <kbd>Space</kbd>, chạm vào bãi đào hoặc nút <b>Thả móc</b> để thả móc xuống.</li>
              <li>
                Móc trúng vật nào thì trả lời câu hỏi ở mức độ tương ứng, lấy ngẫu nhiên từ mọi chủ đề trong ngân hàng đề.
              </li>
              <li>Trả lời đúng: vật được kéo lên và cộng điểm (đá và vàng lớn nặng nên kéo lên chậm). Trả lời sai: vật vỡ, không có điểm.</li>
              <li>
                {`Mỗi màn có ${seconds} giây đào, đồng hồ dừng khi bạn đang trả lời. Hết giờ mà đạt mục tiêu thì sang màn mới, chưa đạt thì lượt đào kết thúc.`}
              </li>
              <li>Lượt có điểm cao nhất của bạn được ghi lên bảng xếp hạng.</li>
            </ol>
          </div>
        </div>

        {boardCard}
      </div>
    </div>
  );
}
