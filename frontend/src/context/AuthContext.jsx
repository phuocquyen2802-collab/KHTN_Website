import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import { clearAllDrafts } from '../utils/uploadDrafts';

const AuthContext = createContext(null);

// Quản lý trạng thái đăng nhập toàn cục (user + token), lưu vào localStorage
// để giữ đăng nhập khi tải lại trang.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const stored = localStorage.getItem('user');
    return stored ? JSON.parse(stored) : null;
  });

  // Cập nhật một phần thông tin người dùng đang đăng nhập (VD bỏ cờ bắt buộc
  // đổi mật khẩu sau khi học sinh đổi xong) - giữ nguyên token, không phải đăng nhập lại.
  const updateUser = useCallback((changes) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...changes };
      localStorage.setItem('user', JSON.stringify(next));
      return next;
    });
  }, []);

  // Máy chủ báo học sinh phải đổi mật khẩu (services/api.js phát sự kiện này):
  // bật cờ để ProtectedRoute chuyển sang màn hình đổi mật khẩu.
  useEffect(() => {
    const onRequired = () => updateUser({ mustChangePassword: true });
    window.addEventListener('app:password-change-required', onRequired);
    return () => window.removeEventListener('app:password-change-required', onRequired);
  }, [updateUser]);

  // Mở lại trang khi đã đăng nhập từ trước: hỏi máy chủ cờ đổi mật khẩu, quyền
  // quản trị, họ tên và tài khoản mới nhất (VD vừa được đặt lại mật khẩu / đổi
  // tên, hoặc phiên đăng nhập có từ trước khi có các tính năng này).
  useEffect(() => {
    if (!localStorage.getItem('token')) return;
    api.get('/me')
      .then(({ data }) => updateUser({
        mustChangePassword: Boolean(data.mustChangePassword),
        isAdmin: Boolean(data.isAdmin),
        studentAiEnabled: data.studentAiEnabled !== false,
        name: data.name,
        email: data.email,
      }))
      .catch(() => {});
  }, [updateUser]);

  async function login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    clearAllDrafts();
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  }

  async function register(payload) {
    await api.post('/auth/register', payload);
  }

  async function logout() {
    try {
      await api.post('/chat/offline');
    } catch {
      // Bỏ qua nếu token đã hết hạn hoặc lỗi mạng
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    clearAllDrafts();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
