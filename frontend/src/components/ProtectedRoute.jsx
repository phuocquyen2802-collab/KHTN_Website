import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Layout from './Layout';

// Chặn truy cập nếu chưa đăng nhập hoặc sai role, đồng thời bọc nội dung
// trong Layout (sidebar trái) cho mọi trang đã đăng nhập.
// - Chưa đăng nhập: về trang giới thiệu "/" (từ đó bấm Đăng nhập).
// - Sai vai trò (VD học sinh mở link trang giáo viên): về trang của vai trò đó.
export default function ProtectedRoute({ role, children }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) return <Navigate to="/" replace />;
  // Còn dùng mật khẩu tạm (học sinh: giáo viên cấp; giáo viên: quản trị viên
  // cấp) thì phải đổi trước khi dùng website. Trừ trang học sinh đang làm bài:
  // để em nộp xong bài dở (máy chủ vẫn cho nộp), rồi mới chuyển.
  const doingExam = user.role === 'student' && location.pathname.startsWith('/student/exams/');
  if (user.mustChangePassword && !doingExam) {
    return <Navigate to="/doi-mat-khau" replace />;
  }
  if (role && user.role !== role) {
    return <Navigate to={user.role === 'teacher' ? '/teacher' : '/student'} replace />;
  }

  return <Layout>{children}</Layout>;
}
