import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import UiIcon from '../components/UiIcon';
import GoldLeaderboard, { GameSwitch, PeriodSwitch } from '../components/GoldLeaderboard';

// Bảng xếp hạng chung của học sinh (mục riêng trên menu): Tổng hợp = kỷ lục
// Đường đua Khoa học + kỷ lục Đào vàng tri thức; hoặc xem riêng từng trò.
// Chỉ gồm các bạn cùng lớp (cùng giáo viên). Máy chủ: services/leaderboardService.js.

const NOTES = {
  all: 'Điểm Tổng hợp = kỷ lục Đường đua Khoa học + kỷ lục Đào vàng tri thức (điểm cao nhất 1 lượt của mỗi trò).',
  race: 'Kỷ lục Đường đua Khoa học: điểm cao nhất trong 1 lượt đua.',
  gold: 'Kỷ lục Đào vàng tri thức: điểm cao nhất trong 1 lượt đào.',
};

export default function StudentLeaderboardPage() {
  const { user } = useAuth();
  const [game, setGame] = useState('all');
  const [period, setPeriod] = useState('all');
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setError('');
    api.get('/student/leaderboard', { params: { game, period } })
      .then(({ data }) => { if (alive) setBoard(data); })
      .catch((err) => { if (alive) setError(err.response?.data?.message || 'Không tải được bảng xếp hạng'); });
    return () => { alive = false; };
  }, [game, period]);

  const me = board?.me;
  return (
    <div className="container gm-page lb-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Bảng xếp hạng</h1>
          <p className="page-subtitle">Cộng điểm cả hai trò chơi: Đường đua Khoa học và Đào vàng tri thức</p>
        </div>
        <div className="header-actions">
          <Link to="/student/games" className="btn secondary"><UiIcon name="play" size={16} /> Chơi Đường đua</Link>
          <Link to="/student/games/dao-vang" className="btn secondary"><UiIcon name="play" size={16} /> Chơi Đào vàng</Link>
        </div>
      </div>

      <GameSwitch value={game} onChange={setGame} />

      <div className="card lb-card">
        <div className="card-header gm-board-head">
          <p className="lb-note"><UiIcon name="trophy" size={18} /> {NOTES[game]}</p>
          <PeriodSwitch value={period} onChange={setPeriod} />
        </div>
        {me && (
          <dl className="gm-summary lb-me">
            <div><dt>Hạng của bạn</dt><dd>{`#${me.rank}`}</dd></div>
            <div><dt>{game === 'all' ? 'Điểm tổng hợp' : 'Kỷ lục'}</dt><dd>{me.score.toLocaleString('vi-VN')}</dd></div>
            {game === 'all' ? (
              <div><dt>Đường đua + Đào vàng</dt><dd className="lb-split">{`${me.raceScore.toLocaleString('vi-VN')} + ${me.goldScore.toLocaleString('vi-VN')}`}</dd></div>
            ) : (
              <div><dt>Số bạn có điểm</dt><dd>{board.total}</dd></div>
            )}
          </dl>
        )}
        {error ? (
          <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{error}</div></div>
        ) : !board ? (
          <div className="empty-state"><div className="empty-state-title">Đang tải…</div></div>
        ) : (
          <GoldLeaderboard
            items={board.items}
            me={board.me}
            meId={user?.id}
            game={game}
            emptyText={period === 'all' ? undefined : 'Chưa có ai ghi điểm trong thời gian này. Vào chơi ngay để giành hạng 1!'}
          />
        )}
        {board?.total > 0 && <p className="gm-board-foot">{`${board.total} bạn đã ghi điểm`}</p>}
      </div>
    </div>
  );
}
