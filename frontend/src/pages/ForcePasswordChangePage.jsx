import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import AuthLayout, { AuthAlert, PasswordField } from '../components/AuthLayout';
import { BuddyAvatar, givenName } from '../components/Buddy';
import { launchConfetti } from '../utils/confetti';

// Học sinh đăng nhập bằng mật khẩu giáo viên cấp (tài khoản mới, nhập từ
// Excel hoặc vừa được đặt lại) phải đặt mật khẩu của riêng mình trước khi
// dùng website. Giáo viên đăng nhập bằng mật khẩu tạm do giáo viên quản trị
// cấp cũng vậy. Máy chủ chặn các chức năng khác cho tới khi đổi xong
// (backend/src/utils/passwordPolicy.js). Đổi xong vẫn giữ phiên đăng nhập.

const MIN_LENGTH = 6;
const REDIRECT_SECONDS = 5;

const TEXT = {
  vi: {
    title: 'Đặt mật khẩu của riêng em',
    hello: (name) => `Chào ${name}!`,
    intro: 'Mật khẩu em vừa dùng do giáo viên cấp. Để bảo vệ tài khoản, em hãy đặt một mật khẩu mới mà chỉ mình em biết.',
    newPassword: 'Mật khẩu mới',
    newPlaceholder: `Ít nhất ${MIN_LENGTH} ký tự`,
    confirm: 'Nhập lại mật khẩu mới',
    ruleLength: `Có ít nhất ${MIN_LENGTH} ký tự`,
    ruleMatch: 'Hai lần nhập giống nhau',
    ruleMet: 'đạt',
    ruleNotMet: 'chưa đạt',
    submit: 'Đổi mật khẩu',
    saving: 'Đang lưu…',
    tooShort: `Mật khẩu mới phải có ít nhất ${MIN_LENGTH} ký tự.`,
    mismatch: 'Hai lần nhập mật khẩu chưa giống nhau.',
    network: 'Không kết nối được máy chủ. Em thử lại nhé.',
    failed: 'Chưa đổi được mật khẩu. Em thử lại nhé.',
    logout: 'Đăng xuất',
    doneTitle: 'Đổi mật khẩu thành công!',
    doneText: 'Từ lần sau, em đăng nhập bằng mật khẩu mới. Bây giờ em không cần đăng nhập lại.',
    doneTip: 'Nhớ ghi mật khẩu ra chỗ an toàn và không cho bạn khác biết nhé.',
    goNow: 'Vào trang học ngay',
    countdown: (s) => `Tự chuyển sau ${s} giây…`,
    showPassword: 'Hiện mật khẩu',
    hidePassword: 'Ẩn mật khẩu',
  },
  viTeacher: {
    title: 'Đặt mật khẩu của riêng bạn',
    intro: 'Mật khẩu bạn vừa dùng là mật khẩu tạm do giáo viên quản trị cấp. Để bảo vệ tài khoản, hãy đặt một mật khẩu mới mà chỉ bạn biết.',
    network: 'Không kết nối được máy chủ. Bạn thử lại nhé.',
    failed: 'Chưa đổi được mật khẩu. Bạn thử lại nhé.',
    doneText: 'Từ lần sau, bạn đăng nhập bằng mật khẩu mới. Bây giờ bạn không cần đăng nhập lại.',
    doneTip: 'Hãy ghi mật khẩu ở nơi an toàn và không chia sẻ cho người khác.',
    goNow: 'Vào trang giáo viên',
  },
  enTeacher: {
    intro: 'The password you just used is a temporary one from the administrator. To keep your account safe, set a new password that only you know.',
    goNow: 'Go to the teacher page',
  },
  en: {
    title: 'Set your own password',
    hello: (name) => `Hi ${name}!`,
    intro: 'The password you just used was given by your teacher. To keep your account safe, set a new password that only you know.',
    newPassword: 'New password',
    newPlaceholder: `At least ${MIN_LENGTH} characters`,
    confirm: 'Repeat new password',
    ruleLength: `At least ${MIN_LENGTH} characters`,
    ruleMatch: 'Both entries match',
    ruleMet: 'done',
    ruleNotMet: 'not yet',
    submit: 'Change password',
    saving: 'Saving…',
    tooShort: `Your new password needs at least ${MIN_LENGTH} characters.`,
    mismatch: 'The two passwords do not match.',
    network: 'Cannot reach the server. Please try again.',
    failed: 'Could not change the password. Please try again.',
    logout: 'Log out',
    doneTitle: 'Password changed!',
    doneText: 'Next time, log in with your new password. You do not need to log in again now.',
    doneTip: 'Keep your password somewhere safe and do not share it.',
    goNow: 'Start learning',
    countdown: (s) => `Continuing in ${s} seconds…`,
    showPassword: 'Show password',
    hidePassword: 'Hide password',
  },
};

function Rule({ ok, label, t }) {
  return (
    <li className={`pwd-rule${ok ? ' is-ok' : ''}`}>
      <span className="pwd-rule-dot" aria-hidden="true">
        {ok ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        ) : null}
      </span>
      {label}
      <span className="visually-hidden"> ({ok ? t.ruleMet : t.ruleNotMet})</span>
    </li>
  );
}

export default function ForcePasswordChangePage() {
  const { user, updateUser, logout } = useAuth();
  const { lang } = usePreferences();
  const isTeacher = user?.role === 'teacher';
  const base = TEXT[lang] || TEXT.vi;
  // Giáo viên: lời nhắn xưng "bạn", mật khẩu tạm do quản trị viên cấp.
  const t = isTeacher ? { ...base, ...(lang === 'en' ? TEXT.enTeacher : TEXT.viTeacher) } : base;
  const home = isTeacher ? '/teacher' : '/student';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [countdown, setCountdown] = useState(REDIRECT_SECONDS);
  const canvasRef = useRef(null);

  // Đổi xong: pháo giấy + đếm ngược rồi tự vào trang học sinh.
  useEffect(() => {
    if (!done) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stop = reduce || !canvasRef.current ? () => {} : launchConfetti(canvasRef.current, { duration: 2600 });
    const timer = setInterval(() => setCountdown((s) => s - 1), 1000);
    return () => { clearInterval(timer); stop?.(); };
  }, [done]);
  useEffect(() => {
    if (done && countdown <= 0) navigate(home, { replace: true });
  }, [done, countdown, navigate, home]);

  if (!user) return <Navigate to="/login" replace />;
  if (!user.mustChangePassword && !done) {
    return <Navigate to={user.role === 'teacher' ? '/teacher' : '/student'} replace />;
  }

  const longEnough = password.length >= MIN_LENGTH;
  const matches = confirm.length > 0 && password === confirm;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!longEnough) { setError(t.tooShort); return; }
    if (password !== confirm) { setError(t.mismatch); return; }
    setSaving(true);
    setError('');
    try {
      await api.put('/me/password', { newPassword: password });
      setDone(true);
      // Giữ phiên đăng nhập, chỉ bỏ cờ bắt buộc đổi mật khẩu.
      updateUser({ mustChangePassword: false });
    } catch (err) {
      if (!err.response) setError(t.network);
      else setError(err.response.data?.message || t.failed);
    } finally {
      setSaving(false);
    }
  }

  const back = (
    <button type="button" className="auth-back text-btn" onClick={async () => { await logout(); navigate('/login', { replace: true }); }}>
      <span aria-hidden="true">←</span> {t.logout}
    </button>
  );

  if (done) {
    return (
      <AuthLayout back={null}>
        <canvas ref={canvasRef} className="pwd-confetti" aria-hidden="true" />
        <div className="auth-brand pwd-done">
          <span className="pwd-done-badge" aria-hidden="true">
            <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path className="pwd-done-check" d="m5.5 12.5 4 4 9-9.5" />
            </svg>
          </span>
          <h2>{t.doneTitle}</h2>
          <p className="auth-subtitle" role="status" aria-live="polite">{t.doneText}</p>
          <p className="pwd-done-tip">{t.doneTip}</p>
        </div>
        <button type="button" className="btn auth-submit" onClick={() => navigate(home, { replace: true })} autoFocus>
          {t.goNow}
        </button>
        <p className="pwd-countdown" aria-live="polite">{t.countdown(Math.max(countdown, 0))}</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout back={back}>
      <div className="auth-brand pwd-head">
        {isTeacher ? (
          <span className="user-avatar teacher pwd-teacher-avatar" aria-hidden="true">
            {String(user.name || '?').trim().charAt(0).toUpperCase()}
          </span>
        ) : (
          <BuddyAvatar userId={user.id} size={64} />
        )}
        <div>
          <p className="pwd-hello">{t.hello(givenName(user.name) || user.name)}</p>
          <h2>{t.title}</h2>
        </div>
      </div>
      <p className="auth-subtitle pwd-intro">{t.intro}</p>

      <form onSubmit={handleSubmit} noValidate>
        {/* Tên đăng nhập ẩn để trình duyệt lưu đúng mật khẩu mới cho tài khoản này */}
        <input type="text" name="username" autoComplete="username" value={user.email || ''} readOnly hidden />
        <div className="form-group">
          <label htmlFor="force-new-password">{t.newPassword}</label>
          <PasswordField
            id="force-new-password"
            placeholder={t.newPlaceholder}
            value={password}
            onChange={(e) => { setPassword(e.target.value); if (error) setError(''); }}
            autoComplete="new-password"
            minLength={MIN_LENGTH}
            autoFocus
            showLabel={t.showPassword}
            hideLabel={t.hidePassword}
          />
        </div>
        <div className="form-group">
          <label htmlFor="force-confirm-password">{t.confirm}</label>
          <PasswordField
            id="force-confirm-password"
            value={confirm}
            onChange={(e) => { setConfirm(e.target.value); if (error) setError(''); }}
            autoComplete="new-password"
            minLength={MIN_LENGTH}
            showLabel={t.showPassword}
            hideLabel={t.hidePassword}
          />
        </div>

        <ul className="pwd-rules">
          <Rule ok={longEnough} label={t.ruleLength} t={t} />
          <Rule ok={matches} label={t.ruleMatch} t={t} />
        </ul>

        {error && <AuthAlert>{error}</AuthAlert>}

        <button className="btn auth-submit" type="submit" disabled={saving}>
          {saving ? t.saving : t.submit}
        </button>
      </form>
    </AuthLayout>
  );
}
