import { useCallback, useSyncExternalStore } from 'react';

// Bản nháp của các form tải đề (tạo đề, sửa đề, ngân hàng đề). Để ngoài trang
// nên bấm sang mục khác trong menu rồi quay lại vẫn còn nguyên: file đang tải
// chạy tiếp, câu hỏi đã đọc và phần đã điền không mất.
//
// Mỗi bản nháp có 1 tên (key) và nhiều trường, dùng như useState:
//   const [wordFile, setWordFile] = useDraftField('exam-create', 'wordFile', null);

const drafts = new Map(); // key -> { values, listeners }

function draftOf(key) {
  if (!drafts.has(key)) drafts.set(key, { values: {}, listeners: new Set() });
  return drafts.get(key);
}

const notify = (draft) => draft.listeners.forEach((listener) => listener());

function read(key, field, initial) {
  const { values } = draftOf(key);
  if (!(field in values)) values[field] = initial;
  return values[field];
}

export function useDraftField(key, field, initial) {
  const subscribe = useCallback((listener) => {
    const { listeners } = draftOf(key);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, [key]);
  const value = useSyncExternalStore(subscribe, () => read(key, field, initial));
  const setValue = useCallback((next) => {
    const draft = draftOf(key);
    const prev = read(key, field, initial);
    const result = typeof next === 'function' ? next(prev) : next;
    if (Object.is(prev, result)) return;
    draft.values[field] = result;
    notify(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, field]);
  return [value, setValue];
}

export function getDraft(key) {
  return draftOf(key).values;
}

export function resetDraft(key) {
  const draft = draftOf(key);
  draft.values = {};
  notify(draft);
}

// Trang dùng bản nháp này có đang mở không (không mở thì báo kết quả bằng toast).
export function isDraftOpen(key) {
  return draftOf(key).listeners.size > 0;
}

// Dùng làm hàm dọn của useEffect: chạy `fn` khi trang dùng bản nháp này đã đóng hẳn
// (React ở chế độ phát triển gỡ rồi gắn lại trang ngay, trường hợp đó bỏ qua).
export function afterDraftClosed(key, fn) {
  return () => { setTimeout(() => { if (!isDraftOpen(key)) fn(); }); };
}

// Đánh dấu 1 lượt đọc file. Trả về hàm cho biết lượt đó còn hiệu lực không: đã
// đóng form, đổi tài khoản hoặc tải file khác thì bỏ kết quả của lượt cũ.
export function startUpload(key) {
  const run = {};
  const { values } = draftOf(key);
  values.uploadRun = run;
  return () => drafts.get(key)?.values.uploadRun === run;
}

// Đăng nhập / đăng xuất: không để bản nháp của giáo viên này lọt sang người khác.
export function clearAllDrafts() {
  drafts.forEach((draft) => {
    draft.values = {};
    notify(draft);
  });
}

// Tải lại hoặc đóng trình duyệt thì bản nháp mất thật: trình duyệt hỏi lại trước.
const isUnsaved = (v) => Boolean(v.parsedQuestions?.length || v.uploadingWord || v.uploading || v.creating);

window.addEventListener('beforeunload', (e) => {
  if (window.__miForceNavigation || !localStorage.getItem('token')) return;
  if (![...drafts.values()].some((draft) => isUnsaved(draft.values))) return;
  e.preventDefault();
  e.returnValue = '';
});
