import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import UiIcon from '../components/UiIcon';
import { EmptyBuddy } from '../components/Buddy';
import { GoldPodium, PeriodSwitch, PlayerAvatar } from '../components/GoldLeaderboard';
import { ItemIcon } from '../components/GoldMineArt';
import { formatScore } from '../utils/goldMine';
import { matchesSearch } from '../utils/searchText';

// Bảng xếp hạng trò chơi "Đào vàng tri thức" ở trang giáo viên: bục vinh danh
// 3 người đứng đầu + bảng đầy đủ mọi học sinh đã chơi (điểm cao nhất, màn cao
// nhất, số lượt, tỉ lệ trả lời đúng). Lọc theo thời gian, lớp, tên học sinh.

function formatDateTime(iso) {
  if (!iso) return '–';
  return new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

export default function TeacherLeaderboardPage() {
  const [period, setPeriod] = useState('all');
  const [className, setClassName] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    api.get('/teacher/games/gold/leaderboard', { params: { period, className: className || undefined } })
      .then(({ data: d }) => { if (alive) setData(d); })
      .catch((err) => { if (alive) setError(err.response?.data?.message || 'Không tải được bảng xếp hạng'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [period, className]);

  const items = data?.items || [];
  const ranked = items.filter((e) => e.rank);
  const rows = useMemo(
    () => items.filter((e) => matchesSearch(search, e.name, e.className || '')),
    [items, search],
  );

  return (
    <div className="container gm-teacher-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Bảng xếp hạng</h1>
          <p className="page-subtitle">Trò chơi Đào vàng tri thức: điểm cao nhất của mỗi học sinh</p>
        </div>
        <div className="header-actions">
          <Link to="/teacher/game-history" className="btn secondary">
            <UiIcon name="history" size={16} /> Lịch sử trò chơi
          </Link>
        </div>
      </div>

      <div className="card">
        <div className="card-header gm-board-head">
          <h2><UiIcon name="trophy" size={20} /> Bục vinh danh</h2>
          <div className="toolbar">
            <PeriodSwitch value={period} onChange={setPeriod} />
            <select aria-label="Lọc theo lớp" value={className} onChange={(e) => setClassName(e.target.value)}>
              <option value="">Tất cả lớp</option>
              {(data?.classes || []).map((c) => <option key={c} value={c}>Lớp {c}</option>)}
            </select>
          </div>
        </div>

        {error && <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{error}</div></div>}

        {!data && loading ? (
          <div className="empty-state"><div className="empty-state-title">Đang tải…</div></div>
        ) : data && (
          <>
            <dl className="gm-summary">
              <div><dt>Học sinh đã chơi</dt><dd>{data.summary.players}</dd></div>
              <div><dt>Tổng lượt chơi</dt><dd>{data.summary.plays}</dd></div>
              <div><dt>Điểm cao nhất</dt><dd>{formatScore(data.summary.topScore)}</dd></div>
            </dl>
            {ranked.length > 0 ? (
              <GoldPodium entries={ranked.slice(0, 3)} />
            ) : (
              <div className="empty-state">
                <EmptyBuddy />
                <div className="empty-state-title">Chưa có học sinh nào ghi điểm</div>
                <p className="empty-state-desc">
                  {period === 'all' && !className
                    ? 'Khi học sinh chơi Đào vàng tri thức trong mục Trò chơi, điểm cao nhất của các em sẽ hiện ở đây.'
                    : 'Thử chọn thời gian hoặc lớp khác.'}
                </p>
              </div>
            )}
          </>
        )}
      </div>

      {items.length > 0 && (
        <div className="card">
          <div className="card-header gm-board-head">
            <h2>Tất cả học sinh <span className="count-badge">{items.length}</span></h2>
            <div className="search-field">
              <UiIcon name="search" size={16} />
              <input
                type="search"
                placeholder="Tìm học sinh"
                aria-label="Tìm học sinh theo tên hoặc lớp"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                spellCheck={false}
                style={{ width: 220 }}
              />
            </div>
          </div>
          <div className="table-responsive">
            <table className="gm-board-table">
              <thead>
                <tr>
                  <th style={{ width: 70 }}>Hạng</th>
                  <th>Học sinh</th>
                  <th>Lớp</th>
                  <th style={{ textAlign: 'right' }}>Điểm cao nhất</th>
                  <th style={{ textAlign: 'center' }}>Màn</th>
                  <th style={{ textAlign: 'center' }}>Lượt chơi</th>
                  <th style={{ textAlign: 'center' }}>Trả lời đúng</th>
                  <th>Chơi gần nhất</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.studentId} className={e.rank && e.rank <= 3 ? `is-top is-top-${e.rank}` : undefined}>
                    <td>
                      {e.rank ? <span className={`gm-rank-chip is-${e.rank <= 3 ? e.rank : 'n'}`}>{e.rank}</span> : <span className="gm-muted">–</span>}
                    </td>
                    <td>
                      <div className="table-avatar-cell">
                        <PlayerAvatar entry={e} size={32} />
                        <Link to={`/teacher/students/${e.studentId}`} className="gm-board-link">{e.name}</Link>
                      </div>
                    </td>
                    <td>{e.className || '–'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <span className="gm-table-score">
                        <ItemIcon kind="gold" size={20} /> {e.rank ? formatScore(e.score) : 'Chưa có điểm'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>{e.round || '–'}</td>
                    <td style={{ textAlign: 'center' }}>{e.plays}</td>
                    <td style={{ textAlign: 'center' }}>
                      {e.answered ? `${e.correct}/${e.answered} (${Math.round((e.correct / e.answered) * 100)}%)` : '–'}
                    </td>
                    <td>{formatDateTime(e.lastPlayedAt)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={8} className="gm-muted" style={{ textAlign: 'center' }}>{`Không có học sinh nào khớp “${search}”.`}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
