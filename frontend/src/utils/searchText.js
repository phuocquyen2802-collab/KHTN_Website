// Tìm kiếm tiếng Việt không phân biệt dấu và hoa thường: gõ "khanh an" vẫn
// tìm ra "Bùi Thị Khánh An", gõ "8/17" ra các bạn lớp 8/17.

const MARKS = /[̀-ͯ]/g;

// Bỏ dấu 1 ký tự (chữ tiếng Việt dựng sẵn luôn ra đúng 1 ký tự, nên vị trí
// từng chữ giữ nguyên - dùng để tô đậm đúng đoạn khớp).
function foldChar(ch) {
  const folded = ch.normalize('NFD').replace(MARKS, '').replace(/[đĐ]/g, 'd').toLowerCase();
  if (folded.length === 1) return folded;
  // Ký tự hiếm (VD biểu tượng cảm xúc) thay bằng 1 ký tự giữ chỗ để vị trí không lệch.
  return '￿';
}

export function foldText(text) {
  return Array.from(String(text ?? '').normalize('NFC'), foldChar).join('').replace(/\s+/g, ' ').trim();
}

function queryWords(query) {
  return foldText(query).split(' ').filter(Boolean);
}

// Mọi từ trong ô tìm kiếm đều phải có mặt (theo thứ tự bất kỳ) trong ít nhất
// một trong các trường. Ô tìm kiếm trống thì khớp tất cả.
export function matchesSearch(query, ...fields) {
  const words = queryWords(query);
  if (words.length === 0) return true;
  const haystack = fields.map(foldText).join(' ');
  return words.every((w) => haystack.includes(w));
}

// Chia chữ thành các đoạn { text, hit } để tô đậm phần khớp với ô tìm kiếm.
export function highlightParts(text, query) {
  const source = String(text ?? '').normalize('NFC');
  const chars = Array.from(source);
  const folded = chars.map(foldChar).join('');
  const words = queryWords(query);
  if (!words.length) return [{ text: source, hit: false }];

  const hit = new Array(chars.length).fill(false);
  words.forEach((w) => {
    let from = 0;
    for (;;) {
      const at = folded.indexOf(w, from);
      if (at < 0) break;
      for (let i = at; i < at + w.length; i += 1) hit[i] = true;
      from = at + w.length;
    }
  });

  const parts = [];
  chars.forEach((ch, i) => {
    const last = parts[parts.length - 1];
    if (last && last.hit === hit[i]) last.text += ch;
    else parts.push({ text: ch, hit: hit[i] });
  });
  return parts;
}
