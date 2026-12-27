const express = require('express');
const multer = require('multer');
const { verifyToken, requireRole, requireTeacherAdmin } = require('../middleware/auth');
const { listStudents, getStudentStats, getClassWeakTopics, listAllSubmissions } = require('../controllers/statsController');
const {
  generateForSubmission,
  listGeneratedExercises,
  getGeneratedExerciseDetail,
  approveGeneratedExercise,
  rejectGeneratedExercise,
  deleteGeneratedExercise,
  updateGeneratedExercise,
} = require('../controllers/generatedExerciseController');
const {
  createStudent, bulkCreateStudents, resetStudentPassword, updateStudent, deleteStudent, bulkDeleteStudents,
} = require('../controllers/studentAccountController');
const { listGroups, createGroup, updateGroup, deleteGroup } = require('../controllers/studentGroupController');
const {
  listBanks, createBank, renameBank, deleteBank, getBankQuestions,
} = require('../controllers/questionBankController');
const { listStudentGameHistory, getStudentGameHistoryDetail } = require('../controllers/gameHistoryController');
const { teacherLeaderboard } = require('../controllers/goldMineController');
const teacherAccounts = require('../controllers/teacherAccountController');
const teacherGameHistory = require('../controllers/teacherGameHistoryController');
const { teacherLeaderboard: combinedLeaderboard } = require('../controllers/raceController');
const { updateStudentAi } = require('../controllers/studentAiController');

const router = express.Router();

router.use(verifyToken, requireRole('teacher'));

router.get('/students', listStudents);
router.post('/students', createStudent);
router.post('/students/bulk', bulkCreateStudents);
router.post('/students/bulk-delete', bulkDeleteStudents);
router.post('/students/:studentId/reset-password', resetStudentPassword);
router.put('/students/:studentId', updateStudent);
router.delete('/students/:studentId', deleteStudent);
router.get('/students/:studentId/stats', getStudentStats);
router.get('/students/:studentId/game-history', listStudentGameHistory);
router.get('/students/:studentId/game-history/:historyId', getStudentGameHistoryDetail);
router.get('/groups', listGroups);
router.post('/groups', createGroup);
router.put('/groups/:groupId', updateGroup);
router.delete('/groups/:groupId', deleteGroup);

router.get('/class-weak-topics', getClassWeakTopics);
router.get('/submissions', listAllSubmissions);

router.post('/submissions/:submissionId/generate-roadmap', generateForSubmission);
router.get('/generated-exercises', listGeneratedExercises);
router.get('/generated-exercises/:id', getGeneratedExerciseDetail);
router.put('/generated-exercises/:id', updateGeneratedExercise);
router.put('/generated-exercises/:id/approve', approveGeneratedExercise);
router.put('/generated-exercises/:id/reject', rejectGeneratedExercise);
router.delete('/generated-exercises/:id', deleteGeneratedExercise);

// Ngân hàng đề cho trò chơi của học sinh (mỗi file Word = 1 chủ đề)
const bankUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
router.get('/question-banks', listBanks);
router.post('/question-banks', bankUpload.single('file'), createBank);
router.put('/question-banks/:bankId', renameBank);
router.delete('/question-banks/:bankId', deleteBank);
router.get('/question-banks/:bankId/questions', getBankQuestions);

// Bảng xếp hạng trò chơi "Đào vàng tri thức"
router.get('/games/gold/leaderboard', teacherLeaderboard);
// Bảng xếp hạng chung 2 trò (Tổng hợp / Đường đua / Đào vàng)
router.get('/leaderboard', combinedLeaderboard);

// Lịch sử trò chơi của học sinh lớp mình: xem, xoá theo học sinh hoặc tất cả
router.get('/game-history', teacherGameHistory.summary);
router.post('/game-history/delete', teacherGameHistory.removeHistory);

// Cài đặt: bật / tắt AI cho học sinh lớp mình (trừ chatbot)
router.put('/student-ai', updateStudentAi);

// Tài khoản giáo viên - chỉ giáo viên quản trị (tài khoản chính)
router.get('/accounts', requireTeacherAdmin, teacherAccounts.listTeachers);
router.post('/accounts', requireTeacherAdmin, teacherAccounts.createTeacher);
router.put('/accounts/:teacherId', requireTeacherAdmin, teacherAccounts.updateTeacher);
router.post('/accounts/:teacherId/reset-password', requireTeacherAdmin, teacherAccounts.resetTeacherPassword);
router.delete('/accounts/:teacherId', requireTeacherAdmin, teacherAccounts.deleteTeacher);
router.post('/accounts/bulk-delete', requireTeacherAdmin, teacherAccounts.bulkDeleteTeachers);

module.exports = router;
