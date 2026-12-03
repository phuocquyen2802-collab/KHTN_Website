import GameCharacter, { CHARACTERS } from './GameCharacters';
import { buddyIdFor } from './Buddy';
import { PERIODS, formatScore } from '../utils/goldMine';

// Bảng xếp hạng trò chơi "Đào vàng tri thức" - dùng ở trang học sinh và giáo viên.
// Bục vinh danh 3 người đứng đầu theo kiểu: khối 3 (xanh dương) bên trái, khối 1
// (vàng, cao nhất) ở giữa, khối 2 (xanh lá) bên phải, đặt trên dải ruy băng đỏ.
// Thứ tự trong mã là 1-2-3 (trình đọc màn hình đọc đúng hạng), CSS `order`
// mới xếp lại thành 3-1-2 trên màn hình.

// Ảnh đại diện: nhân vật học sinh dùng ở lượt điểm cao nhất (hoặc bạn đồng hành).
export function PlayerAvatar({ entry, size = 40 }) {
  const id = entry?.characterId || buddyIdFor(entry?.studentId);
  const c = CHARACTERS.find((x) => x.id === id) || CHARACTERS[0];
  return (
    <span className="buddy-avatar gm-avatar" style={{ width: size, height: size, background: c.belly }} aria-hidden="true">
      <GameCharacter id={c.id} size={size + 6} crop decorative />
    </span>
  );
}

function Crown() {
  return (
    <svg className="gm-crown" width="40" height="28" viewBox="0 0 40 28" aria-hidden="true" focusable="false">
      <path d="M4 24 L2 6 L12 14 L20 2 L28 14 L38 6 L36 24 Z" fill="#ffd23f" stroke="#2d2440" strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="20" cy="17" r="3" fill="#e5484d" stroke="#2d2440" strokeWidth="1.6" />
      <path d="M6 24 H34" stroke="#2d2440" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

// Nét "bùng nổ" đỏ hai bên bục như hình vẽ tay.
function Bursts({ side }) {
  return (
    <svg className={`gm-podium-burst is-${side}`} width="54" height="46" viewBox="0 0 54 46" aria-hidden="true" focusable="false">
      <g stroke="#d9343f" strokeWidth="5" strokeLinecap="round">
        <path d="M30 34 L46 22" />
        <path d="M24 26 L32 6" />
        <path d="M34 42 L50 40" />
      </g>
    </svg>
  );
}

function Ribbon() {
  return (
    <svg className="gm-podium-ribbon" viewBox="0 0 420 70" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M40 26 L6 36 L20 46 L4 58 L44 52 Z" fill="#a82632" stroke="#2d2440" strokeWidth="3" strokeLinejoin="round" />
      <path d="M380 26 L414 36 L400 46 L416 58 L376 52 Z" fill="#a82632" stroke="#2d2440" strokeWidth="3" strokeLinejoin="round" />
      <path d="M34 20 Q210 4 386 20 L384 50 Q210 66 36 50 Z" fill="#d9343f" stroke="#2d2440" strokeWidth="3" strokeLinejoin="round" />
      <path d="M60 30 Q210 18 360 30" fill="none" stroke="#f07a7f" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}

const PLACES = [
  { place: 1, cls: 'is-first' },
  { place: 2, cls: 'is-second' },
  { place: 3, cls: 'is-third' },
];

export function GoldPodium({ entries, meId }) {
  return (
    <div className="gm-podium">
      <Bursts side="left" />
      <Bursts side="right" />
      <ol className="gm-podium-cols" aria-label="Ba người đứng đầu">
        {PLACES.map(({ place, cls }) => {
          const entry = entries[place - 1];
          const isMe = Boolean(entry && meId && entry.studentId === meId);
          return (
            <li key={place} className={`gm-podium-col ${cls}${entry ? '' : ' is-empty'}${isMe ? ' is-me' : ''}`}>
              <div className="gm-podium-player">
                {place === 1 && entry && <Crown />}
                {entry ? (
                  <PlayerAvatar entry={entry} size={place === 1 ? 62 : 50} />
                ) : (
                  <span className="gm-podium-empty-avatar" aria-hidden="true">?</span>
                )}
                <span className="gm-podium-name" title={entry?.name}>
                  <span className="visually-hidden">{`Hạng ${place}: `}</span>
                  {entry ? entry.name : 'Còn trống'}
                </span>
                {entry && (
                  <span className="gm-podium-score">
                    {formatScore(entry.score)} <small>điểm</small>
                  </span>
                )}
                {isMe && <span className="gm-me-tag">Bạn</span>}
              </div>
              <div className="gm-podium-block" aria-hidden="true">
                <span className="gm-podium-num">{place}</span>
              </div>
            </li>
          );
        })}
      </ol>
      <Ribbon />
    </div>
  );
}

// Dòng phụ: lớp + màn (1 trò) hoặc điểm từng trò (bảng Tổng hợp).
function detailOf(entry, game) {
  const parts = [entry.className ? `Lớp ${entry.className}` : null];
  if (game === 'all' && entry.raceScore !== undefined) {
    parts.push(`Đường đua ${formatScore(entry.raceScore)}`, `Đào vàng ${formatScore(entry.goldScore)}`);
  } else {
    const round = game === 'race' ? entry.raceRound : game === 'gold' ? entry.goldRound : entry.round;
    if (round) parts.push(`Màn ${round}`);
  }
  return parts.filter(Boolean).join(' · ');
}

function BoardRow({ entry, isMe, game }) {
  return (
    <li className={`gm-board-row${isMe ? ' is-me' : ''}`}>
      <span className="gm-board-rank">{entry.rank}</span>
      <PlayerAvatar entry={entry} size={36} />
      <span className="gm-board-name">
        <b>{entry.name}</b>
        {isMe && <span className="gm-me-tag">Bạn</span>}
        <small>{detailOf(entry, game)}</small>
      </span>
      <span className="gm-board-score">{formatScore(entry.score)} <small>điểm</small></span>
    </li>
  );
}

// items: đã xếp hạng (rank 1, 2, ...). me: dòng của học sinh đang xem (có thể ngoài top).
// game: 'gold' (mặc định, bảng Đào vàng cũ) | 'race' | 'all' (bảng Tổng hợp 2 trò).
export default function GoldLeaderboard({ items, me = null, meId = null, emptyText, game = 'gold' }) {
  const ranked = (items || []).filter((e) => e.rank);
  if (!ranked.length) {
    return (
      <div className="gm-board-empty">
        <GoldPodium entries={[]} />
        <p>{emptyText || 'Chưa có ai ghi điểm. Hãy là người đầu tiên lên bục vinh danh!'}</p>
      </div>
    );
  }
  const rest = ranked.slice(3);
  const meOutside = me && me.rank && !ranked.some((e) => e.studentId === me.studentId);
  return (
    <div className="gm-board">
      <GoldPodium entries={ranked.slice(0, 3)} meId={meId} />
      {(rest.length > 0 || meOutside) && (
        <ol className="gm-board-list" aria-label="Các hạng tiếp theo">
          {rest.map((e) => <BoardRow key={e.studentId} entry={e} isMe={e.studentId === meId} game={game} />)}
          {meOutside && <li className="gm-board-gap" aria-hidden="true">⋯</li>}
          {meOutside && <BoardRow entry={me} isMe game={game} />}
        </ol>
      )}
    </div>
  );
}

export const GAME_TABS = [
  { id: 'all', label: 'Tổng hợp' },
  { id: 'race', label: 'Đường đua Khoa học' },
  { id: 'gold', label: 'Đào vàng tri thức' },
];

// Chọn bảng: Tổng hợp (cộng kỷ lục 2 trò) / từng trò.
export function GameSwitch({ value, onChange }) {
  return (
    <div className="lb-tabs" role="tablist" aria-label="Chọn bảng xếp hạng">
      {GAME_TABS.map((g) => (
        <button
          key={g.id}
          type="button"
          role="tab"
          aria-selected={value === g.id}
          className={`lb-tab${value === g.id ? ' is-active' : ''}`}
          onClick={() => onChange(g.id)}
        >
          {g.label}
        </button>
      ))}
    </div>
  );
}

export function PeriodSwitch({ value, onChange, disabled = false }) {
  return (
    <div className="segmented gm-periods" role="group" aria-label="Thời gian xếp hạng">
      {PERIODS.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`segmented-btn${value === p.id ? ' is-active' : ''}`}
          aria-pressed={value === p.id}
          disabled={disabled}
          onClick={() => onChange(p.id)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}
