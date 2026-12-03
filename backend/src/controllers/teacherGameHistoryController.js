// Giáo viên xem và xoá lịch sử trò chơi của học sinh lớp mình:
// - Đường đua Khoa học: game_history (+ lượt đang chơi dở, gameHistoryService)
// - Đào vàng tri thức: gold_results (+ lượt đang chơi dở, goldMineService) -
//   xoá thì điểm của học sinh cũng rời khỏi bảng xếp hạng.
// Chỉ đụng tới học sinh của chính giáo viên (utils/teacherScope.js).
const dataAccess = require('../models/dataAccess');
const gameHistory = require('../services/gameHistoryService');
const goldMine = require('../services/goldMineService');
const { ownStudents, ownStudentIds } = require('../utils/teacherScope');

const GAMES = ['race', 'gold'];
const at = (iso) => Date.parse(iso || '') || 0;
const iso = (t) => (t ? new Date(t).toISOString() : null);

// Mỗi học sinh đã chơi: số lượt từng trò, điểm cao nhất Đào vàng, lần chơi gần nhất.
function summary(req, res) {
  const students = ownStudents(req.user.id);
  const ids = new Set(students.map((s) => s.id));
  const rows = new Map();
  const rowOf = (id) => {
    if (!rows.has(id)) rows.set(id, { race: { plays: 0, best: 0, last: 0 }, gold: { plays: 0, best: 0, last: 0 } });
    return rows.get(id);
  };

  dataAccess.findMany('game_history', (r) => ids.has(r.studentId)).forEach((r) => {
    const row = rowOf(r.studentId).race;
    row.plays += 1;
    row.best = Math.max(row.best, r.score || 0);
    row.last = Math.max(row.last, at(r.finishedAt));
  });
  goldMine.playsOfStudents(ids).forEach((p) => {
    const row = rowOf(p.studentId).gold;
    row.plays += 1;
    row.best = Math.max(row.best, p.score || 0);
    row.last = Math.max(row.last, at(p.finishedAt));
  });

  const items = students
    .filter((s) => rows.has(s.id))
    .map((s) => {
      const r = rows.get(s.id);
      return {
        studentId: s.id,
        name: s.name,
        className: s.className || null,
        race: { plays: r.race.plays, bestScore: r.race.best, lastPlayedAt: iso(r.race.last) },
        gold: { plays: r.gold.plays, bestScore: r.gold.best, lastPlayedAt: iso(r.gold.last) },
        lastPlayedAt: iso(Math.max(r.race.last, r.gold.last)),
      };
    })
    .sort((a, b) => String(b.lastPlayedAt).localeCompare(String(a.lastPlayedAt)));

  return res.json({
    items,
    totals: {
      students: items.length,
      race: items.reduce((sum, i) => sum + i.race.plays, 0),
      gold: items.reduce((sum, i) => sum + i.gold.plays, 0),
    },
  });
}

// Xoá lịch sử chơi của các học sinh được chọn. body: { studentIds: [...], game:
// 'race' | 'gold' | 'all' }. Học sinh không thuộc giáo viên này bị bỏ qua.
function removeHistory(req, res) {
  const game = GAMES.includes(req.body?.game) ? req.body.game : 'all';
  const own = ownStudentIds(req.user.id);
  const list = Array.isArray(req.body?.studentIds) ? req.body.studentIds : [];
  const targets = new Set(list.filter((id) => own.has(id)));
  if (!targets.size) return res.status(400).json({ message: 'Chọn ít nhất 1 học sinh để xoá lịch sử chơi' });

  const removed = { race: 0, gold: 0 };
  if (game !== 'gold') removed.race = gameHistory.removeForStudents(targets);
  if (game !== 'race') removed.gold = goldMine.removeForStudents(targets);
  return res.json({ game, students: targets.size, removed });
}

module.exports = { summary, removeHistory };
