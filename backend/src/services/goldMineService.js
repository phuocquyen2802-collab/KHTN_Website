// Trò chơi "Đào vàng tri thức" (học sinh) và bảng xếp hạng.
//
// Bãi đào có 4 loại vật, mỗi loại ứng với 1 mức độ câu hỏi lấy ngẫu nhiên từ
// MỌI chủ đề trong ngân hàng đề (bank_questions):
//   đá = Nhận biết (5 điểm), vàng nhỏ = Thông hiểu (25 điểm),
//   vàng lớn = Vận dụng (100 điểm), kim cương = Vận dụng cao (200 điểm).
// Móc trúng vật nào thì trả lời 1 câu ở mức đó: đúng thì kéo vật lên và được
// điểm, sai thì vật vỡ. Mỗi màn có mục tiêu điểm (cộng dồn qua các màn): hết
// giờ mà đạt mục tiêu thì sang màn mới, không đạt thì kết thúc.
//
// Máy chủ giữ bãi đào và chấm từng câu (không gửi đáp án đúng trước khi học
// sinh trả lời), nên điểm trên bảng xếp hạng là điểm máy chủ tính.
// Dữ liệu: gold_sessions (lượt đang chơi, có bãi đào của màn hiện tại),
// gold_results (lượt đã xong, gọn nhẹ - dùng cho bảng xếp hạng).
const { v4: uuidv4 } = require('uuid');
const dataAccess = require('../models/dataAccess');
const { LEVEL_IDS, normalizeLevel } = require('../utils/questionLevel');
const { teacherIdOfStudent, ownBankIds } = require('../utils/teacherScope');

const SESSIONS = 'gold_sessions';
const RESULTS = 'gold_results';
const BANK_QUESTIONS = 'bank_questions';

// Kích thước bãi đào và vị trí móc - phải khớp frontend/src/utils/goldMine.js.
const SCENE = { width: 960, height: 560, pivotX: 480, pivotY: 112 };
// Thời gian đào mỗi màn (giây). Đồng hồ dừng khi học sinh đang trả lời câu hỏi.
const ROUND_SECONDS = 60;
// Lượt bỏ dở (đóng trang) quá chừng này giờ thì tự kết thúc, điểm vẫn được giữ.
const SESSION_TTL_HOURS = 6;
// Mã nhân vật do giao diện gửi lên (frontend/src/components/GameCharacters.jsx).
const CHARACTER_RE = /^[a-z0-9-]{1,32}$/;
const ENDED_BY = ['timeout', 'cleared', 'quit', 'expired', 'replaced'];

// r: bán kính (nhỏ nhất, lớn nhất); y: độ sâu đặt vật (vật quý nằm sâu hơn).
const KINDS = {
  rock: { level: 'nb', points: 5, r: [22, 30], y: [205, 520] },
  gold: { level: 'th', points: 25, r: [15, 19], y: [215, 470] },
  'big-gold': { level: 'vd', points: 100, r: [34, 41], y: [300, 512] },
  diamond: { level: 'vdc', points: 200, r: [13, 15], y: [390, 528] },
};
// Đặt vật to và vật hiếm trước để chắc chắn còn chỗ.
const PLACE_ORDER = ['big-gold', 'diamond', 'rock', 'gold'];
// Vật phải nằm trong góc đung đưa của móc (móc đưa tới 70° mỗi bên).
const MAX_REACH_TAN = Math.tan((64 * Math.PI) / 180);

class GameError extends Error {
  constructor(status, message, code = undefined) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const iso = (t) => new Date(t).toISOString();
const lastActive = (s) => Date.parse(s.lastActivityAt || s.startedAt) || 0;
const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);

function emptyStats() {
  return Object.fromEntries(LEVEL_IDS.map((l) => [l, { correct: 0, total: 0 }]));
}

// ---------- Câu hỏi ----------

// Câu hỏi chơi được của mọi chủ đề trong ngân hàng đề của giáo viên phụ
// trách học sinh, gom theo mức độ (bỏ câu chưa phân mức).
function questionsByLevel(teacherId) {
  const pool = Object.fromEntries(LEVEL_IDS.map((l) => [l, []]));
  const banks = teacherId ? ownBankIds(teacherId) : new Set();
  dataAccess.findAll(BANK_QUESTIONS).forEach((q) => {
    if (!banks.has(q.bankId)) return;
    const level = normalizeLevel(q.level);
    if (level && Array.isArray(q.options) && q.options.length >= 2 && q.correctAnswer) pool[level].push(q);
  });
  return pool;
}

function levelCounts(teacherId) {
  const pool = questionsByLevel(teacherId);
  return Object.fromEntries(LEVEL_IDS.map((l) => [l, pool[l].length]));
}

// Câu chưa ra trong lượt này; ra hết rồi thì cho lặp lại từ đầu.
function pickQuestion(session, level) {
  const pool = questionsByLevel(teacherIdOfStudent(session.studentId))[level] || [];
  if (!pool.length) return null;
  const used = new Set(session.used[level] || []);
  let fresh = pool.filter((q) => !used.has(q.id));
  if (!fresh.length) {
    session.used[level] = [];
    fresh = pool;
  }
  return fresh[Math.floor(Math.random() * fresh.length)];
}

// ---------- Bãi đào ----------

function roundCounts(round) {
  return {
    rock: round <= 2 ? 4 : 3,
    gold: 3,
    'big-gold': round <= 2 ? 2 : 3,
    diamond: Math.min(3, 1 + Math.floor(round / 2)),
  };
}

// Mục tiêu tăng dần: màn 1 cần khoảng 30% tổng điểm bãi đào, mỗi màn sau thêm 4%.
const targetFactor = (round) => Math.min(0.5, 0.3 + 0.04 * (round - 1));

function placeItems(counts) {
  const placed = [];
  PLACE_ORDER.forEach((kind) => {
    const spec = KINDS[kind];
    for (let n = 0; n < (counts[kind] || 0); n += 1) {
      for (let attempt = 0; attempt < 400; attempt += 1) {
        const r = spec.r[0] + Math.random() * (spec.r[1] - spec.r[0]);
        const y = spec.y[0] + Math.random() * (spec.y[1] - spec.y[0]);
        const maxDx = Math.min((y - SCENE.pivotY) * MAX_REACH_TAN, SCENE.width / 2 - r - 14);
        const x = SCENE.pivotX + (Math.random() * 2 - 1) * maxDx;
        const clear = placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + 16);
        if (clear) {
          placed.push({ kind, x: Math.round(x), y: Math.round(y), r: Math.round(r) });
          break;
        }
      }
    }
  });
  return placed;
}

// Bãi đào của 1 màn: chỉ có loại vật mà ngân hàng đề có câu hỏi ở mức tương ứng.
function buildRound(round, counts) {
  const wanted = roundCounts(round);
  Object.keys(wanted).forEach((kind) => {
    if (!counts[KINDS[kind].level]) wanted[kind] = 0;
  });
  const items = placeItems(wanted).map((p, i) => ({
    id: `r${round}-${i + 1}`,
    kind: p.kind,
    level: KINDS[p.kind].level,
    points: KINDS[p.kind].points,
    x: p.x,
    y: p.y,
    r: p.r,
    seed: Math.floor(Math.random() * 1e6),
    state: 'field', // field | grabbed (đã mở câu hỏi) | won | lost
    questionId: null,
  }));
  const value = items.reduce((sum, it) => sum + it.points, 0);
  return { items, increment: round5(value * targetFactor(round)) };
}

const publicItem = (it) => ({
  id: it.id, kind: it.kind, level: it.level, points: it.points, x: it.x, y: it.y, r: it.r, seed: it.seed,
});

function roundView(session) {
  return {
    number: session.round,
    target: session.target,
    seconds: ROUND_SECONDS,
    items: session.items.filter((it) => it.state === 'field' || it.state === 'grabbed').map(publicItem),
  };
}

// ---------- Lượt chơi ----------

function toResult(session, endedBy, t) {
  return {
    id: session.id,
    studentId: session.studentId,
    characterId: session.characterId || null,
    score: session.score,
    round: session.round,
    // Màn đang chơi cũng tính là đã qua nếu điểm đã đạt mục tiêu.
    roundsCleared: session.score >= session.target ? session.round : session.round - 1,
    answered: session.answered,
    correct: session.correct,
    stats: session.stats,
    startedAt: session.startedAt,
    finishedAt: iso(t),
    durationSeconds: Math.max(0, Math.round((t - Date.parse(session.startedAt)) / 1000)),
    endedBy: ENDED_BY.includes(endedBy) ? endedBy : 'quit',
  };
}

// Chuyển lượt đang chơi sang kết quả (bỏ qua lượt chưa trả lời câu nào).
function closeSession(session, endedBy, t) {
  const result = toResult(session, endedBy, t);
  if (result.answered > 0) dataAccess.insert(RESULTS, result);
  dataAccess.removeById(SESSIONS, session.id);
  return result;
}

// Kết thúc các lượt bỏ dở quá lâu của mọi người, và mọi lượt đang dở của học
// sinh này (bắt đầu lượt mới thì lượt cũ dừng lại, điểm đã có vẫn được giữ).
function closeStale(t, studentId) {
  const cutoff = t - SESSION_TTL_HOURS * 60 * 60 * 1000;
  dataAccess.findAll(SESSIONS)
    .filter((s) => lastActive(s) < cutoff || s.studentId === studentId)
    .forEach((s) => closeSession(s, s.studentId === studentId && lastActive(s) >= cutoff ? 'replaced' : 'expired', t));
}

function getSession(sessionId, studentId) {
  const session = dataAccess.findById(SESSIONS, String(sessionId || ''));
  if (!session || session.studentId !== studentId) {
    throw new GameError(404, 'Lượt chơi này đã kết thúc. Bắt đầu lượt mới nhé.', 'SESSION_GONE');
  }
  return session;
}

function startSession(studentId, characterId) {
  const t = Date.now();
  closeStale(t, studentId);
  const counts = levelCounts(teacherIdOfStudent(studentId));
  const { items, increment } = buildRound(1, counts);
  if (!items.length) {
    throw new GameError(400, 'Ngân hàng đề chưa có câu hỏi nào được phân mức độ (Nhận biết, Thông hiểu, Vận dụng, Vận dụng cao). Nhờ giáo viên tải lên ngân hàng đề có ghi mức độ nhé.');
  }
  const session = {
    id: `gm-${uuidv4()}`,
    studentId,
    characterId: CHARACTER_RE.test(String(characterId || '')) ? characterId : null,
    round: 1,
    target: increment,
    score: 0,
    items,
    used: Object.fromEntries(LEVEL_IDS.map((l) => [l, []])),
    answered: 0,
    correct: 0,
    stats: emptyStats(),
    startedAt: iso(t),
    lastActivityAt: iso(t),
    roundStartedAt: iso(t),
  };
  dataAccess.insert(SESSIONS, session);
  return { sessionId: session.id, score: 0, round: roundView(session) };
}

// Móc trúng 1 vật: gửi câu hỏi (không kèm đáp án đúng) ở mức độ của vật đó.
function grabItem(sessionId, studentId, itemId) {
  const session = getSession(sessionId, studentId);
  const item = session.items.find((it) => it.id === itemId);
  if (!item) throw new GameError(404, 'Không tìm thấy vật này trong bãi đào');
  if (item.state === 'won' || item.state === 'lost') throw new GameError(409, 'Vật này đã được đào rồi');

  let question = item.questionId ? dataAccess.findById(BANK_QUESTIONS, item.questionId) : null;
  if (!question) {
    question = pickQuestion(session, item.level);
    if (!question) throw new GameError(409, 'Ngân hàng đề không còn câu hỏi ở mức độ này');
    item.questionId = question.id;
    item.state = 'grabbed';
    session.used[item.level] = [...(session.used[item.level] || []), question.id];
    dataAccess.updateById(SESSIONS, session.id, {
      items: session.items, used: session.used, lastActivityAt: iso(Date.now()),
    });
  }
  return {
    itemId: item.id,
    kind: item.kind,
    level: item.level,
    points: item.points,
    question: { id: question.id, content: question.content, options: question.options },
  };
}

// Chấm câu trả lời cho vật đang móc. Mỗi vật chỉ chấm 1 lần.
function answerItem(sessionId, studentId, itemId, answer) {
  const session = getSession(sessionId, studentId);
  const item = session.items.find((it) => it.id === itemId);
  if (!item) throw new GameError(404, 'Không tìm thấy vật này trong bãi đào');
  if (item.state === 'won' || item.state === 'lost') {
    return {
      correct: item.state === 'won',
      correctAnswer: item.correctAnswer || null,
      points: item.state === 'won' ? item.points : 0,
      score: session.score,
      target: session.target,
    };
  }
  if (item.state !== 'grabbed') throw new GameError(409, 'Hãy thả móc trúng vật này trước');

  const question = dataAccess.findById(BANK_QUESTIONS, item.questionId);
  const chosen = typeof answer === 'string' && answer ? answer.slice(0, 8) : null;
  const correct = Boolean(question) && chosen !== null && chosen === question.correctAnswer;
  item.state = correct ? 'won' : 'lost';
  item.chosen = chosen;
  item.correctAnswer = question ? question.correctAnswer : null;

  const changes = { items: session.items, lastActivityAt: iso(Date.now()) };
  // Câu hỏi bị giáo viên xoá giữa lúc chơi: vật biến mất, không tính câu này.
  if (question) {
    const stats = session.stats || emptyStats();
    stats[item.level] = stats[item.level] || { correct: 0, total: 0 };
    stats[item.level].total += 1;
    if (correct) stats[item.level].correct += 1;
    Object.assign(changes, {
      answered: session.answered + 1,
      correct: session.correct + (correct ? 1 : 0),
      score: session.score + (correct ? item.points : 0),
      stats,
    });
  }
  const updated = dataAccess.updateById(SESSIONS, session.id, changes);
  return {
    correct,
    correctAnswer: item.correctAnswer,
    points: correct ? item.points : 0,
    score: updated.score,
    target: updated.target,
    missing: !question || undefined,
  };
}

// Sang màn mới (điểm phải đạt mục tiêu của màn hiện tại).
function nextRound(sessionId, studentId) {
  const session = getSession(sessionId, studentId);
  if (session.score < session.target) throw new GameError(400, 'Chưa đạt mục tiêu của màn này');
  const round = session.round + 1;
  const { items, increment } = buildRound(round, levelCounts(teacherIdOfStudent(studentId)));
  if (!items.length) throw new GameError(409, 'Ngân hàng đề không còn câu hỏi để tạo bãi đào mới');
  const t = Date.now();
  const updated = dataAccess.updateById(SESSIONS, session.id, {
    round,
    target: session.target + increment,
    items,
    roundStartedAt: iso(t),
    lastActivityAt: iso(t),
  });
  return { score: updated.score, round: roundView(updated) };
}

// ---------- Bảng xếp hạng ----------

// Mốc đầu tuần (thứ Hai) / đầu tháng theo giờ Việt Nam (UTC+7).
const VN_OFFSET = 7 * 60 * 60 * 1000;
function periodStart(period, t = Date.now()) {
  if (period !== 'week' && period !== 'month') return 0;
  const local = new Date(t + VN_OFFSET);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const start = period === 'month'
    ? Date.UTC(y, m, 1)
    : Date.UTC(y, m, local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
  return start - VN_OFFSET;
}

const normalizePeriod = (p) => (p === 'week' || p === 'month' ? p : 'all');

// Mọi lượt chơi: đã xong + đang chơi (điểm đang có cũng được tính).
function allPlays() {
  const t = Date.now();
  const live = dataAccess.findAll(SESSIONS)
    .filter((s) => s.answered > 0)
    .map((s) => ({ ...toResult(s, 'quit', lastActive(s) || t), live: true }));
  return [...dataAccess.findAll(RESULTS), ...live];
}

// Mỗi học sinh 1 dòng với điểm cao nhất. Bằng điểm thì ai đạt trước xếp trên.
// Học sinh đã chơi mà chưa có điểm thì không có hạng (rank null, xếp cuối).
// Chỉ xếp hạng học sinh cùng 1 giáo viên (mỗi giáo viên 1 lớp riêng).
function computeBoard({ period = 'all', className = null, teacherId } = {}) {
  const since = periodStart(period);
  const students = new Map(dataAccess.findMany('users', (u) => u.role === 'student' && u.teacherId === teacherId)
    .map((u) => [u.id, u]));
  const byStudent = new Map();
  allPlays().forEach((p) => {
    const at = Date.parse(p.finishedAt) || 0;
    if (since && at < since) return;
    const user = students.get(p.studentId);
    if (!user) return;
    if (className && (user.className || '') !== className) return;
    let entry = byStudent.get(user.id);
    if (!entry) {
      entry = {
        studentId: user.id, name: user.name, className: user.className || null,
        plays: 0, answered: 0, correct: 0, lastPlayedAt: 0, best: null,
      };
      byStudent.set(user.id, entry);
    }
    entry.plays += 1;
    entry.answered += p.answered || 0;
    entry.correct += p.correct || 0;
    entry.lastPlayedAt = Math.max(entry.lastPlayedAt, at);
    if (p.score > 0 && (!entry.best || p.score > entry.best.score || (p.score === entry.best.score && at < entry.best.at))) {
      entry.best = { score: p.score, round: p.round, at, characterId: p.characterId || null };
    }
  });

  const ranked = [...byStudent.values()].filter((e) => e.best)
    .sort((a, b) => b.best.score - a.best.score || a.best.at - b.best.at);
  const unranked = [...byStudent.values()].filter((e) => !e.best)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'));
  return [...ranked, ...unranked].map((e, i) => ({
    rank: e.best ? i + 1 : null,
    studentId: e.studentId,
    name: e.name,
    className: e.className,
    score: e.best ? e.best.score : 0,
    round: e.best ? e.best.round : null,
    characterId: e.best ? e.best.characterId : null,
    achievedAt: e.best ? iso(e.best.at) : null,
    plays: e.plays,
    answered: e.answered,
    correct: e.correct,
    lastPlayedAt: e.lastPlayedAt ? iso(e.lastPlayedAt) : null,
  }));
}

const publicEntry = (e) => ({
  rank: e.rank, studentId: e.studentId, name: e.name, className: e.className,
  score: e.score, round: e.round, characterId: e.characterId, achievedAt: e.achievedAt,
});

// Học sinh xem: 10 người đứng đầu + dòng của chính mình (nếu ngoài top 10).
function studentBoard(studentId, period) {
  const p = normalizePeriod(period);
  const board = computeBoard({ period: p, teacherId: teacherIdOfStudent(studentId) }).filter((e) => e.rank);
  const mine = board.find((e) => e.studentId === studentId);
  return {
    period: p,
    total: board.length,
    items: board.slice(0, 10).map(publicEntry),
    me: mine ? publicEntry(mine) : null,
  };
}

// Giáo viên xem: tất cả học sinh của mình đã chơi, lọc theo lớp.
function teacherBoard(teacherId, period, className) {
  const p = normalizePeriod(period);
  const cls = String(className || '').trim() || null;
  const items = computeBoard({ period: p, className: cls, teacherId });
  const classes = [...new Set(dataAccess.findMany('users', (u) => u.role === 'student' && u.teacherId === teacherId)
    .map((u) => u.className).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  return {
    period: p,
    className: cls,
    classes,
    items,
    summary: {
      players: items.length,
      plays: items.reduce((sum, e) => sum + e.plays, 0),
      topScore: items.length ? items[0].score : 0,
    },
  };
}

function standingOf(studentId) {
  const board = computeBoard({ teacherId: teacherIdOfStudent(studentId) });
  const entry = board.find((e) => e.studentId === studentId);
  return {
    rank: entry ? entry.rank : null,
    best: entry && entry.rank ? { score: entry.score, round: entry.round, at: entry.achievedAt } : null,
    plays: entry ? entry.plays : 0,
    totalPlayers: board.filter((e) => e.rank).length,
  };
}

// Điểm cao nhất của học sinh ở các lượt khác (không tính lượt excludeId).
function previousBest(studentId, excludeId) {
  return allPlays()
    .filter((p) => p.studentId === studentId && p.id !== excludeId)
    .reduce((best, p) => Math.max(best, p.score || 0), 0);
}

// Kết thúc lượt chơi (hết giờ chưa đạt mục tiêu, học sinh bấm Kết thúc, rời trang).
function finishSession(sessionId, studentId, endedBy) {
  const session = dataAccess.findById(SESSIONS, String(sessionId || ''));
  let result;
  let isNewBest = false;
  if (session && session.studentId === studentId) {
    const before = previousBest(studentId, session.id);
    result = closeSession(session, endedBy, Date.now());
    isNewBest = result.score > 0 && result.score > before;
  } else {
    // Gọi lại lần 2 (mạng chập chờn): trả kết quả đã lưu.
    result = dataAccess.findById(RESULTS, String(sessionId || ''));
    if (!result || result.studentId !== studentId) throw new GameError(404, 'Không tìm thấy lượt chơi');
  }
  return {
    result: {
      id: result.id,
      score: result.score,
      round: result.round,
      roundsCleared: result.roundsCleared,
      answered: result.answered,
      correct: result.correct,
      stats: result.stats,
      durationSeconds: result.durationSeconds,
      endedBy: result.endedBy,
    },
    isNewBest,
    standing: standingOf(studentId),
  };
}

// Thông tin trang sảnh trò chơi của học sinh.
function lobbyInfo(studentId) {
  const counts = levelCounts(teacherIdOfStudent(studentId));
  return {
    roundSeconds: ROUND_SECONDS,
    levelCounts: counts,
    kinds: Object.entries(KINDS).map(([kind, spec]) => ({
      kind, level: spec.level, points: spec.points, available: counts[spec.level] > 0,
    })),
    playable: LEVEL_IDS.some((l) => counts[l] > 0),
    standing: standingOf(studentId),
  };
}

// Xoá học sinh: xoá luôn lượt chơi và điểm trên bảng xếp hạng.
function removeStudentData(studentId) {
  dataAccess.removeMany(SESSIONS, { studentId });
  dataAccess.removeMany(RESULTS, { studentId });
}

// Các lượt chơi (đã xong + đang chơi có điểm) của nhiều học sinh (Set id).
function playsOfStudents(ids) {
  return allPlays().filter((p) => ids.has(p.studentId));
}

// Giáo viên xoá lịch sử chơi của nhiều học sinh (Set id): điểm rời bảng xếp
// hạng, lượt đang chơi dở cũng kết thúc. Trả về số lượt đã xoá.
function removeForStudents(ids) {
  const count = playsOfStudents(ids).length;
  dataAccess.removeMany(SESSIONS, (s) => ids.has(s.studentId));
  dataAccess.removeMany(RESULTS, (r) => ids.has(r.studentId));
  return count;
}

module.exports = {
  GameError,
  SCENE,
  KINDS,
  ROUND_SECONDS,
  startSession,
  grabItem,
  answerItem,
  nextRound,
  finishSession,
  lobbyInfo,
  studentBoard,
  teacherBoard,
  removeStudentData,
  playsOfStudents,
  removeForStudents,
  // Dùng cho kiểm thử
  buildRound,
  periodStart,
};
