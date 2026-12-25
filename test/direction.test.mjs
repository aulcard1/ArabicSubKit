import test from 'node:test';
import assert from 'node:assert/strict';
import { directionalSubtitleLine, normalizeSubtitleDirection, subtitleDirection } from '../dist/index.js';

const rlm = '\u200f';
const header = '1\r\n00:00:01,000 --> 00:00:03,000\r\n';
function expectCue(input, expected, format = 'srt') {
  const actual = normalizeSubtitleDirection(input, format);
  assert.equal(actual, expected);
  assert.equal(normalizeSubtitleDirection(actual, format), expected);
}

test('an Arabic introduction determines direction even before a long Latin title', () => {
  assert.equal(subtitleDirection('<i>مع Christopher Nolan</i>'), 'rtl');
  assert.equal(directionalSubtitleLine('مع Christopher Nolan'), rlm + 'مع Christopher Nolan');
  assert.equal(subtitleDirection('Christopher Nolan مع'), 'auto');
  assert.equal(subtitleDirection('Time ١٢:٣٠'), 'ltr');
});

test('legacy stops and parentheses return to the correct edge exactly once', () => {
  for (const [bad, good] of [
    ['.الموعد 12:30', 'الموعد 12:30.'],
    ['،وصل الجميع', 'وصل الجميع،'],
    ['؟هل أنت بخير', 'هل أنت بخير؟'],
    ['<i>.أهلاً</i>', '<i>أهلاً.</i>'],
    ['<i>من (عمر<)/i></i>', '<i>من (عمر)</i>'],
    ['<b>من (عمر<)/b>', '<b>من (عمر)</b>'],
    [')أحمد(', '(أحمد)'],
    ['.لـ (عمر) و(محمد)', 'لـ (عمر) و(محمد).'],
    ['.لـ (عمر) و(محمد', 'لـ (عمر) و(محمد.'],
    ['.(لـ (عمر) و(محمد', 'لـ (عمر) و(محمد).'],
    ['عمر) جاء مع (محمد)).', '(عمر) جاء مع (محمد).'],
    ['،)هل قابلت (جيم', 'هل قابلت (جيم)،'],
    ['قالوا) شيئًا(', '(قالوا) شيئًا'],
  ]) {
    assert.equal(directionalSubtitleLine(bad), rlm + good);
    assert.equal(directionalSubtitleLine(rlm + bad), rlm + good);
    assert.equal(directionalSubtitleLine(rlm + good), rlm + good);
  }
});

test('valid punctuation, numbers, control characters and ambiguous orphan marks are preserved', () => {
  for (const text of ['...انتظر', '…انتظر', '.5 درجة', '.٥ درجة', '12:30 صباحًا.',
    '(رأي (زيد) في الكتاب).', 'متى؟', '،أهلاً!', '(تتمة السطر', 'إلى اللقاء).',
    '(زيد) قابل (علي (حمد', '<b>قال</b> لها (تعالي)', 'مرحبًا <i>بك</i>.']) {
    const actual = directionalSubtitleLine(text);
    assert.equal(actual.replace(/^\u200f/u, ''), text);
    assert.equal(directionalSubtitleLine(actual), actual);
  }
  for (const text of ['\u200e.الآن', '\u2067مثال \u2066ABC\u2069 هنا\u2069',
    'قال\u061c: نعم', '\u202b.اسم\u202c', 'English (only).'])
    assert.equal(directionalSubtitleLine(text), text);
});

test('cross-line names and nested pairs stay intact while displaced brackets can span a break', () => {
  for (const [first, second] of [
    ['(قال (سامي', 'حسن) شيئًا)'], ['(علي)، (بيل', 'كوسبي)، (نانسي)'],
    ['(أحمد', 'محمد) هنا'], ['الوقت (12:30', 'بتوقيت الرياض)؟']
  ]) expectCue(header + first + '\r\n' + second, header + rlm + first + '\r\n' + rlm + second);
  expectCue(header + '(اليوم نلتقي\r\nهنا مع (سامي\r\n',
    header + 'اليوم نلتقي\r\n' + rlm + 'هنا مع (سامي)\r\n');
  expectCue(header + '(اسمي (سامي\r\nوجئت اليوم', header + rlm + 'اسمي (سامي)\r\nوجئت اليوم');
});

test('a wrapped comma can join the preceding row but cannot cross a cue or a stop', () => {
  expectCue(header + 'تعرف الطريق\r\n، أليس كذلك؟', header + rlm + 'تعرف الطريق،\r\n' + rlm + 'أليس كذلك؟');
  expectCue(header + 'تعرف الطريق.\r\n، أليس كذلك؟', header + rlm + 'تعرف الطريق.\r\n' + rlm + '، أليس كذلك؟');
  const breakAt = '\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n';
  expectCue(header + 'تعرف الطريق' + breakAt + '، أليس كذلك؟',
    header + 'تعرف الطريق' + breakAt + rlm + '، أليس كذلك؟');
});

test('WebVTT notes, identifiers, styling and settings retain their original bytes', () => {
  const prefix = 'WEBVTT\r\n\r\nNOTE عنوان\r\n00:00.000 --> 00:01.000\r\n.اختبار\r\n\r\n' +
    'STYLE\r\n::cue { color: blue }\r\n\r\nمعرّف؟\r\n00:01.000 --> 00:02.000 align:end\r\n';
  expectCue(prefix + '<i>.الآن</i>\r\n', prefix + rlm + '<i>الآن.</i>\r\n', 'vtt');
  expectCue(prefix + '<v Sam>عند <00:01.500>الباب؟', prefix + rlm + '<v Sam>عند <00:01.500>الباب؟', 'vtt');
});

for (const format of ['ass', 'ssa']) {
  test(format + ' dialogue retains override tags, line breaks, drawings and karaoke', () => {
    const prefix = '[Events]\r\nFormat: Start, End, Text\r\nDialogue: 0:00:01.00,0:00:03.00,';
    const style = '{\\pos(10,30)}';
    expectCue(prefix + style + '.الآن\\NEnglish\\n)سامي(',
      prefix + rlm + style + 'الآن.\\NEnglish\\n' + rlm + '(سامي)', format);
    for (const tag of ['{\\p1}', '{\\kf20}', '{\\ko30}', '{\\K30}', '{\\kt 80}', '{\\p01}', '{\\an8\\k50}'])
      expectCue(prefix + tag + '.الآن', prefix + tag + '.الآن', format);
  });
}

test('an existing leading or trailing RLM does not block a repair or multiply marks', () => {
  for (const [before, after] of [[rlm, rlm], [rlm, ''], ['', rlm]]) {
    const expected = before + 'مع (علي).' + after;
    assert.equal(directionalSubtitleLine(before + '.(مع (علي' + after), expected);
    assert.equal(directionalSubtitleLine(expected), expected);
  }
});

test('cue identifiers that resemble metadata stay usable', () => {
  for (const id of ['WEBVTT', 'STYLE', 'REGION', 'NOTE123', 'note']) {
    const prefix = 'WEBVTT\n\n' + id + '\n00:01.000 --> 00:02.000\n';
    expectCue(prefix + '؟هل أنت هنا', prefix + rlm + 'هل أنت هنا؟', 'vtt');
  }
  const notes = 'WEBVTT\n\nNOTE\tالعنوان\n00:01.000 --> 00:02.000\n؟هل أنت هنا';
  expectCue(notes, notes, 'vtt');
});

test('ASS indentation is accepted and event formats do not leak into another section', () => {
  const prefix = '  [eVeNtS]\t\n  fOrMaT: Start, End, Text\n\tDIalOGue: 0:00:01.00,0:00:02.00,';
  const suffix = '\n[Other]\n[Events]\nDialogue: 0:00:01.00,0:00:02.00,.دعني';
  expectCue(prefix + '.الآن' + suffix, prefix + rlm + 'الآن.' + suffix, 'ass');
});

test('a possible second punctuation repair is left for review', () => {
  const input = '(،الآن (عمر';
  assert.equal(directionalSubtitleLine(input), rlm + input);
  assert.equal(directionalSubtitleLine(rlm + input), rlm + input);
});

test('ASS defaults and literal backslashes do not hide ordinary dialogue', () => {
  const prefix = '[Events]\nDialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,';
  expectCue(prefix + '.مرحبًا', prefix + rlm + 'مرحبًا.', 'ass');
  const style = '{\\fnC:\\New Font}';
  expectCue(prefix + style + '.مرحبًا', prefix + rlm + style + 'مرحبًا.', 'ass');
  const literal = 'الملف C:\\k50 هنا.';
  expectCue(prefix + literal, prefix + rlm + literal, 'ass');
});
