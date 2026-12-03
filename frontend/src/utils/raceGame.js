// Trò chơi "Đường đua Khoa học" theo màn: hằng số dùng chung cho giao diện.
// Điểm và mức độ phải khớp backend/src/services/questionPool.js + raceService.js.

export const RACE_SCENE = { width: 960, height: 420, ground: 376, runnerX: 230 };

// Chướng ngại vật càng to thì câu hỏi càng khó, điểm càng cao.
export const RACE_LEVELS = {
  nb: { id: 'nb', label: 'Nhận biết', short: 'NB', points: 5, scale: 0.55, color: '#12a06c' },
  th: { id: 'th', label: 'Thông hiểu', short: 'TH', points: 25, scale: 0.8, color: '#4f63f7' },
  vd: { id: 'vd', label: 'Vận dụng', short: 'VD', points: 100, scale: 1.1, color: '#e08a00' },
  vdc: { id: 'vdc', label: 'Vận dụng cao', short: 'VDC', points: 200, scale: 1.45, color: '#d9325a' },
};
export const RACE_LEVEL_LIST = ['nb', 'th', 'vd', 'vdc'].map((id) => RACE_LEVELS[id]);

export const OBSTACLES = {
  cone: 'Cọc tiêu',
  hurdle: 'Hàng rào',
  rock: 'Tảng đá',
  crate: 'Thùng gỗ',
  books: 'Chồng sách',
  flask: 'Bình thí nghiệm',
  cactus: 'Cây xương rồng',
  tires: 'Chồng lốp xe',
  magnet: 'Nam châm',
  barrel: 'Thùng phuy',
};

export const obstacleName = (kind) => OBSTACLES[kind] || 'Chướng ngại vật';
