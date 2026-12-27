// [Giáo viên] Bật / tắt AI cho học sinh lớp mình (trang Cài đặt) - xem utils/studentAi.js.
const dataAccess = require('../models/dataAccess');

function updateStudentAi(req, res) {
  const { enabled } = req.body || {};
  if (typeof enabled !== 'boolean') {
    return res.status(400).json({ message: 'Giá trị bật / tắt không hợp lệ' });
  }
  dataAccess.updateById('users', req.user.id, { studentAiEnabled: enabled });
  return res.json({ studentAiEnabled: enabled });
}

module.exports = { updateStudentAi };
