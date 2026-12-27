# CẤU TRÚC DỮ LIỆU (thay cho schema SQL)

Vì đồ án dùng file JSON thay cho SQL/PostgreSQL, mỗi file trong `data/` đóng
vai trò như một **bảng**. Mỗi phần tử trong mảng JSON là một **dòng (row)**.
Quan hệ giữa các "bảng" được thể hiện qua các trường `xxxId` tham chiếu chéo
(tương đương khóa ngoại - foreign key), thay vì `JOIN` thì code backend sẽ tự
lọc mảng theo id.

## Sơ đồ quan hệ (ERD dạng text)

```
users (1) ---- (N) exams            [exams.createdBy -> users.id]
users (N) ---- (N) exams            [exams.assignedTo: mảng studentId]
exams (1) ---- (N) questions        [questions.examId -> exams.id]
exams (1) ---- (N) submissions      [submissions.examId -> exams.id]
users (1) ---- (N) submissions      [submissions.studentId -> users.id]
submissions (1) -- (N) submission_answers [submission_answers.submissionId -> submissions.id]
questions (1) -- (N) submission_answers   [submission_answers.questionId -> questions.id]
users (1) ---- (N) student_topic_stats    [student_topic_stats.studentId -> users.id]
users (1) ---- (N) generated_exercises    [generated_exercises.studentId -> users.id]
users (1) ---- (N) game_history           [game_history.studentId -> users.id]
question_banks (1) -- (N) game_history    [game_history.bankId -> question_banks.id]
```

## 1. `users.json` — Tài khoản giáo viên & học sinh

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | UUID, khóa chính |
| name | string | Họ tên |
| email | string | Dùng để đăng nhập, duy nhất |
| passwordHash | string | Băm bằng bcryptjs, KHÔNG lưu plaintext |
| role | 'teacher' \| 'student' | Phân quyền |
| className | string \| null | Chỉ áp dụng cho học sinh |
| createdAt | ISO date string | |

## 2. `exams.json` — Đề trắc nghiệm

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | UUID |
| title | string | Tên đề thi |
| description | string | |
| createdBy | string | FK -> `users.id` (giáo viên tạo đề) |
| assignedTo | string[] | Mảng FK -> `users.id` (học sinh được giao) |
| durationMinutes | number | Thời gian làm bài |
| examMode | 'practice' \| 'review' | Luyện đề (chấm điểm) hoặc Ôn tập (chỉ đếm câu đúng, câu sai). Không có = 'practice' |
| status | 'draft' \| 'assigned' \| 'closed' | |
| createdAt | ISO date string | |

Câu hỏi của đề nằm ở `questions.json`, liên kết ngược qua `questions.examId`
(không nhúng trực tiếp mảng câu hỏi vào exam để tránh trùng lặp dữ liệu khi
sửa câu hỏi).

## 3. `questions.json` — Câu hỏi trắc nghiệm

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | UUID |
| examId | string | FK -> `exams.id` |
| type | 'mcq' \| 'tf' \| 'short' | Nhiều lựa chọn, đúng/sai, trả lời ngắn. Không có = 'mcq' |
| content | string | Nội dung câu hỏi |
| options | {key, text, explanation?}[] | mcq: phương án A/B/C/D. tf: các ý a/b/c/d, có thể kèm lời giải thích từng ý. short: mảng rỗng |
| correctAnswer | string | mcq: "B". tf: "a-Đ, b-S, c-Đ, d-Đ". short: "2,4" |
| explanation | string? | Lời giải (HTML) lấy từ file đề, chỉ gửi cho học sinh sau khi nộp bài |
| tags | string[] | Tag chủ đề/dạng bài, ví dụ ["Cực trị hàm số"] |
| difficulty | 'easy' \| 'medium' \| 'hard' | |
| createdAt | ISO date string | |

## 4. `submissions.json` — Lượt nộp bài của học sinh

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | UUID |
| examId | string | FK -> `exams.id` |
| studentId | string | FK -> `users.id` |
| totalQuestions | number | |
| correctCount | number | |
| examMode | 'practice' \| 'review' | Chế độ của đề lúc nộp bài; đổi chế độ đề sau đó không chấm lại bài cũ |
| points, maxPoints | number | Tổng điểm theo quy tắc từng phần (xem dưới) |
| score | number \| null | Thang điểm 10 = points / maxPoints x 10, làm tròn 2 số lẻ. null nếu là bài Ôn tập |
| status | 'in_progress' \| 'submitted' \| 'graded' | |
| submittedAt | ISO date string \| null | |

Quy tắc điểm (`backend/src/utils/questionType.js`): câu nhiều lựa chọn và trả lời ngắn
đúng được 0,25; câu đúng/sai đúng 1, 2, 3, 4 ý được 0,1 - 0,25 - 0,5 - 1. Đề 18 - 4 - 6
câu được đúng 10 điểm, đề khác số câu thì quy về thang 10. Từng câu trả lời lưu thêm
`points`, `maxPoints` (đơn vị 0,01 điểm) và với câu đúng/sai là `correctParts`,
`totalParts`; câu đúng/sai chỉ tính là câu đúng khi đúng mọi ý.

Chi tiết từng câu trả lời nằm ở `submission_answers.json` (tách riêng để dễ
tính thống kê theo tag mà không phải parse nội dung lồng nhau).

## 5. `submission_answers.json` — Chi tiết từng câu trả lời

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | UUID |
| submissionId | string | FK -> `submissions.id` |
| questionId | string | FK -> `questions.id` |
| selectedAnswer | string \| null | key học sinh chọn, null nếu bỏ trống |
| isCorrect | boolean | |
| tags | string[] | Sao chép lại tags của câu hỏi tại thời điểm chấm, để thống kê không bị ảnh hưởng nếu sau này giáo viên sửa tag câu hỏi gốc |

## 6. `student_topic_stats.json` — Thống kê tỷ lệ sai theo chủ đề

Bảng tổng hợp (denormalized) được backend tính lại mỗi khi có bài nộp mới,
dùng để hiển thị biểu đồ và làm đầu vào cho việc xác định chủ đề yếu.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | UUID, hoặc `${studentId}_${tag}` để dễ tra cứu |
| studentId | string | FK -> `users.id` |
| tag | string | Tên chủ đề |
| totalAnswered | number | Tổng số câu đã làm thuộc tag này |
| totalWrong | number | Tổng số câu sai thuộc tag này |
| wrongRate | number | `totalWrong / totalAnswered`, 0..1 |
| lastUpdated | ISO date string | |

**Ngưỡng số câu tối thiểu**: khi xác định "chủ đề yếu nhất", backend chỉ xét
các tag có `totalAnswered >= MIN_QUESTIONS_THRESHOLD` (đề xuất = 3) để tránh
kết luận sai lệch khi học sinh mới làm 1 câu.

## 7. `generated_exercises.json` — Roadmap & bài tập AI sinh ra

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | UUID |
| studentId | string | FK -> `users.id` |
| weakTags | string[] | Các tag yếu dùng làm input cho Gemini |
| cacheKey | string | Hash của (studentId + weakTags đã sort) để tránh gọi API lặp lại |
| roadmap | object | Nội dung roadmap ôn tập do Gemini trả về (đã parse JSON) |
| exercises | object[] | Bài tập tương tự do Gemini sinh, mỗi phần tử có cấu trúc giống `questions.json` (content, options, correctAnswer, tags) nhưng chưa có `examId` |
| status | 'pending_review' \| 'approved' \| 'rejected' | Trạng thái duyệt của giáo viên |
| reviewedBy | string \| null | FK -> `users.id` (giáo viên duyệt) |
| generatedAt | ISO date string | |

Khi giáo viên duyệt (`status = 'approved'`), backend sẽ tạo một `exam` mới từ
`exercises` này và gán `assignedTo = [studentId]`, tái sử dụng luồng giao đề
bình thường thay vì tạo luồng riêng.

## 8. `game_history.json` — Lịch sử chơi trò chơi "Đường đua Khoa học"

Mỗi dòng là 1 lượt chơi đã chơi xong (trả lời hết các câu). Lượt bỏ dở không
được lưu. Kết quả do máy chủ chấm trong lúc chơi (câu trả lời ĐẦU TIÊN của mỗi
câu), học sinh không sửa được. Xem `backend/src/services/gameHistoryService.js`.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | `gs-<uuid>`, trùng id phiên chơi đã tạo ra lượt này |
| studentId | string | FK -> `users.id` |
| bankId | string | FK -> `question_banks.id` (chủ đề) |
| bankTitle | string | Tên chủ đề lúc chơi - giữ lại kể cả khi chủ đề bị đổi tên/xoá |
| characterId | string \| null | Nhân vật đã chọn (`pi`, `sigma`...) |
| totalQuestions | number | Số câu của lượt chơi |
| correctCount | number | Số câu trả lời đúng |
| percent | number | % quãng đường = correctCount / totalQuestions, 0..100 |
| answers | {questionId, chosen, correct, correctAnswer}[] | Theo thứ tự câu hỏi; `questionId` -> `bank_questions.id` |
| startedAt / finishedAt | ISO date string | |
| durationSeconds | number | Thời gian chơi |

## 9. `game_sessions.json` — Lượt chơi đang diễn ra

Dữ liệu tạm: tạo khi bấm "Bắt đầu chơi", ghi thêm sau mỗi câu trả lời, chơi
xong thì chuyển thành 1 dòng `game_history` và bị xoá. Lượt bỏ dở bị xoá khi
bấm Thoát hoặc sau 6 giờ không hoạt động; mỗi học sinh giữ tối đa 3 lượt dở.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| id | string | `gs-<uuid>` |
| studentId, bankId, bankTitle, characterId | | Như `game_history` |
| questionIds | string[] | Các câu được phát cho lượt chơi |
| answers | object[] | Các câu đã trả lời (cùng dạng `game_history.answers`) |
| startedAt / lastActivityAt | ISO date string | |
