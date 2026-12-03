import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import UiIcon from '../components/UiIcon';
import { BuddyAvatar, EmptyBuddy } from '../components/Buddy';
import { confirmDialog, toast } from '../components/Notify';
import { BulkBar, SelectAllCheckbox, useSelection } from '../components/BulkSelect';
import { formatScore } from '../utils/goldMine';
import { matchesSearch } from '../utils/searchText';

// Giáo viên xem và xoá lịch sử trò chơi của học sinh lớp mình: Đường đua Khoa
// học và Đào vàng tri thức (xoá Đào vàng thì điểm rời khỏi bảng xếp hạng).
// Xoá theo học sinh (chọn nhiều dòng, hoặc nút thùng rác ở từng dòng) hoặc xoá
// tất cả học sinh đang hiển thị. Máy chủ: controllers/teacherGameHistoryController.js.

const GAMES = [
  { id: 'all', label: 'Cả hai trò chơi' },
  { id: 'race', label: 'Đường đua Khoa học' },
  { id: 'gold', label: 'Đào vàng tri thức' },
];

function formatDateTime(iso) {
  if (!iso) return '–';
  return new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

export default function TeacherGameHistoryPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [game, setGame] = useState('all');
  const [className, setClassName] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const { data: d } = await api.get('/teacher/game-history');
      setData(d);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Không tải được lịch sử trò chơi');
    }
  }
  useEffect(() => { load(); }, []);

  const items = data?.items || [];
  const classes = useMemo(
    () => [...new Set(items.map((i) => i.className).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })),
    [items],
  );
  const rows = items.filter((i) => (game === 'race' ? i.race.plays > 0 : game === 'gold' ? i.gold.plays > 0 : true)
    && (!className || i.className === className)
    && matchesSearch(search, i.name, i.className || ''));
  const sel = useSelection(rows.map((r) => r.studentId));
  const gameLabel = GAMES.find((g) => g.id === game).label;

  async function remove(targetRows, scope) {
    const race = game === 'gold' ? 0 : targetRows.reduce((sum, r) => sum + r.race.plays, 0);
    const gold = game === 'race' ? 0 : targetRows.reduce((sum, r) => sum + r.gold.plays, 0);
    const parts = [
      race ? `${race} lượt Đường đua Khoa học` : null,
      gold ? `${gold} lượt Đào vàng tri thức (điểm rời khỏi bảng xếp hạng)` : null,
    ].filter(Boolean).join(' và ');
    const who = targetRows.length === 1 ? targetRows[0].name : `${targetRows.length} học sinh`;
    const ok = await confirmDialog({
      title: scope === 'all'
        ? `Xoá toàn bộ lịch sử chơi (${gameLabel}) của ${targetRows.length} học sinh?`
        : `Xoá lịch sử chơi (${gameLabel}) của ${who}?`,
      message: `${parts ? `Sẽ xoá ${parts}.` : 'Không có lượt chơi nào trong trò chơi này.'} Không thể hoàn tác.`,
      confirmText: 'Xoá lịch sử',
      cancelText: 'Huỷ',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const { data: res } = await api.post('/teacher/game-history/delete', {
        studentIds: targetRows.map((r) => r.studentId),
        game,
      });
      const total = res.removed.race + res.removed.gold;
      toast.success(`Đã xoá ${total} lượt chơi của ${res.students} học sinh.`);
      sel.clear();
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không xoá được lịch sử chơi');
    } finally {
      setBusy(false);
    }
  }

  const selectedRows = rows.filter((r) => sel.isSelected(r.studentId));

  return (
    <div className="container gh-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Lịch sử trò chơi</h1>
          <p className="page-subtitle">Xem và xoá lịch sử chơi Đường đua Khoa học, Đào vàng tri thức của học sinh lớp bạn</p>
        </div>
        <div className="header-actions">
          <Link to="/teacher/leaderboard" className="btn secondary">
            <UiIcon name="trophy" size={16} /> Bảng xếp hạng
          </Link>
        </div>
      </div>

      {error && <div className="notice is-danger"><UiIcon name="alert" size={18} /><div className="notice-body">{error}</div></div>}

      {!data && !error ? (
        <div className="card"><div className="empty-state"><div className="empty-state-title">Đang tải…</div></div></div>
      ) : data && (
        <div className="card">
          <dl className="gm-summary">
            <div><dt>Học sinh đã chơi</dt><dd>{data.totals.students}</dd></div>
            <div><dt>Lượt Đường đua Khoa học</dt><dd>{data.totals.race}</dd></div>
            <div><dt>Lượt Đào vàng tri thức</dt><dd>{data.totals.gold}</dd></div>
          </dl>

          <div className="gh-toolbar">
            <div className="segmented" role="group" aria-label="Chọn trò chơi">
              {GAMES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`segmented-btn${game === g.id ? ' is-active' : ''}`}
                  aria-pressed={game === g.id}
                  onClick={() => { setGame(g.id); sel.clear(); }}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div className="toolbar">
              <select aria-label="Lọc theo lớp" value={className} onChange={(e) => setClassName(e.target.value)}>
                <option value="">Tất cả lớp</option>
                {classes.map((c) => <option key={c} value={c}>Lớp {c}</option>)}
              </select>
              <div className="search-field">
                <UiIcon name="search" size={16} />
                <input
                  type="search"
                  placeholder="Tìm học sinh"
                  aria-label="Tìm học sinh theo tên hoặc lớp"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  spellCheck={false}
                  style={{ width: 200 }}
                />
              </div>
              <button
                type="button"
                className="btn sm secondary is-danger-outline"
                onClick={() => remove(rows, 'all')}
                disabled={busy || rows.length === 0}
                title="Xoá lịch sử chơi của tất cả học sinh đang hiển thị"
              >
                <UiIcon name="trash" size={15} /> Xoá tất cả
              </button>
            </div>
          </div>

          <BulkBar
            count={selectedRows.length}
            noun="học sinh"
            actionLabel="Xoá lịch sử đã chọn"
            onAction={() => remove(selectedRows, 'selected')}
            onClear={sel.clear}
            busy={busy}
          />

          {rows.length === 0 ? (
            <div className="empty-state">
              <EmptyBuddy />
              <div className="empty-state-title">{items.length === 0 ? 'Chưa có lịch sử chơi' : 'Không có học sinh phù hợp'}</div>
              <p className="empty-state-desc">
                {items.length === 0
                  ? 'Khi học sinh lớp bạn chơi Đường đua Khoa học hoặc Đào vàng tri thức, lịch sử chơi sẽ hiện ở đây.'
                  : 'Thử chọn trò chơi, lớp hoặc từ khoá khác.'}
              </p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="gh-table">
                <thead>
                  <tr>
                    <th className="check-col">
                      <SelectAllCheckbox total={rows.length} selected={selectedRows.length} onChange={sel.setAll} label="Chọn tất cả học sinh đang hiển thị" />
                    </th>
                    <th>Học sinh</th>
                    <th className={game === 'gold' ? 'is-off' : undefined}>Đường đua Khoa học</th>
                    <th className={game === 'race' ? 'is-off' : undefined}>Đào vàng tri thức</th>
                    <th>Chơi gần nhất</th>
                    <th style={{ textAlign: 'right' }}>Xoá</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.studentId} className={sel.isSelected(r.studentId) ? 'is-checked' : undefined}>
                      <td className="check-col">
                        <input
                          type="checkbox"
                          className="bulk-check"
                          checked={sel.isSelected(r.studentId)}
                          onChange={() => sel.toggle(r.studentId)}
                          aria-label={`Chọn ${r.name}`}
                        />
                      </td>
                      <td>
                        <Link to={`/teacher/students/${r.studentId}`} className="person-link">
                          <BuddyAvatar userId={r.studentId} size={32} />
                          <span className="gh-name">
                            <span className="person-name">{r.name}</span>
                            {r.className && <small>Lớp {r.className}</small>}
                          </span>
                        </Link>
                      </td>
                      <td className={game === 'gold' ? 'is-off' : undefined}>
                        {r.race.plays
                          ? <>{`${r.race.plays} lượt`} {r.race.bestScore > 0 && <small className="gh-best">{`cao nhất ${formatScore(r.race.bestScore)} điểm`}</small>}</>
                          : '–'}
                      </td>
                      <td className={game === 'race' ? 'is-off' : undefined}>
                        {r.gold.plays
                          ? <>{`${r.gold.plays} lượt`} <small className="gh-best">{`cao nhất ${formatScore(r.gold.bestScore)} điểm`}</small></>
                          : '–'}
                      </td>
                      <td className="text-muted-cell">{formatDateTime(r.lastPlayedAt)}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn is-danger"
                            onClick={() => remove([r], 'one')}
                            disabled={busy}
                            aria-label={`Xoá lịch sử chơi của ${r.name}`}
                            title="Xoá lịch sử chơi của học sinh này"
                          >
                            <UiIcon name="trash" size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
