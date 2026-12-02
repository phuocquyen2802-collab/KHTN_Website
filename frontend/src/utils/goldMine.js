// Trò chơi "Đào vàng tri thức": hằng số dùng chung cho giao diện.
// Kích thước bãi đào, vị trí móc, điểm và mức độ của từng loại vật phải khớp
// backend/src/services/goldMineService.js (máy chủ tạo bãi đào và chấm điểm).

export const SCENE = { width: 960, height: 560, pivotX: 480, pivotY: 112 };

// speed: tốc độ kéo lên (đơn vị bãi đào / giây) - vật nặng kéo chậm.
export const KINDS = {
  rock: { id: 'rock', label: 'Đá', level: 'nb', points: 5, speed: 150 },
  gold: { id: 'gold', label: 'Vàng nhỏ', level: 'th', points: 25, speed: 300 },
  'big-gold': { id: 'big-gold', label: 'Vàng lớn', level: 'vd', points: 100, speed: 115 },
  diamond: { id: 'diamond', label: 'Kim cương', level: 'vdc', points: 200, speed: 430 },
};

export const KIND_LIST = ['rock', 'gold', 'big-gold', 'diamond'].map((id) => KINDS[id]);

export const PERIODS = [
  { id: 'week', label: 'Tuần này' },
  { id: 'month', label: 'Tháng này' },
  { id: 'all', label: 'Tất cả' },
];

export const formatScore = (n) => Number(n || 0).toLocaleString('vi-VN');

// Số ngẫu nhiên lặp lại được theo seed: mỗi cục đá / cục vàng luôn có đúng 1 hình.
export function seededRandom(seed) {
  let s = Math.abs(Math.floor(seed)) % 2147483646 + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Viền khép kín lồi lõm tự nhiên quanh tâm (0, 0), bán kính khoảng r.
export function blobPath(r, seed, bumps = 9, rough = 0.16, squash = 0.86) {
  const rand = seededRandom(seed);
  const pts = [];
  for (let i = 0; i < bumps; i += 1) {
    const a = (i / bumps) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const rr = r * (1 - rough + rand() * rough * 2);
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr * squash]);
  }
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const f = (n) => n.toFixed(1);
  const start = mid(pts[pts.length - 1], pts[0]);
  let d = `M${f(start[0])} ${f(start[1])}`;
  pts.forEach((p, i) => {
    const m = mid(p, pts[(i + 1) % pts.length]);
    d += ` Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`;
  });
  return `${d}Z`;
}

// Kết quả theo mức độ { nb: { correct, total }, ... } -> dạng danh sách câu
// trả lời mà LevelResults (components/LevelBadge.jsx) đang dùng.
export function statsToAnswers(stats) {
  const answers = [];
  Object.entries(stats || {}).forEach(([level, s]) => {
    for (let i = 0; i < (s?.total || 0); i += 1) answers.push({ level, isCorrect: i < (s.correct || 0) });
  });
  return answers;
}
