import { useAuth } from '../context/AuthContext';

// Giáo viên có đang cho học sinh dùng AI không (công tắc ở trang Cài đặt của
// giáo viên). Áp dụng cho "Giải cùng AI" và lộ trình ôn tập AI, KHÔNG áp dụng cho
// chatbot. Học sinh: theo giáo viên của mình; giáo viên: công tắc của chính mình.
// Giá trị được cập nhật theo tín hiệu online mỗi 15 giây (ChatWidget).
export default function useStudentAi() {
  const { user } = useAuth();
  return user?.studentAiEnabled !== false;
}
