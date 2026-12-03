const express = require('express');
const { verifyToken, requireRole } = require('../middleware/auth');
const {
  listAssignedExams,
  getExamToDo,
  startExam,
  updateExamSession,
  submitExam,
  listMySubmissions,
  getSubmissionDetail,
} = require('../controllers/studentExamController');
const { getMyWeakTopics } = require('../controllers/statsController');
const { getMyApprovedRoadmaps } = require('../controllers/generatedExerciseController');
const { listMyGroups } = require('../controllers/studentGroupController');
const {
  listGameBanks, startGame, checkGameAnswer, abandonGame,
} = require('../controllers/questionBankController');
const { listMyGameHistory, getMyGameHistoryDetail } = require('../controllers/gameHistoryController');
const goldMine = require('../controllers/goldMineController');
const raceGame = require('../controllers/raceController');

const router = express.Router();

// Toàn bộ route dưới đây chỉ dành cho học sinh
router.use(verifyToken, requireRole('student'));

router.get('/exams', listAssignedExams);
router.get('/exams/:examId', getExamToDo);
router.post('/exams/:examId/start', startExam);
router.patch('/exams/:examId/session', updateExamSession);
router.post('/exams/:examId/submit', submitExam);

router.get('/submissions', listMySubmissions);
router.get('/submissions/:submissionId', getSubmissionDetail);

router.get('/me/weak-topics', getMyWeakTopics);
router.get('/me/roadmaps', getMyApprovedRoadmaps);
router.get('/me/groups', listMyGroups);

// Trò chơi "Đào vàng tri thức" + bảng xếp hạng. Phải khai báo TRƯỚC các route
// /games/:bankId/... của Đường đua (nếu không "/games/gold/start" bị hiểu là
// bankId = "gold").
router.get('/games/gold', goldMine.lobby);
router.get('/games/gold/leaderboard', goldMine.leaderboard);
router.post('/games/gold/start', goldMine.start);
router.post('/games/gold/:sessionId/grab', goldMine.grab);
router.post('/games/gold/:sessionId/answer', goldMine.answer);
router.post('/games/gold/:sessionId/next', goldMine.next);
router.post('/games/gold/:sessionId/finish', goldMine.finish);

// Đường đua Khoa học theo màn (chướng ngại vật 4 mức) - cũng đặt TRƯỚC /games/:bankId/...
router.get('/games/race', raceGame.lobby);
router.post('/games/race/start', raceGame.start);
router.post('/games/race/:sessionId/obstacle', raceGame.obstacle);
router.post('/games/race/:sessionId/answer', raceGame.answer);
router.post('/games/race/:sessionId/next', raceGame.next);
router.post('/games/race/:sessionId/finish', raceGame.finish);

// Bảng xếp hạng chung 2 trò chơi (cùng lớp)
router.get('/leaderboard', raceGame.studentLeaderboard);

// Trò chơi "Đường đua Khoa học" từ ngân hàng đề
router.get('/games/banks', listGameBanks);
router.post('/games/:bankId/start', startGame);
router.post('/games/:bankId/check', checkGameAnswer);
router.post('/games/sessions/:sessionId/abandon', abandonGame);
// Lịch sử chơi của chính học sinh
router.get('/games/history', listMyGameHistory);
router.get('/games/history/:historyId', getMyGameHistoryDetail);

module.exports = router;
