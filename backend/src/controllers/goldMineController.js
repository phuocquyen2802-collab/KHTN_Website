// Trò chơi "Đào vàng tri thức" và bảng xếp hạng - xem services/goldMineService.js.
const gold = require('../services/goldMineService');

// Lỗi nghiệp vụ (GameError) trả về đúng mã lỗi kèm lời nhắn cho học sinh.
const handle = (fn) => (req, res, next) => {
  try {
    return res.json(fn(req));
  } catch (err) {
    if (err instanceof gold.GameError) return res.status(err.status).json({ message: err.message, code: err.code });
    return next(err);
  }
};

// ---------- Học sinh ----------

const lobby = handle((req) => gold.lobbyInfo(req.user.id));
const leaderboard = handle((req) => gold.studentBoard(req.user.id, req.query.period));
const start = handle((req) => gold.startSession(req.user.id, req.body?.characterId));
const grab = handle((req) => gold.grabItem(req.params.sessionId, req.user.id, req.body?.itemId));
const answer = handle((req) => gold.answerItem(req.params.sessionId, req.user.id, req.body?.itemId, req.body?.answer));
const next = handle((req) => gold.nextRound(req.params.sessionId, req.user.id));
const finish = handle((req) => gold.finishSession(req.params.sessionId, req.user.id, req.body?.reason));

// ---------- Giáo viên ----------

const teacherLeaderboard = handle((req) => gold.teacherBoard(req.user.id, req.query.period, req.query.className));

module.exports = {
  lobby, leaderboard, start, grab, answer, next, finish, teacherLeaderboard,
};
