// Trò chơi "Đường đua Khoa học" (theo màn, chướng ngại vật 4 mức) và bảng
// xếp hạng chung 2 trò - xem services/raceService.js, services/leaderboardService.js.
const race = require('../services/raceService');
const leaderboard = require('../services/leaderboardService');
const { GameError } = require('../services/goldMineService');

const handle = (fn) => (req, res, next) => {
  try {
    return res.json(fn(req));
  } catch (err) {
    if (err instanceof GameError) return res.status(err.status).json({ message: err.message, code: err.code });
    return next(err);
  }
};

// ---------- Học sinh: Đường đua Khoa học ----------
const lobby = handle((req) => race.lobbyInfo(req.user.id));
const start = handle((req) => race.startSession(req.user.id, req.body?.characterId));
const obstacle = handle((req) => race.openObstacle(req.params.sessionId, req.user.id, req.body?.obstacleId));
const answer = handle((req) => race.answerObstacle(req.params.sessionId, req.user.id, req.body?.obstacleId, req.body?.answer));
const next = handle((req) => race.nextRound(req.params.sessionId, req.user.id));
const finish = handle((req) => race.finishSession(req.params.sessionId, req.user.id, req.body?.reason));

// ---------- Bảng xếp hạng chung ----------
const studentLeaderboard = handle((req) => leaderboard.studentBoard(req.user.id, req.query.game, req.query.period));
const teacherLeaderboard = handle((req) => leaderboard.teacherBoard(req.user.id, req.query.game, req.query.period, req.query.className));

module.exports = {
  lobby, start, obstacle, answer, next, finish, studentLeaderboard, teacherLeaderboard,
};
