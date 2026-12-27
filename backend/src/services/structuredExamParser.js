// Tách đề Word theo cấu trúc 3 phần:
//   I.   Trắc nghiệm lựa chọn đáp án  -> type 'mcq'
//   II.  Trắc nghiệm đúng sai         -> type 'tf'   (bảng Phát biểu | Đúng | Sai, ý a-d)
//   III. Trắc nghiệm trả lời ngắn     -> type 'short'
// Ngay dưới mỗi câu có dòng "Đáp án: ..." và (nếu có) lời giải: phần chữ sau
// "Giải:", hoặc phần trong ngoặc sau từng ý Đúng/Sai.
//
// Trả về [] nếu file không có đề mục phần nào - khi đó docxImportService dùng
// bộ tách đề cũ (đề chỉ có trắc nghiệm A-D, bảng đáp án ở cuối).
const {
  levelFromHeading, inlineLevel, stripInlineLevel, levelLegend,
} = require('../utils/questionLevel');
const { formatTrueFalse } = require('../utils/questionType');

const DEFAULT_TOPIC = 'Kiến thức chung';
const NOT_LETTER = '(?![\\p{L}\\p{N}])';

// ---------- Tiện ích HTML ----------

function visibleText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

// Bỏ `count` ký tự nhìn thấy được ở đầu đoạn HTML, giữ nguyên các thẻ.
function dropVisible(html, count) {
  let left = count;
  let out = '';
  (html.match(/<[^>]*>|&[a-z0-9#]+;|[\s\S]/gi) || []).forEach((token) => {
    if (token.length > 1 && token[0] === '<') out += token;
    else if (left > 0) left -= 1;
    else out += token;
  });
  for (let before = ''; before !== out;) {
    before = out;
    out = out.replace(/<(strong|em|b|i|u|s|sub|sup|span)\b[^>]*>\s*<\/\1>/gi, '');
  }
  return out;
}

const hasContent = (html) => /<img|<table/i.test(html) || visibleText(html).trim() !== '';

// Bỏ thẻ <p> bao ngoài nếu cả đoạn chỉ có 1 đoạn văn.
function unwrapParagraph(html) {
  const m = html.trim().match(/^<p[^>]*>([\s\S]*)<\/p>$/i);
  return m && !/<\/?p[\s>]/i.test(m[1]) ? m[1].trim() : html.trim();
}

// "(lời giải)" -> "lời giải", chỉ khi 2 dấu ngoặc bao trọn cả đoạn.
function unwrapParens(html) {
  const text = visibleText(html);
  const start = text.search(/\S/);
  if (text[start] !== '(') return html.trim();
  let depth = 0;
  let close = -1;
  for (let i = start; i < text.length && close < 0; i += 1) {
    if (text[i] === '(') depth += 1;
    if (text[i] === ')') {
      depth -= 1;
      if (depth === 0) close = i;
    }
  }
  if (close < 0 || !/^[\s.]*$/.test(text.slice(close + 1))) return html.trim();
  return dropVisible(html, start + 1).replace(/\)((?:[\s.]|<[^>]*>)*)$/, '$1').trim();
}

// Xuống dòng bằng Shift+Enter trong Word là <br />: tách thành các đoạn riêng,
// đóng/mở lại thẻ in đậm, in nghiêng đang dở ở chỗ tách.
function splitLineBreaks(paragraph) {
  if (!/<br\s*\/?>/i.test(paragraph)) return [paragraph];
  const inner = paragraph.replace(/^<p[^>]*>/i, '').replace(/<\/p>$/i, '');
  const lines = [''];
  const open = [];
  (inner.match(/<[^>]*>|[^<]+/g) || []).forEach((token) => {
    if (/^<br/i.test(token)) {
      lines[lines.length - 1] += open.slice().reverse().map((t) => `</${t.name}>`).join('');
      lines.push(open.map((t) => t.tag).join(''));
      return;
    }
    lines[lines.length - 1] += token;
    const tag = token.match(/^<(\/?)([a-z0-9]+)/i);
    if (!tag || /^<img/i.test(token)) return;
    if (tag[1]) open.pop();
    else open.push({ name: tag[2], tag: token });
  });
  return lines.map((l) => `<p>${dropVisible(l, 0)}</p>`);
}

function splitBlocks(html) {
  const blocks = html.match(/<(p|table|h[1-6]|div|ul|ol)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];
  return blocks.flatMap((b) => (/^<p\b/i.test(b) ? splitLineBreaks(b) : [b])).filter(hasContent);
}

// ---------- Nhận dạng từng loại dòng ----------

// "PHẦN II. Câu trắc nghiệm đúng sai", "III. Trả lời ngắn (6 câu)" -> 'tf' / 'short'
function partFromHeading(rawText) {
  const text = rawText.normalize('NFC').trim();
  if (!text || text.length > 300) return null;
  const m = text.match(/^(PHẦN\s*(?:[IVX]{1,4}|\d{1,2}|[A-C])(?=[\s.:)–—-]|$)|[IVX]{1,4}(?=\s*[.:)–—-]))?(?:[A-C\d](?=\s*[.)]))?[\s.:)–—-]*([\s\S]*)$/i);
  const numbered = Boolean(m[1]);
  let rest = m[2];
  const intro = rest.match(/^(?:các\s*)?(?:câu\s*(?:hỏi\s*)?)?trắc\s*nghiệm(?:\s*khách\s*quan)?[\s:.–—-]*(?:(?:dạng|kiểu|loại)\s*)?(?:câu\s*(?:hỏi\s*)?)?/i);
  if (intro) rest = rest.slice(intro[0].length);
  else if (numbered) rest = rest.replace(/^(?:(?:dạng|kiểu|loại)\s*)?câu\s*(?:hỏi\s*)?/i, '');
  else return null;

  if (/^đúng\s*[/,–—-]?\s*(?:hay\s*|hoặc\s*|và\s*)?sai(?![\p{L}])/iu.test(rest)) return 'tf';
  if (/^trả\s*lời\s*ngắn/i.test(rest)) return 'short';
  if (/^(?:nhiều\s*(?:phương\s*án|lựa\s*chọn|đáp\s*án)|(?:lựa\s*)?chọn\s|(?:một|bốn|1|4)\s*(?:lựa\s*chọn|phương\s*án))/i.test(rest)) return 'mcq';
  // Chỉ ghi "I. TRẮC NGHIỆM (3 điểm)"
  if (intro && /^(?:\([^)]*\))?[\s.:]*$/.test(rest)) return 'mcq';
  return null;
}

const QUESTION_RE = /^[.\s]*Câu\s*(\d{1,3})(?![\p{L}\p{N}])\s*[.:)]?\s*/iu;
const NUMBER_RE = /^\s*(\d{1,3})\s*[.)]\s*(?=\S)/;
const TOPIC_RE = /^(?:CHỦ\s*ĐỀ|CHUYÊN\s*ĐỀ|BÀI|DẠNG)\s*(?:\d+|[IVX]+)?\s*[:.–—-]\s*(\S.*)$/i;
const ANSWER_RE = new RegExp(`^\\s*(?:Đáp\\s*án(?:\\s*đúng)?(?:\\s*là)?|ĐA|Đ\\/A)\\s*(?:[:.–—-]\\s*|(?=$|[A-D]${NOT_LETTER}|\\d))`, 'iu');
const EXPLAIN_RE = /^\s*(?:Lời\s*giải|Hướng\s*dẫn(?:\s*giải)?|Giải(?:\s*thích)?|HDG|HD)(?:\s*chi\s*tiết)?\s*(?::\s*|\.\s*|$)/i;
const REPLY_RE = /^\s*Trả\s*lời\s*:?\s*/i;
const STATEMENT_RE = /^\s*([a-d])\s*[.)]\s*/;
const TF_WORD = `(Đúng|Sai|Đ|S)${NOT_LETTER}`;
const STATEMENT_ANSWER_RE = new RegExp(`^\\s*(?:ý\\s*)?([a-d])\\s*[.):–—-]*\\s*${TF_WORD}[\\s.:;,–—-]*`, 'iu');
const isBlankLine = (text) => /^[\s._…]*$/.test(text);

const truthOf = (word) => (/^đ/i.test(word) ? 'Đ' : 'S');

// ---------- Đọc từng dạng câu ----------

function tableRows(tableHtml) {
  return (tableHtml.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).map((row) =>
    [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => c[1]));
}

// Bảng "Phát biểu | Đúng | Sai". Ô Đúng/Sai có đánh dấu x thì lấy luôn làm đáp án.
function readTrueFalseTable(tableHtml) {
  const rows = tableRows(tableHtml);
  const header = (rows[0] || []).map((c) => visibleText(c).trim());
  const yes = header.findIndex((c) => /^(?:đúng|đ)$/i.test(c));
  const no = header.findIndex((c) => /^(?:sai|s)$/i.test(c));
  if (yes < 1 || no < 1) return null;

  const statements = [];
  const answers = {};
  rows.slice(1).forEach((cells) => {
    const textCells = cells.slice(0, Math.min(yes, no)).map(unwrapParagraph).filter(hasContent);
    if (!textCells.length) return;
    const joined = textCells.join(' ');
    const mark = visibleText(joined).match(/^\s*([a-h])(?:\s*[.)]\s*|\s+(?=\p{Lu}))/u);
    const key = mark ? mark[1] : 'abcdefgh'[statements.length];
    statements.push({ key, html: mark ? dropVisible(joined, mark[0].length).trim() : joined });
    const marked = (i) => /[xX×✓✔☑]/.test(visibleText(cells[i] || ''));
    if (marked(yes) !== marked(no)) answers[key] = marked(yes) ? 'Đ' : 'S';
  });
  return statements.length >= 2 ? { statements, answers } : null;
}

const OPTION_STRICT = /<strong>\s*([ABCD])\s*[.:)]\s*(?:<\/strong>)/g;
const OPTION_LOOSE = /(?<=^|[\s>])([ABCD])\s*[.:)](?=\s|<)/g;

// Vị trí 4 phương án A-B-C-D liền nhau. Lấy nhóm cuối cùng vì đề bài có thể
// nhắc tới "chất A.", "vitamin C." ở phía trước.
function findOptions(html) {
  let best = [];
  [OPTION_STRICT, OPTION_LOOSE].forEach((regex) => {
    if (best.length === 4) return;
    const marks = [...html.matchAll(regex)].map((m) => ({ key: m[1], start: m.index, end: m.index + m[0].length }));
    marks.forEach((mark, i) => {
      if (mark.key !== 'A') return;
      const run = [mark];
      marks.slice(i + 1).forEach((next) => {
        if (next.key === 'ABCD'[run.length]) run.push(next);
      });
      if (run.length >= best.length) best = run;
    });
  });
  return best.length >= 2 ? best : [];
}

function readTrueFalseAnswers(q, html) {
  const text = visibleText(html).normalize('NFC');
  const pairs = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])([a-d])\\s*[.):–—-]*\\s*${TF_WORD}`, 'giu'))];
  if (pairs.length >= 2) {
    pairs.forEach((m) => { q.answers[m[1].toLowerCase()] = truthOf(m[2]); });
    return;
  }
  const line = html && text.match(STATEMENT_ANSWER_RE);
  if (line) {
    readStatementAnswer(q, html, line);
    return;
  }
  // "Đ - S - Đ - S", "ĐSĐS", "Đúng, Sai, Đúng, Sai"
  const list = /^[ĐS\s,;.–—/-]+$/.test(text)
    ? text.match(/[ĐS]/g)
    : (text.match(new RegExp(TF_WORD, 'giu')) || []);
  if (list && list.length >= 2) list.forEach((w, i) => { q.answers['abcdefgh'[i]] = truthOf(w); });
  else if (hasContent(html)) q.explanation.push(html);
}

// "c. Sai (vì ...)" -> đáp án của ý c kèm lời giải thích của riêng ý đó
function readStatementAnswer(q, block, match) {
  const key = match[1].toLowerCase();
  q.answers[key] = truthOf(match[2]);
  q.answerKey = key;
  const rest = unwrapParens(unwrapParagraph(dropVisible(block, match[0].length)));
  if (hasContent(rest)) q.notes[key] = [rest];
}

function readAnswer(q, block, prefixLength) {
  const html = dropVisible(block, prefixLength);
  const text = visibleText(html).trim();
  if (!text) return;
  if (q.type === 'tf') {
    readTrueFalseAnswers(q, html);
    return;
  }
  const letter = visibleText(html).match(new RegExp(`^\\s*([A-D])${NOT_LETTER}[\\s.:)–—-]*`, 'u'));
  if (letter && q.type === 'mcq') {
    q.answer = letter[1];
    const rest = dropVisible(html, letter[0].length);
    if (hasContent(rest)) q.explanation.push(rest);
    return;
  }
  if (text.length <= 40) {
    q.answer = text.replace(/^=\s*/, '').replace(/\s*\.$/, '');
    return;
  }
  const number = visibleText(html).match(/^\s*([+\-−–]?\d+(?:[.,]\d+)*)\s*[.,;:]?\s+/);
  if (number) q.answer = number[1];
  q.explanation.push(number ? dropVisible(html, number[0].length) : html);
}

// ---------- Ghép thành danh sách câu hỏi nháp ----------

function finishQuestion(q, index, { cleanOption }) {
  const warnings = [];
  let contentHtml = q.stem.join(' ');
  let options = [];
  let type = q.type;
  let answer = q.answer || null;

  if (type === 'mcq') {
    const marks = findOptions(contentHtml);
    // Phần I nhưng không có phương án A-D mà đáp án là số/chữ: câu trả lời ngắn.
    if (!marks.length && answer && !/^[A-D]$/.test(answer)) type = 'short';
    else {
      const full = contentHtml;
      options = marks.map((mark, i) => ({
        key: mark.key,
        html: cleanOption(full.slice(mark.end, i + 1 < marks.length ? marks[i + 1].start : full.length)),
      }));
      if (marks.length) contentHtml = full.slice(0, marks[0].start);
      if (options.length !== 4) warnings.push('Không tách được đủ 4 đáp án A/B/C/D, vui lòng kiểm tra lại file Word.');
      options = ['A', 'B', 'C', 'D'].map((key) => options.find((o) => o.key === key) || { key, html: '' });
      if (!answer) warnings.push('Chưa thấy dòng "Đáp án: ..." của câu này, vui lòng chọn đáp án đúng.');
    }
  }
  if (type === 'tf') {
    options = q.statements.map((s) => {
      const note = (q.notes[s.key] || []).join(' ');
      return { key: s.key, html: s.html, ...(note ? { explanationHtml: note } : {}) };
    });
    answer = formatTrueFalse(q.answers, options.map((o) => o.key)) || null;
    if (options.length < 2) warnings.push('Không tách được các ý a, b, c, d, vui lòng kiểm tra lại file Word.');
    const missing = options.filter((o) => !q.answers[o.key]).map((o) => o.key);
    if (missing.length) warnings.push(`Chưa thấy đáp án Đúng/Sai của ý ${missing.join(', ')}, vui lòng chọn.`);
  }
  if (type === 'short' && !answer) warnings.push('Chưa thấy dòng "Đáp án: ..." của câu này, vui lòng nhập đáp án.');

  const everything = [contentHtml, ...options.map((o) => o.html + (o.explanationHtml || '')), ...q.explanation].join('');
  if (everything.includes('data-missing-formula')) {
    warnings.push('Có công thức chưa chuyển đổi được (thiếu LibreOffice hoặc lỗi chuyển đổi) - vui lòng chèn lại công thức.');
  }

  return {
    tempId: `import-${index}`,
    type,
    tag: q.topic,
    topic: q.topic,
    qNum: q.qNum,
    contentHtml: cleanOption(contentHtml),
    options,
    suggestedAnswer: answer,
    explanationHtml: q.explanation.join(' ').trim() || null,
    level: q.level,
    warnings,
  };
}

// `helpers`: { cleanOption, parseAnswerKey } dùng chung với bộ tách đề cũ.
function parseStructuredExam(html, helpers) {
  const blocks = splitBlocks(html);
  const texts = blocks.map((b) => visibleText(b).normalize('NFC').trim());
  const hasTypedNumbers = texts.some((t) => QUESTION_RE.test(t));

  const questions = [];
  const answerKeys = {};
  let part = null;
  let topic = DEFAULT_TOPIC;
  let level = null;
  let inAnswerKey = false;
  let lastNum = 0;
  let q = null;

  const complete = () => !q || q.stage !== 'stem';

  blocks.forEach((block, i) => {
    const text = texts[i];
    const isTable = /^<table/i.test(block);

    if (!isTable) {
      const heading = partFromHeading(text);
      if (heading) {
        part = heading;
        level = null;
        lastNum = 0;
        q = null;
        return;
      }
      if (/^BẢNG\s*ĐÁP\s*ÁN/i.test(text)) {
        inAnswerKey = true;
        q = null;
      }
    }
    if (!part) return;
    if (inAnswerKey) {
      (answerKeys[part] || (answerKeys[part] = [])).push(block);
      return;
    }

    if (!isTable) {
      if (/^[\s*–—-]*HẾT[\s*.–—-]*$/i.test(text) || levelLegend(text)) return;

      const cau = text.match(QUESTION_RE);
      const num = !cau && !hasTypedNumbers && text.match(NUMBER_RE);
      const start = cau || (num && Number(num[1]) === lastNum + 1 ? num : null);
      if (start) {
        // Đếm trên chữ gốc của đoạn (chưa cắt khoảng trắng đầu dòng).
        const lead = visibleText(block).length - visibleText(block).trimStart().length;
        lastNum = Number(start[1]);
        q = {
          type: part,
          qNum: lastNum,
          topic,
          level: inlineLevel(text) || level,
          stem: [],
          statements: [],
          answers: {}, // đúng/sai: { a: 'Đ' }
          notes: {}, // đúng/sai: lời giải thích của từng ý
          answerKey: null,
          answer: null,
          explanation: [],
          stage: 'stem', // 'stem' -> 'answer' -> 'explain'
        };
        questions.push(q);
        const stem = stripInlineLevel(dropVisible(block, lead + start[0].length));
        if (hasContent(stem)) q.stem.push(stem);
        return;
      }

      const levelHeading = levelFromHeading(text);
      if (levelHeading?.level) {
        if (levelHeading.explicit && q && !complete()) q.level = levelHeading.level;
        else level = levelHeading.level;
        return;
      }
      const topicHeading = complete() && text.length <= 150 && text.match(TOPIC_RE);
      if (topicHeading) {
        topic = topicHeading[1].trim();
        q = null;
        return;
      }
    }

    if (!q) return;

    if (isTable) {
      const table = q.stage === 'stem' && readTrueFalseTable(block);
      if (table) {
        q.type = 'tf';
        q.statements = table.statements;
        Object.assign(q.answers, table.answers);
        return;
      }
      // Bảng ô trống "Trả lời: [ ][ ][ ][ ]" để học sinh viết tay trên giấy.
      if (REPLY_RE.test(text) && isBlankLine(text.replace(REPLY_RE, ''))) return;
      (q.stage === 'stem' ? q.stem : q.explanation).push(block);
      return;
    }

    const raw = visibleText(block);
    const answer = raw.match(ANSWER_RE);
    if (answer && q.stage !== 'explain') {
      q.stage = 'answer';
      readAnswer(q, block, answer[0].length);
      return;
    }
    const explain = raw.match(EXPLAIN_RE);
    if (explain) {
      q.stage = 'explain';
      const rest = dropVisible(block, explain[0].length);
      if (hasContent(rest)) q.explanation.push(rest);
      return;
    }

    if (q.stage === 'stem') {
      if (REPLY_RE.test(raw) && isBlankLine(raw.replace(REPLY_RE, ''))) return;
      const statement = q.type === 'tf' && raw.match(STATEMENT_RE);
      if (statement && statement[1] === 'abcd'[q.statements.length]) {
        q.statements.push({ key: statement[1], html: unwrapParagraph(dropVisible(block, statement[0].length)) });
      } else if (q.statements.length) {
        q.statements[q.statements.length - 1].html += ` ${block}`;
      } else {
        q.stem.push(block);
      }
      return;
    }

    const statementAnswer = q.type === 'tf' && raw.normalize('NFC').match(STATEMENT_ANSWER_RE);
    if (statementAnswer && !q.answers[statementAnswer[1].toLowerCase()]) {
      readStatementAnswer(q, block, statementAnswer);
    } else if (q.type === 'tf' && q.stage === 'answer' && q.answerKey) {
      (q.notes[q.answerKey] || (q.notes[q.answerKey] = [])).push(block);
    } else {
      q.explanation.push(block);
    }
  });

  if (answerKeys.mcq) {
    const { answerMap } = helpers.parseAnswerKey(answerKeys.mcq.join(' '));
    questions.forEach((item) => {
      if (item.type === 'mcq' && !item.answer) item.answer = answerMap[item.qNum] || null;
    });
  }
  return questions.map((item, i) => finishQuestion(item, i, helpers));
}

module.exports = { parseStructuredExam, partFromHeading };
