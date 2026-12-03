// Trò chơi "Đường đua Khoa học" (bản theo màn, có chướng ngại vật).
//
// Nhân vật tự chạy về đích; trên đường gặp chướng ngại vật to nhỏ theo 4 mức
// độ (mỗi màn nhiều loại khác nhau: cọc tiêu, rào, đá, thùng, sách, bình thí
// nghiệm, xương rồng, lốp xe...). Tới chướng ngại vật thì trả lời 1 câu ở mức
// đó, lấy ngẫu nhiên từ MỌI chủ đề trong ngân hàng đề của lớp (questionPool):
//   Nhận biết 5 điểm (nhỏ nhất), Thông hiểu 25, Vận dụng 100, Vận dụng cao 200 (to nhất).
// Đúng thì nhảy qua và được điểm, sai thì vấp ngã (0 điểm). Về đích mà đạt mục
// tiêu (cộng dồn qua các màn, giống Đào vàng) thì sang màn mới - đổi trời
// sáng / trời tối; chưa đạt thì kết thúc.
//
// Công bằng cho bảng xếp hạng: số chướng ngại vật mỗi mức trong 1 màn giống
// nhau với mọi học sinh (chỉ thứ tự, vị trí, hình dạng và câu hỏi là ngẫu
// nhiên); máy chủ chấm và cộng điểm.
// Dữ liệu: race_sessions (lượt đang chơi); lượt xong ghi vào game_history (mode
// 'rounds') để hiện trong Lịch sử chơi cùng các lượt Đường đua cũ.
const { v4: uuidv4 } = require('uuid');
const dataAccess = require('../models/dataAccess');
const { LEVEL_IDS } = require('../utils/questionLevel');
const { teacherIdOfStudent } = require('../utils/teacherScope');
const { GameError } = require('./goldMineService');
const {
  LEVEL_POINTS, levelCounts, pickQuestion, emptyStats,
} = require('./questionPool');

const SESSIONS = 'race_sessions';
const HISTORY = 'game_history';
const BANK_QUESTIONS = 'bank_questions';
const MODE = 'rounds';
const TITLE = 'Đường đua Khoa học';
const SESSION_TTL_HOURS = 6;
const CHARACTER_RE = /^[a-z0-9-]{1,32}$/;
const ENDED_BY = ['finish', 'quit', 'expired', 'replaced'];

// Hình dạng chướng ngại vật (giao diện vẽ - frontend/src/components/RaceArt.jsx).
const OBSTACLE_KINDS = ['cone', 'hurdle', 'rock', 'crate', 'books', 'flask', 'cactus', 'tires', 'magnet', 'barrel'];
const START_GAP = 760; // quãng chạy trước chướng ngại vật đầu tiên
const SPACING = [640, 860]; // khoảng cách giữa 2 chướng ngại vật
const FINISH_GAP = 700; // từ chướng ngại vật cuối tới vạch đích

const iso = (t) => new Date(t).toISOString();
const lastActive = (s) => Date.parse(s.lastActivityAt || s.startedAt) || 0;
const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);
const targetFactor = (round) => Math.min(0.5, 0.3 + 0.04 * (round - 1));

// Số chướng ngại vật mỗi mức của từng màn - giống nhau với mọi học sinh.
function roundCounts(round) {
  if (round <= 1) return { nb: 3, th: 3, vd: 1, vdc: 1 };
  if (round === 2) return { nb: 3, th: 3, vd: 2, vdc: 1 };
  if (round === 3) return { nb: 2, th: 3, vd: 2, vdc: 2 };
  if (round === 4) return { nb: 2, th: 3, vd: 3, vdc: 2 };
  return { nb: 2, th: 3, vd: 3, vdc: 3 };
}

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Đường đua 1 màn: chỉ có mức mà ngân hàng đề có câu hỏi.
function buildRound(round, counts) {
  const wanted = roundCounts(round);
  const levels = shuffle(LEVEL_IDS.flatMap((l) => (counts[l] ? Array(wanted[l]).fill(l) : [])));
  let d = START_GAP;
  let prevKind = null;
  const obstacles = levels.map((level, i) => {
    if (i > 0) d += SPACING[0] + Math.round(Math.random() * (SPACING[1] - SPACING[0]));
    const kinds = OBSTACLE_KINDS.filter((k) => k !== prevKind);
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    prevKind = kind;
    return {
      id: `r${round}-${i + 1}`,
      level,
      points: LEVEL_POINTS[level],
      kind,
      d,
      seed: Math.floor(Math.random() * 1e6),
      state: 'track', // track | asked (đã mở câu hỏi) | cleared | crashed
      questionId: null,
    };
  });
  const value = obstacles.reduce((sum, o) => sum + o.points, 0);
  return { obstacles, trackLength: d + FINISH_GAP, increment: round5(value * targetFactor(round)) };
}

const publicObstacle = (o) => ({
  id: o.id, level: o.level, points: o.points, kind: o.kind, d: o.d, seed: o.seed,
});

function roundView(session) {
  return {
    number: session.round,
    target: session.target,
    trackLength: session.trackLength,
    // Màn lẻ trời sáng, màn chẵn trời tối.
    night: session.round % 2 === 0,
    obstacles: session.obstacles.filter((o) => o.state === 'track' || o.state === 'asked').map(publicObstacle),
  };
}

// ---------- Lượt chơi ----------

function toRecord(session, endedBy, t) {
  const total = session.answers.length;
  const correct = session.answers.filter((a) => a.correct).length;
  return {
    id: session.id,
    studentId: session.studentId,
    mode: MODE,
    bankId: null,
    bankTitle: TITLE,
    level: null,
    characterId: session.characterId || null,
    totalQuestions: total,
    correctCount: correct,
    percent: total ? Math.round((correct / total) * 100) : 0,
    score: session.score,
    round: session.round,
    roundsCleared: session.score >= session.target && session.roundFinished ? session.round : session.round - 1,
    stats: session.stats,
    answers: session.answers,
    startedAt: session.startedAt,
    finishedAt: iso(t),
    durationSeconds: Math.max(0, Math.round((t - Date.parse(session.startedAt)) / 1000)),
    endedBy: ENDED_BY.includes(endedBy) ? endedBy : 'quit',
  };
}

function closeSession(session, endedBy, t) {
  const record = toRecord(session, endedBy, t);
  if (record.totalQuestions > 0) dataAccess.insert(HISTORY, record);
  dataAccess.removeById(SESSIONS, session.id);
  return record;
}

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
  const { obstacles, trackLength, increment } = buildRound(1, levelCounts(teacherIdOfStudent(studentId)));
  if (!obstacles.length) {
    throw new GameError(400, 'Ngân hàng đề chưa có câu hỏi nào được phân mức độ (Nhận biết, Thông hiểu, Vận dụng, Vận dụng cao). Nhờ giáo viên tải lên ngân hàng đề có ghi mức độ nhé.');
  }
  const session = {
    id: `rc-${uuidv4()}`,
    studentId,
    characterId: CHARACTER_RE.test(String(characterId || '')) ? characterId : null,
    round: 1,
    target: increment,
    score: 0,
    obstacles,
    trackLength,
    roundFinished: false,
    used: Object.fromEntries(LEVEL_IDS.map((l) => [l, []])),
    answers: [],
    stats: emptyStats(),
    startedAt: iso(t),
    lastActivityAt: iso(t),
  };
  dataAccess.insert(SESSIONS, session);
  return { sessionId: session.id, score: 0, round: roundView(session) };
}

// Tới chướng ngại vật: gửi câu hỏi (không kèm đáp án) ở mức của chướng ngại vật.
function openObstacle(sessionId, studentId, obstacleId) {
  const session = getSession(sessionId, studentId);
  const obstacle = session.obstacles.find((o) => o.id === obstacleId);
  if (!obstacle) throw new GameError(404, 'Không tìm thấy chướng ngại vật này');
  if (obstacle.state === 'cleared' || obstacle.state === 'crashed') throw new GameError(409, 'Chướng ngại vật này đã vượt qua rồi');

  let question = obstacle.questionId ? dataAccess.findById(BANK_QUESTIONS, obstacle.questionId) : null;
  if (!question) {
    question = pickQuestion(session, obstacle.level);
    if (!question) throw new GameError(409, 'Ngân hàng đề không còn câu hỏi ở mức độ này');
    obstacle.questionId = question.id;
    obstacle.state = 'asked';
    session.used[obstacle.level] = [...(session.used[obstacle.level] || []), question.id];
    dataAccess.updateById(SESSIONS, session.id, {
      obstacles: session.obstacles, used: session.used, lastActivityAt: iso(Date.now()),
    });
  }
  return {
    obstacleId: obstacle.id,
    level: obstacle.level,
    points: obstacle.points,
    question: { id: question.id, content: question.content, options: question.options },
  };
}

// Chấm câu trả lời ở 1 chướng ngại vật (mỗi chướng ngại vật chấm 1 lần).
function answerObstacle(sessionId, studentId, obstacleId, answer) {
  const session = getSession(sessionId, studentId);
  const obstacle = session.obstacles.find((o) => o.id === obstacleId);
  if (!obstacle) throw new GameError(404, 'Không tìm thấy chướng ngại vật này');
  if (obstacle.state === 'cleared' || obstacle.state === 'crashed') {
    return {
      correct: obstacle.state === 'cleared',
      correctAnswer: obstacle.correctAnswer || null,
      points: obstacle.state === 'cleared' ? obstacle.points : 0,
      score: session.score,
      target: session.target,
    };
  }
  if (obstacle.state !== 'asked') throw new GameError(409, 'Hãy chạy tới chướng ngại vật này trước');

  const question = dataAccess.findById(BANK_QUESTIONS, obstacle.questionId);
  const chosen = typeof answer === 'string' && answer ? answer.slice(0, 8) : null;
  const correct = Boolean(question) && chosen !== null && chosen === question.correctAnswer;
  obstacle.state = correct ? 'cleared' : 'crashed';
  obstacle.correctAnswer = question ? question.correctAnswer : null;

  const changes = { obstacles: session.obstacles, lastActivityAt: iso(Date.now()) };
  if (question) {
    const stats = session.stats || emptyStats();
    stats[obstacle.level].total += 1;
    if (correct) stats[obstacle.level].correct += 1;
    Object.assign(changes, {
      stats,
      score: session.score + (correct ? obstacle.points : 0),
      answers: [...session.answers, {
        questionId: question.id,
        level: obstacle.level,
        chosen,
        correct,
        correctAnswer: question.correctAnswer,
        points: correct ? obstacle.points : 0,
        round: session.round,
      }],
    });
  }
  // Đã qua hết chướng ngại vật của màn: coi như về đích.
  if (session.obstacles.every((o) => o.state === 'cleared' || o.state === 'crashed')) changes.roundFinished = true;
  const updated = dataAccess.updateById(SESSIONS, session.id, changes);
  return {
    correct,
    correctAnswer: obstacle.correctAnswer,
    points: correct ? obstacle.points : 0,
    score: updated.score,
    target: updated.target,
    missing: !question || undefined,
  };
}

// Về đích và đạt mục tiêu: sang màn mới (đổi trời sáng / tối).
function nextRound(sessionId, studentId) {
  const session = getSession(sessionId, studentId);
  if (session.score < session.target) throw new GameError(400, 'Chưa đạt mục tiêu của màn này');
  const round = session.round + 1;
  const { obstacles, trackLength, increment } = buildRound(round, levelCounts(teacherIdOfStudent(studentId)));
  if (!obstacles.length) throw new GameError(409, 'Ngân hàng đề không còn câu hỏi để tạo đường đua mới');
  const updated = dataAccess.updateById(SESSIONS, session.id, {
    round,
    target: session.target + increment,
    obstacles,
    trackLength,
    roundFinished: false,
    lastActivityAt: iso(Date.now()),
  });
  return { score: updated.score, round: roundView(updated) };
}

// Các lượt Đường đua theo màn (đã xong + đang chơi có câu trả lời) của nhiều học sinh.
function playsOfStudents(ids) {
  const t = Date.now();
  const done = dataAccess.findMany(HISTORY, (r) => r.mode === MODE && ids.has(r.studentId));
  const live = dataAccess.findMany(SESSIONS, (s) => ids.has(s.studentId) && s.answers.length > 0)
    .map((s) => ({ ...toRecord(s, 'quit', lastActive(s) || t), live: true }));
  return [...done, ...live];
}

function bestOf(studentId, excludeId) {
  return playsOfStudents(new Set([studentId]))
    .filter((p) => p.id !== excludeId)
    .reduce((best, p) => Math.max(best, p.score || 0), 0);
}

// Kết thúc lượt (về đích chưa đạt mục tiêu, bấm Kết thúc, rời trang).
function finishSession(sessionId, studentId, endedBy) {
  const session = dataAccess.findById(SESSIONS, String(sessionId || ''));
  let record;
  let isNewBest = false;
  if (session && session.studentId === studentId) {
    const before = bestOf(studentId, session.id);
    record = closeSession(session, endedBy, Date.now());
    isNewBest = record.score > 0 && record.score > before;
  } else {
    record = dataAccess.findById(HISTORY, String(sessionId || ''));
    if (!record || record.studentId !== studentId || record.mode !== MODE) {
      throw new GameError(404, 'Không tìm thấy lượt chơi');
    }
  }
  return {
    result: {
      id: record.id,
      score: record.score,
      round: record.round,
      roundsCleared: record.roundsCleared,
      answered: record.totalQuestions,
      correct: record.correctCount,
      stats: record.stats,
      durationSeconds: record.durationSeconds,
      endedBy: record.endedBy,
      saved: record.totalQuestions > 0,
    },
    isNewBest,
    best: Math.max(bestOf(studentId), record.score || 0),
  };
}

function lobbyInfo(studentId) {
  const counts = levelCounts(teacherIdOfStudent(studentId));
  const plays = playsOfStudents(new Set([studentId]));
  return {
    levelCounts: counts,
    levelPoints: LEVEL_POINTS,
    playable: LEVEL_IDS.some((l) => counts[l] > 0),
    best: plays.reduce((best, p) => Math.max(best, p.score || 0), 0),
    plays: plays.length,
  };
}

function removeForStudents(ids) {
  dataAccess.removeMany(SESSIONS, (s) => ids.has(s.studentId));
}

module.exports = {
  startSession,
  openObstacle,
  answerObstacle,
  nextRound,
  finishSession,
  lobbyInfo,
  playsOfStudents,
  removeForStudents,
  // Dùng cho kiểm thử
  buildRound,
  OBSTACLE_KINDS,
};
