// 챗봇 시험: node chatbot-test.js [보기]   가짜 자료로 chatbot-questions.txt의 질문을 모두 묻고 답을 확인한다
// 회사 자료는 없다. 날짜는 2026년 12월 31일(목)로 고정한다
const fs = require('fs'), path = require('path'); eval(fs.readFileSync(path.join(__dirname, process.env.BOT || 'chatbot.js'), 'utf8'));
const NOW = new Date(process.env.DAY || '2026-12-31T10:00'), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const G = [['F280', 'F280', 484, 1500, ['VCF280', 'VCF280M']], ['F280(안장25)', 'F280', 513, 900, ['VCI365']], ['F280(안장15)', 'F280', 513, 700, ['VCD240']], ['F268', 'F268', 513, 900, ['VCI300']], ['D400', 'D400', 389, 1900, ['VCD400M']], ['D480', 'D480', 447, 650, ['VCE600', 'VCE650']], ['D480(안장25)', 'D480', 513, 1300, ['VCDH600']], ['D480(안장15)', 'D480', 513, 900, ['VCDH580M']], ['I6(안장25)', 'I6', 513, 250, ['VCIS540M']], ['J7', 'J7', '', 600, ['VCJ7D']], ['85T-21', '85T-21', 513, 400, ['85T-21(H/C)']]];
const MC = i => 'MCV99' + (101 + i), MD = i => 'MDV98' + (101 + i), of = m => G.findIndex(g => g[4].includes(m)), models = G.flatMap(g => g[4]), days = {}, po = [];
let n = 0; for (let d = new Date(2026, 0, 2); d <= new Date(2027, 0, 29); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
  if ([0, 6].includes(d.getDay())) continue; const k = iso(d); days[k] = [0, 1, 2].map(j => { const i = (n * 5 + j * 4) % models.length; return [models[i], 40 + (n * 7 + j * 13) % 6 * 20, +(j === 2), MC(of(models[i])), MD(of(models[i]))] }); n++;
  if (k >= '2026-12-31' && k <= '2027-01-08') for (const [m, q] of days[k]) for (const f of [MC, MD]) po.push({ row: po.length + 2, order: '가짜', code: f(of(m)), model: m, q, d: k });
}
const mon = m => Object.entries(days).filter(([d]) => d.startsWith(m)).flatMap(x => x[1]).reduce((a, r) => a + r[1], 0);
const years = Object.fromEntries([2023, 2024, 2025].map((y, a) => [y, Array.from({ length: 12 }, (_, i) => 4000 + a * 500 + i * 37 % 11 * 100)])); for (const y of [2026, 2027]) years[y] = Array.from({ length: 12 }, (_, i) => mon(`${y}-${String(i + 1).padStart(2, '0')}`));
const D = { stock: G.map(([a, g, h, t, ms], i) => ['가짜' + (i + 1), a, String(h), t, po.filter(r => r.code === MC(i)).reduce((x, r) => x + r.q, 0), g, [MC(i)], ms.join(', '), i + 5]), po, days, years, codes: G.map(([a, , h, , ms], i) => [MC(i), a, h, ms.map(m => [m, MD(i), ''])]), prod: { '2026-12-31': { MCV09997: '1/1', MDV98101: '12/20', MDV98103: '12/21', [MC(0)]: '12/18' } }, at: { '2026-12-31MDV99997': '2026-12-30 10:00:00' }, asof: '2026-12-29' };
const mr = (id, k, name, mk, ton, maker, made, sh = '', x = '') => [id, k, name, mk, '', ton, maker, made.slice(0, 4), '', x, 'A-' + id.slice(-2), '', made, '1', 'PP', '60', sh, 'A'];
const M = { ok: true, photos: [], molds: [mr('AAA00001', '전조', '280 전조', '280-484, 400-389', '650', '가짜금형', '2015-03-02', '120,000 / 500,000'), mr('AAA00002', '전조', '480-280', '480-513, 280-513', '850', '시험금형', '2009-05-12', '510,000 / 500,000'), mr('AAA00003', '전조', '400', '400-390', '650', '가짜금형', '2021-11-30'), mr('AAA00004', '전조', '480', '480-447', '650', '가짜금형', '2019'), mr('AAA00005', '전조', '280 옛것', '280-513', '650', '시험금형', '2001-01-01', '', '폐기'), mr('AAA00006', '카바', 'VCF280 카바', '', '450', '가짜금형', '2012'), mr('AAA00007', '전조', '268', '268-513', '650', '가짜금형', '2018-07-01', '430,000 / 500,000')], repairs: [['r1', 'AAA00004', '금형 본체', '가짜 이유', '', '', '2026-12-24', '가짜업체', '2027-01-05', '', ''], ['r2', 'AAA00001', '금형 본체', '가짜 고장', '2026-12-28', '2027-01-07', '', '', '', '', ''], ['r3', 'AAA00002', '금형 본체', '가짜 균열', '', '', '2026-10-01', '가짜업체', '', '2026-10-20', '']] };
const X = Chatbot.shape(D, { s: 'live', at: '가짜' }, M);
// 정보 탭 가짜 자료. 이름이 '정보 열림'이나 '정보 탭'으로 시작하는 묶음은 비밀번호를 넣은 뒤로 본다
const BOX = Chatbot.shapeBox({ conf: { rows: [['가짜 묶음', [{ n: '1', t: '가짜 소화기 점검', c: '가짜 확인', d: '가짜 점검 일지', s: 3, f: [[0, '가짜양식.xlsx']] }, { n: '2', t: '가짜 작업 표준서', c: '', d: '가짜 표준서', s: 0, f: [[1, '가짜표준서.pdf']] }, { n: '3', t: '가짜 금형 대장', c: '', d: '가짜 대장', s: 1, f: [] }, { n: '4', t: '가짜 도장', c: '', d: '', s: 3, f: [], x: 1 }]]], years: [['2024', '3건', ['가짜24.pdf'], ['가짜24답.pdf'], ''], ['2025', '5건', ['가짜25.pdf'], [], '']] }, ups: [['i1', '가짜일지.pdf', 10, '2026-12-30 09:00', '1', '품질부']], marks: {}, files: [['f1', '가짜 안내서.pdf', 10, '', '2026-12-20', true, ''], ['f2', '가짜24.pdf', 10, '', '2026-12-20', false, '']] });
// 질문 파일: '# 이름 => 답에 있어야 할 말(정규식)' 아래에 질문. {가|나}는 하나씩 바꿔 넣는다. '> '로 시작하면 앞 질문에 이어 묻는다
const grow = s => { const m = s.match(/\{([^{}]*)\}/); return m ? m[1].split('|').flatMap(x => grow(s.replace(m[0], x))) : [s.replace(/\s+/g, ' ').trim()] };
let head = '', want = null, all = 0, bad = 0, ctx = { last: null }; const seen = new Set, show = process.argv[2], out = [];
for (const line of fs.readFileSync(path.join(__dirname, 'chatbot-questions.txt'), 'utf8').split('\n')) {
  if (!line.trim()) continue; if (line[0] === '#') { [head, want] = line.slice(1).split('=>').map(x => x.trim()); want = new RegExp(want); continue }
  const next = line.startsWith('> '); for (const q of grow(next ? line.slice(2) : line)) {
    if (!next) ctx = { last: null, box: /^정보 (탭|열림)/.test(head) ? BOX : null }; if (!next && seen.has(q)) { Chatbot.reply(q, X, NOW, ctx); continue } seen.add(q); let a; try { a = Chatbot.reply(q, X, NOW, ctx) } catch (e) { a = { text: '멈춤 ' + e.stack.slice(0, 200) } }
    const s = [a.text, a.body, (a.rows || []).map(r => r.slice(0, 2).join(' ')).join(' | '), a.more, a.note].filter(Boolean).join(' // '), ok = want.test(s) && !/undefined|NaN|\[object|멈춤/.test(s); all++; if (!ok) bad++; out.push(q);
    if (!ok || show === '보기' || (show && head.includes(show))) console.log(ok ? '  ' : '✗ ', `[${head}] ${next ? '↳ ' : ''}${q}\n      ${s.slice(0, 330)}`);
  }
}
// 숫자 검사: 답의 숫자를 여기서 따로 더한 값과 견준다
const add = (a, b, f = () => true) => Object.entries(days).filter(([d]) => d >= a && d <= b).flatMap(x => x[1]).filter(f).reduce((x, r) => x + r[1], 0), of280 = r => ['VCF280', 'VCF280M', 'VCI365', 'VCD240'].includes(r[0]), S = a => a.reduce((x, y) => x + y, 0), f = v => v.toLocaleString('ko-KR') + '개';
for (const [q, ...w] of [['26년 생산량', f(S(years[2026]))], ['작년 생산량', f(S(years[2025]))], ['연도별 생산량', f(S(Object.values(years).map(S)))], ['3월 생산량', f(years[2026][2])], ['2025년 3월 생산량', f(years[2025][2])], ['올해 2분기 생산량', f(S(years[2026].slice(3, 6)))], ['하반기 생산량', f(S(years[2026].slice(6)))],
  ['280 생산량', f(add('2026-01-01', '2026-12-31', of280))], ['이번 달 280 생산량', f(add('2026-12-01', '2026-12-31', of280))], ['280 6월 생산량', f(add('2026-06-01', '2026-06-30', of280))], ['지난주 생산량', f(add('2026-12-21', '2026-12-27'))], ['내년 1월 생산량', f(add('2027-01-01', '2027-01-31'))], ['최근 일주일 생산량', f(add('2026-12-25', '2026-12-31'))],
  ['작년보다 생산량 늘었어', f(S(years[2026]) - S(years[2025])), f(S(years[2025]))], ['이번 달 생산량 작년보다 많아', f(years[2026][11]), f(years[2025][11]), f(Math.abs(years[2026][11] - years[2025][11]))], ['작년 월평균 생산량', f(Math.round(S(years[2025]) / 12))], ['올해 생산량 제일 많은 달', f(Math.max(...years[2026]))], ['2월까지 생산량', f(S(years[2026].slice(0, 2)))],
  ['올해 몇 개 나갔어', f(add('2026-01-01', '2026-12-31'))], ['280 지난달 몇 개 나갔어', f(add('2026-11-01', '2026-11-30', of280))], ['다음 달 수출', f(add('2027-01-01', '2027-01-31', r => r[2]))], ['280 안장25 재고', f(D.stock[1][3] - D.stock[1][4])], ['재고 총 몇 개야', f(S(D.stock.map(s => s[3] - s[4])))], ['다음 주 발주', f(add('2027-01-04', '2027-01-10'))]]) {
  const a = Chatbot.reply(q, X, NOW, { last: null }), s = [a.text, a.body, ...(a.rows || []).flat()].join(' '), miss = w.filter(v => !new RegExp(`(^|[^\\d,])${v}`).test(s)); all++; if (miss.length) { bad++; console.log('✗ ', `[숫자] ${q}: ${miss} 이어야 하는데\n      ${s.slice(0, 200)}`) }
}
// 남는 수: 지금 있는 총수량에서 그날까지 나갈 것만 뺀다. '나머지'는 줄이지 않고 다 보여 준다
if (!process.env.DAY) { const left1 = d => c0(D.stock[0][3] - add('2026-12-31', d, r => ['VCF280', 'VCF280M'].includes(r[0]))), c0 = v => v.toLocaleString('ko-KR') + '개';
  for (const [q, d] of [['내일 나가면 280 484 몇 개 남아', '2027-01-01'], ['1월 5일 280 484 재고', '2027-01-05'], ['1월 20일에 280 484 몇 개 남아', '2027-01-20'], ['1월 29일에 280 484 몇 개 남아', '2027-01-29']]) { const a = Chatbot.reply(q, X, NOW, { last: null }); all++; if (!a.rows?.some(r => r[1].startsWith(left1(d)))) { bad++; console.log('✗ ', `[남는 수] ${q}: ${left1(d)} 이어야 하는데 ${JSON.stringify(a.rows)}`) } }
  const k = { last: null }, a = Chatbot.reply('이번 달 발주', X, NOW, k), b = Chatbot.reply('나머지도 보여줘', X, NOW, k), e = Chatbot.reply('다음 달 발주', X, NOW, k); all++; if (!(a.rows.length === 8 && b.rows.length > 8 && !b.more && e.rows.length === 8)) { bad++; console.log('✗  [나머지]') } }
// 형명별 자료가 11월 26일부터만 있을 때: 나간 수량은 월 합계로 답해야 한다
{ const Y = Chatbot.shape({ ...D, days: Object.fromEntries(Object.entries(days).filter(([d]) => d >= '2026-11-26')) }, { s: 'live', at: '가짜' }, M);
  for (const [q, v] of [['올해 몇 개 나갔어', f(S(years[2026]))], ['지난달 몇 개 나갔어', f(years[2026][10])], ['3월에 몇 개 나갔어', f(years[2026][2])]]) { const a = Chatbot.reply(q, Y, NOW, { last: null }); all++; if (!a.text.includes(v)) { bad++; console.log('✗ ', `[일부 자료] ${q}: ${v} 이어야 하는데 ${a.text}`) } } }
if (show === '목록') fs.writeFileSync(process.argv[3], out.map((q, i) => `${i + 1}. ${q}`).join('\n'));
console.log(`질문 ${all}개, 틀림 ${bad}개`); process.exitCode = bad ? 1 : 0;
module.exports = { D, M, X, NOW };
