// Bảng xếp hạng chung 2 trò chơi (mỗi giáo viên 1 lớp riêng).
//
// Mỗi học sinh lấy KỶ LỤC của từng trò (điểm cao nhất 1 lượt, máy chủ tính):
// - Tab "Tổng hợp" (game = 'all'): kỷ lục Đường đua Khoa học + kỷ lục Đào vàng tri thức.
// - Tab từng trò ('race' / 'gold'): kỷ lục của trò đó.
// Không cộng dồn mọi lượt nên chơi nhiều lần không "cày" được điểm. Bằng điểm
// thì ai đạt trước xếp trên. Học sinh đã chơi mà chưa có điểm thì không có hạng.
const dataAccess = require('../models/dataAccess');
const gold = require('./goldMineService');
const race = require('./raceService');
const { teacherIdOfStudent } = require('../utils/teacherScope');

const GAMES = ['all', 'race', 'gold'];
const normalizeGame = (g) => (GAMES.includes(g) ? g : 'all');
const normalizePeriod = (p) => (p === 'week' || p === 'month' ? p : 'all');
const at = (s) => Date.parse(s || '') || 0;
const iso = (t) => (t ? new Date(t).toISOString() : null);

function better(best, play) {
  const score = play.score || 0;
  const t = at(play.finishedAt);
  if (score <= 0) return best;
  if (!best || score > best.score || (score === best.score && t < best.at)) {
    return { score, round: play.round, at: t, characterId: play.characterId || null };
  }
  return best;
}

function computeBoard({ teacherId, game = 'all', period = 'all', className = null }) {
  const since = gold.periodStart(period);
  const students = dataAccess.findMany('users', (u) => u.role === 'student' && u.teacherId === teacherId
    && (!className || (u.className || '') === className));
  const ids = new Set(students.map((s) => s.id));
  const rows = new Map(students.map((s) => [s.id, {
    student: s, race: null, gold: null, racePlays: 0, goldPlays: 0, answered: 0, correct: 0, last: 0,
  }]));

  const add = (kind, play, answered, correct) => {
    const t = at(play.finishedAt);
    if (since && t < since) return;
    const row = rows.get(play.studentId);
    if (!row) return;
    row[kind] = better(row[kind], play);
    row[`${kind}Plays`] += 1;
    row.answered += answered || 0;
    row.correct += correct || 0;
    row.last = Math.max(row.last, t);
  };
  if (game !== 'gold') race.playsOfStudents(ids).forEach((p) => add('race', p, p.totalQuestions, p.correctCount));
  if (game !== 'race') gold.playsOfStudents(ids).forEach((p) => add('gold', p, p.answered, p.correct));

  const entries = [...rows.values()]
    .filter((r) => r.racePlays + r.goldPlays > 0)
    .map((r) => {
      const raceScore = r.race ? r.race.score : 0;
      const goldScore = r.gold ? r.gold.score : 0;
      const score = game === 'race' ? raceScore : game === 'gold' ? goldScore : raceScore + goldScore;
      const parts = [r.race, r.gold].filter(Boolean);
      const top = parts.slice().sort((a, b) => b.score - a.score)[0] || null;
      return {
        studentId: r.student.id,
        name: r.student.name,
        className: r.student.className || null,
        score,
        raceScore,
        goldScore,
        raceRound: r.race ? r.race.round : null,
        goldRound: r.gold ? r.gold.round : null,
        // Lúc đạt đủ các kỷ lục đang tính (để xếp ai đạt trước).
        reachedAt: parts.length ? Math.max(...parts.map((p) => p.at)) : 0,
        characterId: top ? top.characterId : null,
        plays: r.racePlays + r.goldPlays,
        racePlays: r.racePlays,
        goldPlays: r.goldPlays,
        answered: r.answered,
        correct: r.correct,
        lastPlayedAt: iso(r.last),
      };
    });
  const ranked = entries.filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score || a.reachedAt - b.reachedAt)
    .map((e, i) => ({ ...e, rank: i + 1 }));
  const unranked = entries.filter((e) => e.score <= 0)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'))
    .map((e) => ({ ...e, rank: null }));
  return [...ranked, ...unranked].map(({ reachedAt, ...e }) => ({ ...e, achievedAt: iso(reachedAt) }));
}

const publicEntry = (e) => ({
  rank: e.rank,
  studentId: e.studentId,
  name: e.name,
  className: e.className,
  score: e.score,
  raceScore: e.raceScore,
  goldScore: e.goldScore,
  raceRound: e.raceRound,
  goldRound: e.goldRound,
  characterId: e.characterId,
  achievedAt: e.achievedAt,
});

// Học sinh xem: 10 bạn đứng đầu lớp + dòng của chính mình.
function studentBoard(studentId, game, period) {
  const g = normalizeGame(game);
  const p = normalizePeriod(period);
  const board = computeBoard({ teacherId: teacherIdOfStudent(studentId), game: g, period: p }).filter((e) => e.rank);
  const mine = board.find((e) => e.studentId === studentId);
  return {
    game: g,
    period: p,
    total: board.length,
    items: board.slice(0, 10).map(publicEntry),
    me: mine ? publicEntry(mine) : null,
  };
}

// Giáo viên xem: mọi học sinh lớp mình đã chơi, lọc theo lớp.
function teacherBoard(teacherId, game, period, className) {
  const g = normalizeGame(game);
  const p = normalizePeriod(period);
  const cls = String(className || '').trim() || null;
  const items = computeBoard({ teacherId, game: g, period: p, className: cls });
  const classes = [...new Set(dataAccess.findMany('users', (u) => u.role === 'student' && u.teacherId === teacherId)
    .map((u) => u.className).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  return {
    game: g,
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

module.exports = { studentBoard, teacherBoard };
