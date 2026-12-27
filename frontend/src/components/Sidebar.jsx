import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import BrandMark from './BrandMark';
import { LanguageSwitch, ThemeSwitch } from './PreferenceSwitches';
import { APP_NAME, APP_TAGLINE } from '../config/brand';
import { BuddyAvatar } from './Buddy';

// Bộ icon nét (stroke) 24x24 dùng cho menu - thay cho emoji để giao diện
// đồng nhất trên mọi hệ điều hành.
const ICONS = {
  announcements: (
    <>
      <path d="M4 10.5v3a1 1 0 0 0 1 1h2.5L13 19V5L7.5 9.5H5a1 1 0 0 0-1 1Z" />
      <path d="M16.5 9a4.2 4.2 0 0 1 0 6" />
      <path d="M19.2 6.5a8 8 0 0 1 0 11" />
    </>
  ),
  students: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.7a3.5 3.5 0 0 1 0 6.6" />
      <path d="M18.2 14.3A6.5 6.5 0 0 1 21.5 20" />
    </>
  ),
  exams: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 3h6v2.5H9z" />
      <path d="M8.5 11h7M8.5 14.5h7M8.5 18h4" />
    </>
  ),
  teacherAccounts: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <circle cx="9" cy="10.5" r="2.4" />
      <path d="M5.4 16.5a3.7 3.7 0 0 1 7.2 0" />
      <path d="M14.5 9.5h4M14.5 13h3" />
    </>
  ),
  gameHistory: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 4.5v4h4" />
      <path d="M12 8v4.5l3 2" />
    </>
  ),
  analytics: (
    <>
      <path d="M3.5 3.5v17h17" />
      <path d="m7.5 15 3.5-4 3 2.5 5-6" />
    </>
  ),
  scores: (
    <>
      <path d="M3 20.5h18" />
      <rect x="5" y="11" width="3.2" height="7" rx="1" />
      <rect x="10.4" y="5" width="3.2" height="13" rx="1" />
      <rect x="15.8" y="13.5" width="3.2" height="4.5" rx="1" />
    </>
  ),
  ai: (
    <>
      <path d="M11 3.5l1.7 4.6 4.6 1.7-4.6 1.7L11 16.1l-1.7-4.6-4.6-1.7 4.6-1.7Z" />
      <path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z" />
    </>
  ),
  practice: (
    <>
      <path d="M4 20h4.2L19.3 8.9a2.6 2.6 0 0 0-3.7-3.7L4.5 16.3Z" />
      <path d="m14 6.8 3.7 3.7" />
    </>
  ),
  results: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" />
    </>
  ),
  roadmap: (
    <>
      <circle cx="6" cy="18.5" r="2.3" />
      <circle cx="18" cy="5.5" r="2.3" />
      <path d="M8.3 18.5H16a3.3 3.3 0 0 0 0-6.6H8a3.3 3.3 0 0 1 0-6.6h7.7" />
    </>
  ),
  bank: (
    <>
      <path d="M4 7.5 12 4l8 3.5-8 3.5Z" />
      <path d="M4 12l8 3.5 8-3.5" />
      <path d="M4 16.5 12 20l8-3.5" />
    </>
  ),
  game: (
    <>
      <rect x="2.5" y="7" width="19" height="11" rx="5.5" />
      <path d="M7.5 10.5v4M5.5 12.5h4" />
      <circle cx="15.5" cy="11.5" r="1" fill="currentColor" />
      <circle cx="18" cy="13.8" r="1" fill="currentColor" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5.5a4 4 0 0 1-8 0Z" />
      <path d="M8 6H5.2a2.8 2.8 0 0 0 3 3.6M16 6h2.8a2.8 2.8 0 0 1-3 3.6" />
      <path d="M12 13.5V17M8.5 20.5h7M9.5 17h5v3.5h-5z" />
    </>
  ),
  guide: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5Z" />
      <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5Z" />
      <path d="M7 8h1.5M7 11h1.5M15.5 8H17M15.5 11H17" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  logout: (
    <>
      <path d="M14.5 4H18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3.5" />
      <path d="m9.5 16.5-4.5-4.5 4.5-4.5" />
      <path d="M5 12h10.5" />
    </>
  ),
};

const GUIDE_URL = `${import.meta.env.BASE_URL}huong-dan-su-dung.html`;

function Icon({ name }) {
  return (
    <svg
      className="sidebar-icon"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name]}
    </svg>
  );
}

const TEACHER_MENU = [
  { to: '/announcements', icon: 'announcements', label: 'Thông tin chung' },
  { to: '/teacher', icon: 'students', label: 'Quản lý học sinh', end: true },
  // Chỉ tài khoản quản trị (giáo viên chính) thấy - xem backend/src/utils/teacherAdmin.js
  { to: '/teacher/accounts', icon: 'teacherAccounts', label: 'Tài khoản giáo viên', adminOnly: true },
  { to: '/teacher/exams', icon: 'exams', label: 'Quản lý bài tập' },
  { to: '/teacher/analytics', icon: 'analytics', label: 'Giám sát chất lượng' },
  { to: '/teacher/score-stats', icon: 'scores', label: 'Thống kê điểm số' },
  { to: '/teacher/question-banks', icon: 'bank', label: 'Ngân hàng đề' },
  { to: '/teacher/leaderboard', icon: 'trophy', label: 'Bảng xếp hạng' },
  { to: '/teacher/game-history', icon: 'gameHistory', label: 'Lịch sử trò chơi' },
  { to: '/teacher/ai-assistant', icon: 'ai', label: 'Trợ lý AI Gemini' },
];

const STUDENT_MENU = [
  { to: '/announcements', icon: 'announcements', label: 'Thông tin chung' },
  { to: '/student', icon: 'practice', label: 'Luyện đề', end: true },
  { to: '/student/weak-topics', icon: 'results', label: 'Kết quả của tôi' },
  { to: '/student/roadmaps', icon: 'roadmap', label: 'Lộ trình ôn tập', needsAi: true },
  { to: '/student/games', icon: 'game', label: 'Trò chơi' },
  { to: '/student/leaderboard', icon: 'trophy', label: 'Bảng xếp hạng' },
  { to: '/student/ai-assistant', icon: 'ai', label: 'Trợ lý AI - Chatbot' },
];

// Màn hình rộng: sidebar cố định bên trái. Màn hình hẹp (điện thoại, máy
// tính bảng dọc): thanh trên cùng có nút ☰, bấm vào thì sidebar trượt ra như
// một ngăn kéo từ bên trái (xem .mobile-topbar / .sidebar.is-open trong CSS).
export default function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Chuyển trang thì đóng menu.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Menu đang mở: khoá cuộn trang phía sau, phím Esc để đóng.
  useEffect(() => {
    if (!menuOpen) return undefined;
    document.body.classList.add('menu-open');
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('menu-open');
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  if (!user) return null;

  const closeMenu = () => setMenuOpen(false);

  const isTeacher = user.role === 'teacher';
  const menu = (isTeacher ? TEACHER_MENU : STUDENT_MENU)
    .filter((item) => !item.adminOnly || user.isAdmin)
    // Giáo viên tắt AI cho học sinh (trang Cài đặt): ẩn mục Lộ trình ôn tập, giữ chatbot.
    .filter((item) => !item.needsAi || user.studentAiEnabled !== false);

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  const avatarChar = user.name ? user.name.trim().charAt(0).toUpperCase() : 'U';

  return (
    <>
      <header className="mobile-topbar exam-hide no-print">
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Mở menu"
          aria-expanded={menuOpen}
          aria-controls="app-sidebar"
          onClick={() => setMenuOpen(true)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <div className="mobile-topbar-brand">
          <BrandMark size={30} />
          <span>{APP_NAME}</span>
        </div>
      </header>

      {menuOpen && <div className="sidebar-backdrop" onClick={closeMenu} aria-hidden="true" />}

    <aside id="app-sidebar" className={`sidebar${menuOpen ? ' is-open' : ''}`}>
      <div className="sidebar-brand">
        <BrandMark size={36} className="sidebar-logo" />
        <div className="sidebar-brand-copy">
          <div className="sidebar-brand-text">{APP_NAME}</div>
          <div className="sidebar-brand-sub">{APP_TAGLINE}</div>
        </div>
        <button type="button" className="sidebar-close" aria-label="Đóng menu" onClick={closeMenu}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Điều hướng chính">
        {menu.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
            onClick={closeMenu}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user-card">
          {isTeacher ? (
            <div className="user-avatar teacher" aria-hidden="true">
              {avatarChar}
            </div>
          ) : (
            <BuddyAvatar userId={user.id} size={40} />
          )}
          <div className="sidebar-user-info">
            <div className="sidebar-user-name" title={user.name}>{user.name}</div>
            <div className="sidebar-user-role">
              {isTeacher ? (user.isAdmin ? 'Giáo viên · Quản trị' : 'Giáo viên') : (user.className ? `Lớp ${user.className}` : 'Học sinh')}
            </div>
          </div>
        </div>

        <div className="sidebar-prefs">
          <ThemeSwitch label="Giao diện tối" withLabel className="sidebar-theme" />
          <div className="sidebar-lang">
            <span className="sidebar-lang-label" aria-hidden="true">Ngôn ngữ</span>
            <LanguageSwitch label="Tiếng Anh" />
          </div>
        </div>

        <div className="sidebar-actions">
          {/* Trang hướng dẫn sử dụng tĩnh (frontend/public/huong-dan-su-dung.html), mở tab mới */}
          <a
            href={GUIDE_URL}
            target="_blank"
            rel="noopener"
            className="sidebar-action sidebar-guide"
            title="Hướng dẫn sử dụng (mở tab mới)"
          >
            <Icon name="guide" />
            <span>Hướng dẫn sử dụng</span>
          </a>

          <NavLink
            to="/settings"
            className={({ isActive }) => `sidebar-action${isActive ? ' active' : ''}`}
            title="Cài đặt tài khoản"
            onClick={closeMenu}
          >
            <Icon name="settings" />
            <span>Cài đặt</span>
          </NavLink>

          <button type="button" className="sidebar-action logout-link" onClick={handleLogout} title="Đăng xuất">
            <Icon name="logout" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    </aside>
    </>
  );
}
