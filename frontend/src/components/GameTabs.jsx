import { NavLink } from 'react-router-dom';
import { ItemIcon } from './GoldMineArt';

// Chuyển giữa các trò chơi của học sinh (đầu trang Trò chơi).

function RaceIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
      <rect x="6" y="3" width="3" height="25" rx="1.5" fill="currentColor" />
      <path d="M9 4h15l-4 5.5 4 5.5H9z" fill="#e5484d" />
      <path d="M9 4h4v3.7H9zM17 4h4v3.7h-4zM13 7.7h4v3.6h-4zM9 11.3h4V15H9zM17 11.3h4V15h-4z" fill="#ffffff" />
    </svg>
  );
}

const GAMES = [
  { to: '/student/games', end: true, title: 'Đường đua Khoa học', desc: 'Vượt chướng ngại vật, trả lời đúng để về đích', icon: <RaceIcon /> },
  { to: '/student/games/dao-vang', title: 'Đào vàng tri thức', desc: 'Thả móc, trả lời đúng để mang kho báu về', icon: <ItemIcon kind="big-gold" size={34} /> },
];

export default function GameTabs() {
  return (
    <nav className="game-tabs" aria-label="Chọn trò chơi">
      {GAMES.map((g) => (
        <NavLink key={g.to} to={g.to} end={g.end} className={({ isActive }) => `game-tab${isActive ? ' is-active' : ''}`}>
          <span className="game-tab-icon">{g.icon}</span>
          <span className="game-tab-text">
            <b>{g.title}</b>
            <small>{g.desc}</small>
          </span>
        </NavLink>
      ))}
    </nav>
  );
}
