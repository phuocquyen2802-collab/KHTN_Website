// Số thứ tự TỰ ĐỘNG của Word ("Câu 1:", "A.", "a)"...) không nằm trong chữ của
// đoạn văn mà chỉ là mã đánh số, nên mammoth bỏ mất: "Câu 1: Gang là..." chỉ
// còn "Gang là...". Hàm này gõ sẵn số thứ tự vào đầu đoạn văn rồi trả về file
// .docx mới để bộ tách câu hỏi đọc được. Trả về null nếu file không dùng.
const JSZip = require('jszip');

const attr = (xml, tag, name = 'w:val') => {
  const m = xml.match(new RegExp(`<${tag}\\b[^>]*\\s${name}="([^"]*)"`));
  return m ? m[1] : null;
};

function toLetters(n) {
  // Word: 1 = A, 26 = Z, 27 = AA, 28 = BB
  return String.fromCharCode(65 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
}

function toRoman(n) {
  const table = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let rest = n;
  let out = '';
  table.forEach(([value, text]) => {
    while (rest >= value) { out += text; rest -= value; }
  });
  return out;
}

const FORMATS = {
  decimal: String,
  decimalZero: (n) => String(n).padStart(2, '0'),
  upperLetter: toLetters,
  lowerLetter: (n) => toLetters(n).toLowerCase(),
  upperRoman: toRoman,
  lowerRoman: (n) => toRoman(n).toLowerCase(),
};

function parseLevels(xml) {
  const levels = {};
  (xml.match(/<w:lvl\b[\s\S]*?<\/w:lvl>/g) || []).forEach((lvl) => {
    levels[Number(attr(lvl, 'w:lvl', 'w:ilvl'))] = {
      start: Number(attr(lvl, 'w:start') ?? 1),
      format: attr(lvl, 'w:numFmt') || 'decimal',
      text: attr(lvl, 'w:lvlText') || '',
    };
  });
  return levels;
}

// numId -> { counterId, levels }: các numId cùng 1 abstractNum đếm nối tiếp
// nhau, trừ khi numId đó tự đặt lại số bắt đầu (startOverride).
function parseNumbering(xml) {
  const abstracts = {};
  (xml.match(/<w:abstractNum\b[\s\S]*?<\/w:abstractNum>/g) || []).forEach((a) => {
    abstracts[attr(a, 'w:abstractNum', 'w:abstractNumId')] = parseLevels(a);
  });
  const nums = {};
  (xml.match(/<w:num\b[\s\S]*?<\/w:num>/g) || []).forEach((n) => {
    const numId = attr(n, 'w:num', 'w:numId');
    const abstractId = attr(n, 'w:abstractNumId');
    const levels = { ...(abstracts[abstractId] || {}) };
    let ownCounter = false;
    (n.match(/<w:lvlOverride\b[\s\S]*?<\/w:lvlOverride>/g) || []).forEach((o) => {
      const ilvl = Number(attr(o, 'w:lvlOverride', 'w:ilvl'));
      Object.assign(levels, parseLevels(o));
      const start = attr(o, 'w:startOverride');
      if (start !== null && levels[ilvl]) {
        levels[ilvl] = { ...levels[ilvl], start: Number(start) };
        ownCounter = true;
      }
    });
    nums[numId] = { counterId: ownCounter ? `n${numId}` : `a${abstractId}`, levels };
  });
  return nums;
}

async function withTypedNumbers(docxBuffer) {
  const zip = await JSZip.loadAsync(docxBuffer);
  const numberingFile = zip.file('word/numbering.xml');
  const documentFile = zip.file('word/document.xml');
  if (!numberingFile || !documentFile) return null;

  const nums = parseNumbering(await numberingFile.async('string'));
  const xml = await documentFile.async('string');
  const counters = {};
  let changed = false;

  const next = xml.replace(/<w:pPr>(?:(?!<\/w:pPr>)[\s\S])*?<w:numPr>([\s\S]*?)<\/w:numPr>[\s\S]*?<\/w:pPr>/g, (pPr, numPr) => {
    const num = nums[attr(numPr, 'w:numId')];
    const ilvl = Number(attr(numPr, 'w:ilvl') ?? 0);
    const level = num?.levels[ilvl];
    if (!level || !FORMATS[level.format]) return pPr; // dấu đầu dòng, không có số...

    const counts = counters[num.counterId] || (counters[num.counterId] = []);
    counts[ilvl] = counts[ilvl] === undefined ? level.start : counts[ilvl] + 1;
    counts.length = ilvl + 1; // cấp con đếm lại từ đầu

    const label = level.text.replace(/%(\d)/g, (m, d) => {
      const l = num.levels[d - 1];
      if (!l) return '';
      return (FORMATS[l.format] || String)(counts[d - 1] ?? l.start);
    });
    if (!label.trim()) return pPr;
    changed = true;
    // `label` lấy nguyên từ XML nên đã được mã hoá sẵn (&amp;...).
    return `${pPr.replace(/<w:numPr>[\s\S]*?<\/w:numPr>/, '')}<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${label} </w:t></w:r>`;
  });

  if (!changed) return null;
  zip.file('word/document.xml', next);
  return zip.generateAsync({ type: 'nodebuffer' });
}

module.exports = { withTypedNumbers };
