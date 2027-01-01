// 챗봇: 화면 왼쪽 아래에 떠 있는 로봇. 정해진 종류의 질문에 자료의 숫자로만 답하고, 아무것도 고치지 않는다.
// [사용자 지시] 챗봇은 인트라넷에 절대 영향을 주지 않는다. 재고, 발주 등 어떤 것도 고치지 않고 보여 주기만 한다.
//   쓰기 요청, 직접 통신, 저장, 화면 자료 바꾸기를 넣지 말 것. 예외는 아래 LOG(질문 기록 시트)와 게임한 날짜(DAYKEY) 둘뿐이다
// 저장소가 공개라서 이 파일에는 회사 자료를 적지 않는다. 숫자는 로그인한 화면이 내놓는 window.__bot에서 읽는다.
//   __bot.data() = {D, L} 인트라넷 화면의 자료,  __bot.mold() = 금형 정보(mold_get) 응답
(() => {
const LOW = 300, MAXROW = 8;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const show = s => { const d = new Date(s + 'T00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})` };
const num = v => typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, '')) || 0;
const c = v => v.toLocaleString('ko-KR') + '개';
const left = s => s.total - s.out;
const sum = a => a.reduce((x, r) => x + r.qty, 0);
// 받침에 맞는 조사: jo('400-389', '을', '를')
const jo = (s, a, b) => { const x = s.trim().slice(-1), k = x.charCodeAt(0); return s + ((k >= 0xac00 && k <= 0xd7a3 ? (k - 0xac00) % 28 : /[013678LMNR]/i.test(x)) ? a : b) };
const uniq = a => [...new Set(a)];

// 제작일은 적는 모양이 여러 가지라 2009-05-12처럼 맞춘다. 제작일이 없으면 제작 연도만 쓴다
const made = (d, y) => { const m = String(d || '').match(/((?:19|20)\d\d)(?:[-./년\s]*(\d{1,2}))?(?:[-./월\s]*(\d{1,2}))?/) || String(y || '').match(/((?:19|20)\d\d)/); return m ? [m[1], m[2]?.padStart(2, '0'), m[2] && m[3]?.padStart(2, '0')].filter(Boolean).join('-') : '' };
// ---------- 자료를 한 모양으로 맞춘다 ----------
function shape(D, L, M) {
  const stock = D.stock.map(r => ({ id: r[0], name: r[1], h: String(r[2] || ''), total: num(r[3]), out: num(r[4]), group: String(r[5] || r[1]).toUpperCase(), codes: r[6] || [], models: String(r[7] || '').split(/,\s*/).filter(Boolean), sad: (String(r[1]).match(/안장\s*(\d+)/) || [])[1] || '' }));
  for (const s of stock) s.label = s.h && !s.name.includes(s.h) ? `${s.name} ${s.h}` : s.name;
  const kind = code => /^MCV/.test(code) ? '전조' : /^MDV/.test(code) ? '카바' : '';
  const firm = D.po.map(r => ({ date: r.d, model: r.model, code: r.code, kind: kind(r.code), qty: num(r.q), t: '확정' })).filter(r => r.kind);
  const days = new Set(firm.map(r => r.date)), plan = [];
  for (const d in D.days) for (const [model, q, x, j, k] of D.days[d]) plan.push({ date: d, model, code: j || '', kind: '전조', qty: num(q), exp: !!num(x) }, { date: d, model, code: k || '', kind: '카바', qty: num(q), exp: !!num(x) });
  const out = { stock, firm, plan, days, years: D.years || {}, codes: D.codes || [], miss: D.miss, at: L.at || '', asof: D.asof || '', prod: D.prod || {}, old: D.forms?.PROD || {}, marks: D.at || {} };
  if (M) {
    const RF = ['id', 'm', 'part', 'why', 'got', 'plan', 'out', 'shop', 'due', 'back', 'memo'];
    out.molds = M.molds.filter(r => r[0] && r[9] !== '지움').map(r => { const p = String(r[16] || '').split('/').map(x => x.trim()); return { id: r[0], kind: r[1] || '전조', name: r[2] || '', makes: String(r[3] || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean), ton: r[5] || '', maker: r[6] || '', year: r[7] || '', made: made(r[12], r[7]), scrap: !!r[9], shot: p.length > 1 ? num(p[0]) : 0, limit: num(p[p.length - 1]), sad: r[4] || '', check: r[8] || '', asset: r[10] || '', cav: r[13] || '', mat: r[14] || '', ct: r[15] || '', grade: r[17] || '' } });
    const all = M.repairs.map(r => Object.fromEntries(RF.map((f, i) => [f, r[i] || ''])));
    out.repairs = all.filter(r => r.out && !r.back); out.need = all.filter(r => !r.out && !r.back); out.fixed = all.filter(r => r.back); // 수리 나감 / 수리 필요와 나갈 예정 / 수리 완료
  }
  return out;
}

// ---------- 질문 읽기 ----------
// 날짜: {from,to,label,text:질문에 적힌 글,day:하루인지}, 없는 날짜면 {bad}
function when(q, now) {
  const y = now.getFullYear(), mk = (text, a, b, label) => ({ text, from: iso(a), to: iso(b), label: label || show(iso(a)), day: iso(a) === iso(b) });
  const near = a => a.sort((p, r) => Math.abs(p - now) - Math.abs(r - now))[0];
  const month = (text, yy, mo) => mk(text, new Date(yy, mo, 1), new Date(yy, mo + 1, 0), `${new Date(yy, mo, 1).getFullYear() === y ? '' : new Date(yy, mo, 1).getFullYear() + '년 '}${new Date(yy, mo, 1).getMonth() + 1}월`);
  const wk = q.match(/(지난|저번|이번|다음)?\s*(?:주\s*)?주말/);
  if (wk) { const a = plus(now, 5 - (now.getDay() + 6) % 7 + ({ 지난: -7, 저번: -7, 다음: 7 }[wk[1]] || 0)), b = plus(a, 1); return mk(wk[0], a, b, `주말(${show(iso(a))}~${show(iso(b))})`) }
  const me = q.match(/(?:이번\s*달|이달)\s*말|(?<!\d\s*)월말/); if (me) { const d = new Date(y, now.getMonth() + 1, 0); return mk(me[0], d, d) }
  const ny = q.match(/새해|연말|내년(?!\s*\d)/); if (ny) { const n = ny[0] === '새해' && now.getMonth() < 6 ? y : y + 1; return ny[0] === '연말' ? mk(ny[0], new Date(y, 11, 31), new Date(y, 11, 31)) : mk(ny[0], new Date(n, 0, 1), new Date(n, 11, 31), `${n}년`) }
  const was = /나갔|나간|갔어|했어|했나|했지|했냐|했니|만들었|만든|생산(?!\s*(?:계획|예정|할|해야))/.test(q), Y = x => x ? +x : y, mon = (yy, a, b) => [new Date(yy, a, 1), new Date(yy, b + 1, 0)];
  let m = q.match(/(?:(20\d\d)\s*년\s*)?(지난|저번|이번|다음)?\s*([1-4]?)\s*(?:\/\s*4\s*)?분기/);
  if (m && (m[2] || m[3])) { const k = m[3] ? m[3] - 1 : Math.floor(now.getMonth() / 3) + ({ 지난: -1, 저번: -1, 다음: 1 }[m[2]] || 0), [a, b] = mon(Y(m[1]), k * 3, k * 3 + 2); return mk(m[0], a, b, `${a.getFullYear()}년 ${a.getMonth() / 3 + 1}분기`) }
  if ((m = q.match(/(?:(20\d\d)\s*년\s*)?(상|하)반기/))) { const k = m[2] === '상' ? 0 : 6; return mk(m[0], ...mon(Y(m[1]), k, k + 5), `${Y(m[1])}년 ${m[2]}반기`) }
  if ((m = q.match(/(20\d\d)\s*년\s*(이번\s*달|같은\s*달|이맘때|요맘때)/))) return month(m[0], +m[1], now.getMonth());
  if ((m = q.match(/(?:(20\d\d)\s*년\s*)?(\d{1,2})\s*월\s*(초|중순|하순|말)(?!일)/)) && m[2] >= 1 && m[2] <= 12) { const mo = m[2] - 1, yy = m[1] ? +m[1] : near([y - 1, y, y + 1].map(x => new Date(x, mo, 15)).filter(d => !was || d <= now || d.getMonth() === now.getMonth())).getFullYear(), [a, b] = { 초: [1, 10], 중순: [11, 20], 하순: [21, 0], 말: [21, 0] }[m[3]]; return mk(m[0], new Date(yy, mo, a), b ? new Date(yy, mo, b) : new Date(yy, mo + 1, 0), `${yy === y ? '' : yy + '년 '}${mo + 1}월 ${m[3]}`) }
  if ((m = q.match(/(최근|지난|앞으로)\s*(?:(\d{1,3})\s*(일|주|개월|달)|(일주일|보름|한\s*달|두\s*달|세\s*달))(?:\s*(?:동안|간))?/))) {
    const k = m[4] ? { 일주일: [7], 보름: [15], 한달: [0, 1], 두달: [0, 2], 세달: [0, 3] }[m[4].replace(/\s/g, '')] : { 일: [+m[2]], 주: [m[2] * 7], 개월: [0, +m[2]], 달: [0, +m[2]] }[m[3]], s = m[1] === '앞으로' ? 1 : -1, e = new Date(y, now.getMonth() + s * (k[1] || 0), now.getDate() + s * k[0]);
    return s > 0 ? mk(m[0], now, e, `앞으로 ${m[0].replace(/앞으로\s*/, '')}`) : mk(m[0], plus(e, 1), now, `최근 ${m[0].replace(/(최근|지난)\s*/, '')}`);
  }
  m = q.match(/(?:(20\d\d)\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일|(?<![\d\-A-Za-z])(\d{1,2})\/(\d{1,2})(?!\d)/);
  if (m) {
    const mo = +(m[2] || m[4]), da = +(m[3] || m[5]);
    const a = (m[1] ? [+m[1]] : [y - 1, y, y + 1]).map(x => new Date(x, mo - 1, da)).filter(d => d.getMonth() === mo - 1 && d.getDate() === da && (m[1] || !was || d <= now));
    return a.length ? (d => mk(m[0], d, d))(near(a)) : { bad: true };
  }
  m = q.match(/(?:(20\d\d)\s*년\s*)?(\d{1,2})\s*월/);
  if (m) { const mo = +m[2]; if (mo < 1 || mo > 12) return { bad: true }; return month(m[0], m[1] ? +m[1] : near([y - 1, y, y + 1].map(x => new Date(x, mo - 1, 15)).filter(d => !was || d <= now || (d.getFullYear() === y && mo - 1 === now.getMonth()))).getFullYear(), mo - 1) }
  for (const [re, k] of [[/그저께|그제/, -2], [/어제/, -1], [/내일\s*모레|모레/, 2], [/내일/, 1], [/오늘/, 0]]) if ((m = q.match(re))) return mk(m[0], plus(now, k), plus(now, k));
  // 요일: 주를 안 적으면 다가오는 그 요일, 지난 일을 물으면 지나간 그 요일
  if ((m = q.match(/(?:(지지난|지난|저번|이번|다다음|다음)\s*(주)?\s*)?([월화수목금토일])요일/))) {
    const i = '월화수목금토일'.indexOf(m[3]), t = (now.getDay() + 6) % 7, old = /지난|저번/.test(m[1] || '');
    const k = m[2] || /다음/.test(m[1] || '') ? i - t + (m[1] === '지지난' ? -14 : old ? -7 : { 다음: 7, 다다음: 14 }[m[1]] || 0) : old || (!m[1] && (was || /였/.test(q))) ? -((t - i + 7) % 7 || (old ? 7 : 0)) : (i - t + 7) % 7;
    return mk(m[0], plus(now, k), plus(now, k));
  }
  if ((m = q.match(/(\d{1,2})\s*일\s*(뒤|후|전)/))) { const k = m[2] === '전' ? -m[1] : +m[1]; return mk(m[0], plus(now, k), plus(now, k)) }
  // 5일처럼 날만 적으면 다가오는 그날
  if ((m = q.match(/(?<!\d)(\d{1,2})\s*일(?!\s*(동안|간|치|정도))/))) {
    const da = +m[1], old = /나갔|갔어|했어|였/.test(q), a = [0, 1, 2, 3].map(x => new Date(y, now.getMonth() + (old ? -x : x), da)).filter(d => d.getDate() === da && (old ? iso(d) <= iso(now) : iso(d) >= iso(now)));
    return a.length ? mk(m[0], a[0], a[0]) : { bad: true };
  }
  if ((m = q.match(/(지지난|지난|저번|이번|다다음|다음)\s*주/))) { const k = { 이번: 0, 다음: 7, 다다음: 14, 지지난: -14 }[m[1]] ?? -7, a = plus(now, -((now.getDay() + 6) % 7) + k); return mk(m[0], a, plus(a, 6), `${k === -7 ? '지난' : m[1]} 주(${a.getMonth() + 1}월 ${a.getDate()}일~${plus(a, 6).getMonth() + 1}월 ${plus(a, 6).getDate()}일)`) }
  if ((m = q.match(/(지난|저번|이번|다음)\s*달|이달/))) return month(m[0], y, now.getMonth() + ({ 지난: -1, 저번: -1, 다음: 1 }[m[1]] || 0));
  if ((m = q.match(/작년|지난\s*해|올해|금년|(20\d\d)\s*년/))) { const x = m[1] ? +m[1] : /작년|지난/.test(m[0]) ? y - 1 : y; return mk(m[0], new Date(x, 0, 1), new Date(x, 11, 31), `${x}년`) }
  return null;
}
const TOKEN = /M[CD]V\d{5}|\d+T-?\d+(?:PLUS)?|[A-Z]+\d+[A-Z]*(?:-\d{3})?|\dP(?:ZS\d+WD)?|\d{2,4}[A-Z]?(?:-\d{3})?/g;
const SADDLE = /안장\s*(\d+)\s*(?:mm|미리)?|(\d+)\s*(?:mm|미리)/i;
const QTY = /(\d[\d,]*)\s*개/g;
// 형명: 묶음(280), 묶음과 높이(280 513, 280-513), 안장, 발주 형명(VCF280M), 코드를 알아듣는다
function item(q, D) {
  let r = q.replace(QTY, ' ').replace(/\d+\s*년/g, ' '), sad = r.match(SADDLE); if (sad) r = r.replace(sad[0], ' ');
  const up = r.toUpperCase(), raw = up.match(TOKEN) || []; if (!raw.length && !(sad && D.stock.some(s => s.sad === (sad[1] || sad[2])))) return null;
  const hs = new Set(D.stock.map(s => s.h).filter(Boolean)), same = (g, t) => g === t || (/^\d+T$/.test(t) && g.startsWith(t + '-')) || (/^\d+$/.test(t) && g.replace(/^[A-Z]+/, '') === t);
  let height = ''; const toks = [];
  for (const x of raw) { const p = x.match(/^(.+)-(\d{3})$/); if (p && !/T$/.test(p[1])) { toks.push(p[1]); height = p[2] } else toks.push(x) }
  const grouped = t => D.stock.some(s => same(s.group, t));
  if (!height && toks.length > 1) { const i = toks.findIndex((t, i) => i && hs.has(t)); if (i > 0) height = toks.splice(i, 1)[0] }
  if (!height && toks.length === 1 && hs.has(toks[0]) && !grouped(toks[0])) { height = toks[0]; toks.length = 0 }
  const sv = sad ? sad[1] || sad[2] : '', base = m => m.toUpperCase().replace(/\(.*\)|,.*/g, '');
  const all = uniq([...D.stock.flatMap(s => s.models), ...D.firm.map(r => r.model), ...D.plan.map(r => r.model)]);
  const models = new Set, ids = new Set; let byModel = false;
  const pick = a => a.forEach(s => ids.add(s.id));
  if (!raw.length) pick(D.stock.filter(s => s.sad === sv)); else if (!toks.length) pick(D.stock.filter(s => s.h === height));
  for (const t of toks) {
    const code = D.stock.filter(s => s.codes.includes(t)); if (code.length) { pick(code); continue }
    const g = D.stock.filter(s => same(s.group, t) && (!height || s.h === height)); if (g.length) { pick(g); continue }
    const exact = all.filter(m => m.toUpperCase() === t), a = exact.length ? exact : all.filter(m => base(m) === t || (/^\d+[A-Z]?$/.test(t) && base(m).replace(/^VC[A-Z]*?(?=\d)/, '').replace(/^(\d+)[A-Z]*$/, /[A-Z]$/.test(t) ? '$&' : '$1') === t));
    if (a.length) { byModel = true; a.forEach(m => models.add(m)); const cs = new Set([...D.firm, ...D.plan].filter(r => r.kind === '전조' && models.has(r.model)).map(r => r.code)); pick(D.stock.filter(s => s.models.some(m => models.has(m)) || s.codes.some(x => cs.has(x)))) }
  }
  const got = D.stock.filter(s => ids.has(s.id)), hits = sv && got.some(s => s.sad === sv) ? got.filter(s => s.sad === sv) : got.filter(s => !sv || !s.sad);
  if (!byModel) hits.forEach(s => s.models.forEach(m => models.add(m)));
  const codes = new Set(hits.flatMap(s => s.codes));
  const order = r => byModel ? models.has(r.model) : r.kind === '전조' ? codes.has(r.code) : models.has(r.model);
  // 금형 정보의 '만드는 종류'는 280-513처럼 묶음과 높이다. 카바는 이름에만 적혀 있다
  const makes = m => { const [g, h] = m.toUpperCase().split('-'); return (byModel ? hits.some(s => same(s.group, g) && (!s.h || !h || s.h === h)) : (toks.length ? toks.some(t => same(g, t) || (/^[A-Z]+\d+$/.test(t) && t.replace(/^[A-Z]+/, '') === g)) : true) && (!height || !h || h === height)) };
  const mold = m => m.makes.length ? m.makes.some(makes) : (m.name.toUpperCase().match(/[A-Z0-9]+/g) || []).some(w => toks.some(t => same(w.replace(/[A-Z]+$/, x => /^\d/.test(w) ? '' : x), t) || w === t));
  return { asked: [raw.join(' '), sv && `안장${sv}`].filter(Boolean).join(' '), text: [...raw, sad && sad[0]].filter(Boolean), hits, order, mold, byModel, models };
}

// ---------- 계산 ----------
let maxRow = MAXROW; // '나머지도 보여줘'일 때만 잠깐 늘린다
const cut = (rows, unit = '가지') => ({ rows: rows.slice(0, maxRow), more: rows.length > maxRow ? `${rows.length - maxRow}${unit} 더 있습니다.` : '' });
// 확정 발주서가 있는 날은 확정만, 없는 날은 임시 발주서(조립계획)를 쓴다. 둘은 같은 물량이라 더하면 두 번 세게 된다
const orders = (D, from, to) => [...D.firm, ...D.plan.filter(r => !D.days.has(r.date)).map(r => ({ ...r, t: '임시' }))].filter(r => r.date >= from && r.date <= to).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
// 남은수량에는 확정 발주서가 이미 빠져 있다. 임시만 더 빼고, 날짜순으로 언제 바닥나는지 본다
function run(D, s, today, end, extra = 0) {
  const o = orders(D, today, '9999').filter(r => r.kind === '전조' && s.codes.includes(r.code)), firm = o.filter(r => r.t === '확정');
  let v = left(s) + sum(firm) - extra, first = v < 0 ? today : '';
  for (const r of o) { if (r.date > end) break; v -= r.qty; if (v < 0 && !first) first = r.date }
  return { first, v: left(s) - extra - sum(o.filter(r => r.t === '임시' && r.date <= end)), used: sum(o.filter(r => r.date <= end)) };
}
const val = v => v < 0 ? `${c(-v)} 부족` : `${c(v)} 남음`;
const group = (a, k) => { const m = new Map; for (const r of a) m.set(k(r), [...(m.get(k(r)) || []), r]); return [...m] };
const pair = a => { const j = sum(a.filter(r => r.kind === '전조')), k = sum(a.filter(r => r.kind === '카바')); return !k ? c(j) : !j ? c(k) : j === k ? `각 ${c(j)}` : `전조 ${c(j)}, 카바 ${c(k)}` };
const WRITE = /(변경해|수정해|등록해|취소해|폐기해|체크해|올려|보내|고쳐|바꿔|더해|빼|입력해|추가해|지워|저장해|적어)\s*(줘|주|라|놔)/;
// 같은 뜻으로 쓰는 말을 한 가지로 맞춘다
const SAME = [[/(?:최고|최대)\s*재고/g, '제일 많은 재고'], [/최소\s*재고/g, '제일 적은 재고'], [/(?:곧|거의|다)\s*(?:떨어질|떨어져\s*가는)(?=\s|거|것|전조)/g, '부족한'], [/수리\s*(?:를|을)?\s*(?:들어갈|들어가는|맡길|갈|나갈)(?=\s|거|것|금형|$)|수리(?:는|를|을)?\s*언제\s*(?:나가|들어가|가)(?![가-힣]*[았갔])/g, '수리 보낼'], [/(?:발주\s*)?(?:아직\s*)?(?<!(?:제일|가장)\s*)(?:(?:안|못)\s*나간|(?:출고|출하)\s*안\s*(?:된|한)|미\s*출고(?:된)?|나갈\s*(?:거|것|게)\s*(?:뭐\s*)?남(?:은|았어))(?:\s*(?:발주|거|것|게))?(?!\s*금형)/g, '남은 발주'], [/(?<!(?:제일|가장)\s*)안\s*나가는\s*(?=거|것|게|전조|형명)/g, '제일 안 나가는 '], [/(^|[^\d])(2\d)년(?!\s*(?:넘|이상|지난|지났|된|동안|전(?!조)|치))/g, '$120$2년'], [/몰드/g, '금형'], [/케이스/g, '전조'], [/커버/g, '카바'], [/고치러|수선|정비|보수/g, '수리'], [/딸리|딸려|모지라|빵꾸|펑크|얼마\s*안\s*남|거의\s*없|별로\s*없/g, '부족'], [/잔량|잔고|보유량?/g, '재고'], [/출하|납품|선적|납기/g, '출고'], [/오더/g, '발주'], [/생산\s*일정/g, '생산 계획'], [/언제\s*생산\S*|생산(?:은|을)?\s*언제\s*\S*/g, '생산 계획'], [/품번|제품\s*번호/g, '코드'], [/우선\s*순위/g, '뭐부터 만들어야'], [/인기\s*(?:많은|있는)/g, '제일 많이 나가는'], [/재질/g, '원자재'], [/캐비티/g, 'cavity'], [/(?:싸|사)이클\s*타임/g, 'CT'], [/뽑아야|뽑을|사출해야|사출할/g, '만들어야'], [/(제일|가장)?\s*급한\s*(거|것|게|건)/g, '뭐부터 만들어야']];
// 질문을 읽기 전에 다듬는다: 앞뒤에 붙은 말, 오타, 줄임말, 말끝. 뜻은 바꾸지 않는다
const NUMK = '공일이삼사오육칠팔구', TIDY = [[/[ㄱ-ㅎㅏ-ㅣ!^;…]+|~+(?=\s*$)/g, ' '], [/(\d\s*일?|요일)\s*~\s*(?=\d|[월화수목금토일]요일)/g, '$1부터 '], [/^\s*(?:(?:저기요?|저|혹시|그런데|근데|그럼\s*혹시|아니|음+|챗봇아|챗봇|봇아|로봇아|야)[\s,.]+)+/, ''], [/(?<![가-힣])혹시\s+/g, ''],
  [/제고(?=\s|$|[는은가이를도량]|현황|수량|몇|제|젤|다|전)/g, '재고'], [/발[쥬즈]|밝주/g, '발주'], [/금[영헝]|급형/g, '금형'], [/생산[랑냥]/g, '생산량'], [/전죠/g, '전조'], [/카버/g, '카바'], [/(?<![가-힣])젤(?=\s|[가-힣])|(?<=재고|금형|발주)젤(?=\s|[가-힣])/g, '제일'], [/(?<![가-힣])꺼(?=\s|$|[는은가이를?])/g, '거'], [/됬/g, '됐'],
  [/(?<![가-힣])금일/g, '오늘'], [/(?<![가-힣])(?:명일|익일|낼)(?=\s|$|발주|출고|생산|뭐|나|에)/g, '내일'], [/(?<![가-힣])전일(?=\s|$|발주|출고|생산|에)/g, '어제'], [/(?<![가-힣])전주(?=\s|$|발주|출고|생산|에)/g, '지난주'], [/(?<![가-힣])내주(?=\s|$|에|발주|출고|생산)/g, '다음 주'], [/(?<![가-힣])전월/g, '지난달'], [/(?<![가-힣])(?:익월|차월)/g, '다음 달'], [/([월화수목금토일])욜/g, '$1요일'], [/(?<![\d.])(1[0-2]|0?[1-9])\.(3[01]|[12]\d|0?[1-9])(?![\d.])(?=\s*(?:일\s*)?(?:발주|출고|뭐|나가|나갈|나간|생산|전조|카바|확정|임시))/g, '$1/$2'],
  [/(?<![가-힣])[공일이삼사오육칠팔구]{3}(?=\s|$|재고|금형|전조|카바|발주|생산|코드)/g, x => [...x].map(k => NUMK.indexOf(k)).join('')], [/\b(VC[A-Z]*)\s+(?=\d{2,3})/gi, '$1'],
  [/(?<!발)주(?:세요|실래요|시겠어요|십시오|라)/g, '줘'], [/뭐\s*인가요/g, '뭔가요'], [/(몇\s*(?:개|벌|대|가지|건|톤))\s*(?:이?[예에]요|이?인가요|이?임|이야|입니까|이?[죠지])(?![가-힣])/g, '$1야'], [/(금형\s*(?:총|전부|모두|다)?\s*몇\s*)(?:벌|대)/g, '$1개'], [/([가-힣](?:야|어|해|돼|나|가|지))\s+(?:좀\s*)?(?:알려|말해|가르쳐|보여)\s*줘[.\s]*$/, '$1'], [/어디서\s*만[들든]\S*/g, '누가 만들었어'], [/(며칠|몇\s*일)\s*(?:날\s*)?(?:에|날)\s*(?=나가|나갈|출고|발주)/g, '언제 '], [/금형\s*몇\s*개\s*찍/g, '금형 몇 번 찍'], [/금형(\s*언제\s*)(?:들어|나)(?=와|오)/g, '금형$1돌아'], [/몇\s*년\s*(?:된|됐|쓴)\s*(금형)?(?:이?야)?/g, '$1 언제 만들었어 '], [/(하루|한\s*달)에?\s*(?:보통\s*)?(?:몇\s*개|얼마나)\s*(?:씩\s*)?(?:만드|만들(?!어야))\S*/g, '$1 평균 생산량'], [/제일\s*비싼|제일\s*싼/g, '가격'], [/(\d)\s*짜리\s*(?:다|전부|모두|전체)?\s*(?:보여|알려)\s*줘/g, '$1 재고'], [/내보내면/g, '나가면']];
const tidy = q => TIDY.reduce((s, [a, b]) => s.replace(a, b), q).trim() || q;
const canon = q => SAME.reduce((s, [a, b]) => s.replace(a, b), q);
const MOLDID = /[A-Z]{3}\s*\d{5}/i, OUT = /나가면|나가도|가면|가도|보내면|맡기면|빠지면|없으면|고장\s*나면/, needMold = q => /요약|간추려|중요한\s*(거|것)|브리핑|할\s*일/.test(q) || (OUT.test(q) && /\d\D+\d/.test(q) && /문제|괜찮|지장|돼|되나/.test(q)) || MOLDID.test(q) || moldWord(q);
const moldWord = q => /금형|몰드|고치러|정비|수선|오래된|낡은|수리|고장|타발|shot|샷|톤수|못\s*만[드들]/i.test(q);

// ---------- 생산량: 인트라넷 생산량 탭과 같은 자료. 월 합계는 D.years(전조), 형명별과 날짜별은 조립계획 기록에서 더한다 ----------
const isMade = q => (/생산/.test(q) && !/수출|내수|언제\s*(?:부터\s*)?생산|생산(?:은|을)?\s*언제|생산\s*(?:해야|할|날짜|일(?!\s*(?:평균|별))|QR|계획|예정|순서|못|가능|해\s*야)|부터\s*생산/i.test(q)) || (/(?:몇\s*개|얼마나?|많이|수량|총|모두|합계).*(?:만들었|만든|찍었|찍어\s*냈|뽑았)|(?:만들었|만든|찍은|뽑은)\s*(?:개수|수량|양|전조\s*(?:몇|수량))/.test(q) && !/금형/.test(q));
function output(q, D, now, { w, w2, it, name, mine, kind, r }) {
  const today = iso(now), y = now.getFullYear(), src = '생산량 탭의 전조 수량. 조립계획서의 계획 수량이라 실제로 만든 개수와 다를 수 있습니다', nm = name ? name + ' ' : '', rowsOf = (a, b) => D.plan.filter(x => x.kind === '전조' && x.date >= a && x.date <= b && mine(x));
  const first = D.plan.reduce((m, x) => x.date < m ? x.date : m, '9999'), last = D.plan.reduce((m, x) => x.date > m ? x.date : m, ''), since = first < '9999' ? `${first.slice(0, 4)}년 ${show(first)}` : '';
  const years = Object.keys(D.years).filter(k => D.years[k].some(num)).sort(), P = (yy, a, b, label) => ({ from: iso(new Date(yy, a, 1)), to: iso(new Date(yy, b + 1, 0)), label }), Yr = k => P(+k, 0, 11, `${k}년`);
  // 어느 기간의 수량. 달이 통째로 들어가고 형명을 안 물었으면 월 합계를, 아니면 날짜별 기록을 더한다. 자료가 없는 기간은 null
  const total = p => {
    const a = new Date(p.from + 'T00:00'), b = new Date(p.to + 'T00:00'), whole = a.getDate() === 1 && plus(b, 1).getDate() === 1;
    if (!it && whole) { let v = 0, ok = false; for (let d = a; d <= b; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) { const yr = D.years[d.getFullYear()], k = `${iso(d).slice(0, 7)}`, x = yr ? num(yr[d.getMonth()]) : sum(rowsOf(k + '-01', k + '-31')); if (x) ok = true; v += x } return ok ? v : null }
    const x = rowsOf(p.from, p.to); return x.length ? sum(x) : p.to < first || p.from > last ? null : 0;
  };
  const later = p => p.to > today ? sum(rowsOf(today < p.from ? p.from : iso(plus(now, 1)), p.to)) : 0;
  const none = p => last && p.from > last ? { text: `${p.label} ${nm}생산 계획이 아직 없습니다.`, body: last ? `계획은 ${show(last)}까지 있습니다.` : '', src } : ({ text: `${p.label} ${nm}생산량 자료가 없습니다.`, body: it ? since && `형명별 생산량은 ${since}부터 있습니다.` : years.length ? `생산량은 ${years[0]}년부터 있습니다.` : '', src });
  const pct = (a, b) => b ? ` (${a >= b ? '+' : '-'}${Math.abs((a - b) / b * 100).toFixed(1)}%)` : '', more = (a, b) => a === b ? '같습니다' : `${c(Math.abs(a - b))} ${a > b ? '많습니다' : '적습니다'}${pct(a, b)}`;
  const note = kind === '카바' ? '생산량 탭에는 전조 수량만 있습니다. 카바 수량은 "이번 달 카바 발주"처럼 물어보세요.' : it && w && w.from < iso(plus(new Date(first + 'T00:00'), -7)) && w.to >= first ? `형명별 생산량은 ${since}부터 있어서 그 뒤만 더했습니다.` : '';
  const months = k => Array.from({ length: 12 }, (_, i) => P(+k, i, i, `${i + 1}월`)), yearOf = w ? w.from.slice(0, 4) : String(y), plan = p => p.from > today ? ' (계획)' : '';
  if (/불량|목표|달성|효율|가동|시간당|인당|금액/.test(q)) return { text: '생산량 탭에는 전조 수량만 있습니다. 그 자료는 챗봇에 없습니다.', asks: [['올해 생산량', '올해 생산량'], ['월별 생산량', '올해 월별 생산량'], ['연도별 생산량', '연도별 생산량']], ok: true };
  // 견주기: 두 기간을 적으면 그 둘을, 하나만 적으면 한 해 앞의 같은 기간(달은 '지난달보다'도)과 견준다
  if (/보다|대비|비교|차이|늘었|줄었|늘어|줄어|증가|감소|증감|성장/.test(q)) {
    const shift = p => { const f = s => iso(new Date(+s.slice(0, 4) - 1, +s.slice(5, 7) - 1, s.slice(8) === '31' || s === iso(new Date(+s.slice(0, 4), +s.slice(5, 7), 0)) ? 1 : +s.slice(8))), a = f(p.from), e = new Date(+p.to.slice(0, 4) - 1, +p.to.slice(5, 7), 0), whole = plus(new Date(p.to + 'T00:00'), 1).getDate() === 1; return { from: a, to: whole ? iso(e) : f(p.to), label: /^\d{4}년/.test(p.label) ? p.label.replace(/^\d{4}/, a.slice(0, 4)) : `${a.slice(0, 4)}년 ${p.label}` } };
    let a = w, b = w2;
    const full = p => /-01-01$/.test(p.from) && /-12-31$/.test(p.to); if (a && b && full(a) !== full(b)) { const [m, yy] = full(a) ? [b, a] : [a, b]; a = m; b = yy.from < m.from ? { ...shift(m) } : null } // '이번 달 생산량 작년보다'는 작년의 같은 달과 견준다
    if (!a) a = Yr(y); if (!b) {
      const prev = /보다|대비/.test(q) && w && w.to < today && !/이번|올해/.test(q);
      if (prev) { b = a; a = /-01-01$/.test(b.from) && /-12-31$/.test(b.to) ? Yr(y) : /주/.test(b.label) ? when('이번 주', now) : P(y, now.getMonth(), now.getMonth(), `${now.getMonth() + 1}월`) }
      else b = /지난\s*달|전월|전달/.test(q) ? P(new Date(y, now.getMonth() - 1).getFullYear(), new Date(y, now.getMonth() - 1).getMonth(), new Date(y, now.getMonth() - 1).getMonth(), `${new Date(y, now.getMonth() - 1).getMonth() + 1}월`) : shift(a);
    }
    if (a.from < b.from) [a, b] = [b, a];
    const A = total(a), B = total(b); if (A === null || B === null) return none(A === null ? a : b);
    const k = months(y).reduce((m, p, i) => total(p) ? i : m, -1), cur = !it && a.label === `${y}년` && b.label === `${y - 1}년` && k >= 0 && k < 11, // 화면의 생산량 탭처럼 올해 계획이 있는 달까지만 견준다
      A1 = cur && total(P(y, 0, k, '')), B1 = cur && total(P(y - 1, 0, k, ''));
    const span = k ? `1월부터 ${k + 1}월까지` : '1월만', by = cur && A1 !== null && B1 !== null; // 올해 계획이 일부 달만 있으면 같은 달까지만 견준 것을 먼저 말한다
    return { text: by ? `${span} 견주면 생산량은 ${b.label}보다 ${a.label}에 ${more(A1, B1)}.` : `${nm}생산량은 ${b.label}보다 ${a.label}에 ${more(A, B)}.`, body: by ? `${span} ${b.label} ${c(B1)}, ${a.label} ${c(A1)}입니다. 아래는 한 해 전체입니다.` : '', rows: [[b.label, c(B)], [a.label, c(A)]], note: later(a) ? `${a.label}에는 오늘 뒤 계획 ${c(later(a))}도 들어 있습니다.` : note, src };
  }
  // 달이나 해의 순위
  const rank = /제일|가장|최고|최대|최저|최소|역대|많은|적은|높은|낮은/.test(q), few = /적|최저|최소|낮/.test(q), out = (l, what, where) => { l = l.filter(x => x[1]).sort((a, b) => few ? a[1] - b[1] : b[1] - a[1]); return { text: `${where}${nm}생산량이 제일 ${few ? '적은' : '많은'} ${what}은 ${l[0][0]}이고, ${c(l[0][1])}입니다.`.replace('해은', '해는'), ...cut(l.map(([a, v]) => [a, c(v)]), what === '달' ? '달' : what === '날' ? '일' : '해'), note, src } };
  if (rank && /(?:많은|적은|높은|낮은|최고|최저|최대|최소|많이\s*\S*|적게\s*\S*)\s*(?:해|연도|년도|년)(?!\d)|(?:어느|무슨|몇)\s*(?:해|연도|년)/.test(q) && years.length) return out(years.filter(k => !few || months(k).every(total)).map(k => [`${k}년`, total(Yr(k)) || 0]), '해', '');
  if (rank && /달|월/.test(w ? r.replace(/월요일/g, '') : q)) {
    const ys = w && !/역대/.test(q) ? [yearOf] : /역대|지금까지|전체/.test(q) ? years : [String(y)], l = ys.flatMap(k => months(k).filter(p => p.from <= today).map(p => [ys.length > 1 ? `${k}년 ${p.label}` : p.label, total(p) || 0])); if (!l.some(x => x[1])) return none(Yr(yearOf));
    return out(l, '달', ys.length > 1 ? '지금까지 ' : `${ys[0]}년에 `);
  }
  if (rank && /날|요일/.test(r)) { const p = w || Yr(y), l = group(rowsOf(p.from, p.to), x => x.date).map(([d, x]) => [show(d), sum(x)]); return l.length ? out(l, '날', `${p.label}에 `) : none(p) }
  // 형명별
  if (((rank && !/역대/.test(q)) || /형명|모델|제품|종류|품목|기종|순위|순서|많이|적게|뭐|무엇|어떤\s*거/.test(q)) && !/월별|달별|연도별/.test(q) && !(it && !rank)) {
    const p = w || Yr(y), l = group(rowsOf(p.from, p.to), x => x.model).map(([m, x]) => [m, sum(x)]).sort((a, b) => few || /적게/.test(q) ? a[1] - b[1] : b[1] - a[1]); if (!l.length) return { ...none(p), body: since && `형명별 생산량은 ${since}부터 있습니다.` };
    return { text: `${p.label}에 ${nm}생산량이 제일 ${few || /적게/.test(q) ? '적은' : '많은'} 형명은 ${l[0][0]}이고, ${c(l[0][1])}입니다.`, ...cut(l.map(([m, v]) => [m, c(v)])), note: p.from < first ? `형명별 생산량은 ${since}부터 있습니다.` : later(p) ? `오늘 뒤 계획 ${c(later(p))}도 들어 있습니다.` : '', src };
  }
  if (/평균/.test(q)) {
    const p = w || Yr(y);
    if (/하루|일\s*평균|일평균|날/.test(q)) { const e = p.to > today ? today : p.to, x = rowsOf(p.from, e), n = uniq(x.map(z => z.date)).length; return n ? { text: `${p.label}에 ${nm}하루 평균 생산량은 ${c(Math.round(sum(x) / n))}입니다.`, body: `계획이 있는 날 ${n}일, 모두 ${c(sum(x))}입니다.`, note: p.from < first ? `날짜별 자료는 ${since}부터 있습니다.` : '', src } : none(p) }
    if (/해|년\s*평균|연평균|연간/.test(w ? r : q) && !w && years.length) { const l = years.filter(k => +k < y).map(k => total(Yr(k))); return l.length ? { text: `${years[0]}년부터 ${y - 1}년까지 한 해 평균 생산량은 ${c(Math.round(l.reduce((a, b) => a + b, 0) / l.length))}입니다.`, src } : none(Yr(y - 1)) }
    const l = []; for (let d = new Date(p.from + 'T00:00'); iso(d) <= p.to && iso(d) <= today; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) { const v = total(P(d.getFullYear(), d.getMonth(), d.getMonth(), '')); if (v) l.push(v) }
    return l.length ? { text: `${p.label} ${nm}한 달 평균 생산량은 ${c(Math.round(l.reduce((a, b) => a + b, 0) / l.length))}입니다.`, body: `${l.length}달을 더해 나눈 값입니다.`, note, src } : none(p);
  }
  const byYear = /연도별|년도별|해마다|매년|연간\s*추이|년별|해별/.test(q) || (!w && /전체|지금까지|역대|여태|누적/.test(q)) || (w && !w.day && w.from.slice(0, 4) !== w.to.slice(0, 4) && w.to < '9999' && !it && w.from.slice(0, 7) < iso(plus(new Date(w.to + 'T00:00'), -70)).slice(0, 7));
  if (byYear && !it) { const ks = years.filter(k => !w || (k >= w.from.slice(0, 4) && k <= w.to.slice(0, 4)) || /별|마다|매년/.test(q)), l = ks.map(k => [k, w && w.from.slice(0, 4) !== w.to.slice(0, 4) ? total({ from: w.from > `${k}-01-01` ? w.from : `${k}-01-01`, to: w.to < `${k}-12-31` ? w.to : `${k}-12-31` }) || 0 : total(Yr(k)) || 0]); if (!l.length) return none(w || Yr(y)); return { text: `연도별 생산량입니다. 모두 더하면 ${c(l.reduce((a, x) => a + x[1], 0))}입니다.`, rows: l.map(([k, v]) => [`${k}년`, c(v)]), note: note || (l.some(x => +x[0] === y) && !months(y).every(total) ? `${y}년은 계획이 있는 달까지만 더했습니다.` : ''), src } }
  let p = w || Yr(y); if (/^\d+월/.test(p.label)) p = { ...p, label: `${p.from.slice(0, 4)}년 ${p.label}` }; if (p.to === '9999-12-31') p = { ...p, to: last > today ? last : today };
  const v = total(p); if (v === null) return none(p);
  const lt = later(p), a = p.from.slice(0, 7), b = p.to.slice(0, 7), l = a !== b && a.slice(0, 4) === b.slice(0, 4) ? months(a.slice(0, 4)).filter(m => m.from.slice(0, 7) >= a && m.from.slice(0, 7) <= b).map(m => [m.label + plan(m), total({ ...m, from: m.from < p.from ? p.from : m.from, to: m.to > p.to ? p.to : m.to })]).filter(x => x[1]) : group(rowsOf(p.from, p.to), x => x.model).map(([m, x]) => [m, sum(x)]).sort((x, z) => z[1] - x[1]).map(x => x);
  return { text: `${p.label} ${nm}생산량은 ${c(v)}입니다.`, body: lt ? p.from > today ? '아직 안 지난 계획입니다.' + (p.to > last ? ` 계획은 ${show(last)}까지만 있습니다.` : '') : `이 가운데 오늘 뒤 계획은 ${c(lt)}입니다.${p.to > iso(plus(new Date(last + 'T00:00'), 7)) ? ` 계획은 ${show(last)}까지만 있습니다.` : ''}` : '', ...(a !== b ? { rows: l.map(([m, x]) => [m, c(x)]) } : it && l.length < 2 ? {} : cut(l.map(([m, x]) => [m, c(x)]))), note: note || (a === b && !l.length ? `형명별 생산량은 ${since}부터 있습니다.` : ''), src };
}

// ---------- 말뜻과 쓰는 법: 인트라넷의 '사용법' 단추에 적힌 내용과 같다 ----------
// 자료를 한 번 더 셈해야 하는 질문들: 그날 뒤에 남을 재고, 평소 나가는 양, 형명과 전조 잇기, 요약
function also(q, D, now, { w, it, name, mine, kind, S, src, osrc, msrc }) {
  const today = iso(now), nm = name ? name + ' ' : '', pc = kind || '전조', known = !it || it.hits.length || it.models.size;
  if (/요약|간추려|중요한\s*(거|것)|브리핑|할\s*일/.test(q) && !it) {
    const low = D.stock.filter(s => left(s) < LOW).length, day = d => { const o = orders(D, d, d), g = k => sum(o.filter(r => r.kind === k)); return o.length ? `전조 ${c(g('전조'))}, 카바 ${c(g('카바'))}` : '없음' }, next = orders(D, iso(plus(now, 1)), '9999').map(r => r.date)[0];
    return { text: '오늘 볼 것을 모았습니다.', rows: [['부족한 전조', `${low}가지`, low > 0], ['오늘 발주', day(today)], ...(next ? [[`다음 발주 ${show(next)}`, day(next)]] : []), ...(D.repairs ? [['수리 나간 금형', `${D.repairs.length}건`], ['수리해야 하는 금형', `${D.need.length}건`]] : [])], asks: [['부족한 거', '부족한 거 뭐야'], ['오늘 발주', '오늘 발주'], ['준비 안 된 발주', '준비 안 된 발주'], ['만들 것', '뭐부터 만들어야 해']], src: `${src}. ${osrc}` };
  }
  if (/금형|생산|코드|높이|수리|M[CD]V\d/i.test(q) || !known) return null;
  const O = orders(D, '0000', '9999').filter(r => mine(r) && (kind ? r.kind === kind : r.kind === '전조'));
  // 그날까지 나간 뒤에 남을 재고
  if (w && !/부족|모자|버티|버텨|충분|이하|이상|미만|발주서|남은\s*발주|만들|제일|가장|\d\s*개/.test(q) && /남아|남지|남나|남을|남는|재고|나가고\s*나면|끝나면|빠지면/.test(q) && !(w.day && w.to === today && !/말|나가고|끝나|나가면/.test(q))) {
    if (w.to < today) return { text: `${w.label}의 재고는 자료에 없습니다. 재고는 지금 것만 있습니다.`, asks: [['지금 재고', `${it ? it.text.join(' ') : ''} 재고`]] };
    if (w.to > '9000' || !S.length) return null;
    const last = [...D.firm, ...D.plan].reduce((m, r) => r.date > m ? r.date : m, today), firm = s => sum(D.firm.filter(r => r.date >= today && s.codes.includes(r.code))), l = S.map(s => [s.label, left(s) + firm(s) - run(D, s, today, w.to).used]).sort((a, b) => a[1] - b[1]); // 남은수량에는 그날 뒤의 확정도 빠져 있어서 도로 더한다
    return { text: `${show(w.to)}까지 계획대로 나가면 ${nm}전조는 이만큼 남습니다.`, ...cut(l.map(([a, v]) => [a, val(v), v < 0])), note: `새로 만드는 것은 넣지 않은 숫자입니다.${D.firm.some(r => r.date > w.to) ? ' 재고판의 남은수량은 그 뒤 확정 발주까지 뺀 것이라 이보다 적습니다.' : ''}${w.to > last ? ` 발주와 계획은 ${show(last)}까지만 있습니다.` : ''}`, src };
  }
  // 하루나 한 달에 보통 얼마나 나가나: 다 지난 석 달을 평균 낸다
  if (/나가|나갔|발주|출고/.test(q) && (/(하루|한\s*달|일주일|한\s*주)에|평균|보통|평소/.test(q)) && !/언제|제일|가장/.test(q)) {
    const from = iso(new Date(now.getFullYear(), now.getMonth() - 3, 1)), to = iso(new Date(now.getFullYear(), now.getMonth(), 0)), a = O.filter(r => r.date >= from && r.date <= to), n = uniq(a.map(r => r.date.slice(0, 7))).length, d = uniq(orders(D, from, to).map(r => r.date)).length;
    return a.length ? { text: `${nm}${jo(pc, '은', '는')} 한 달에 평균 ${c(Math.round(sum(a) / n))}, 하루에 평균 ${c(Math.round(sum(a) / d))} 나갑니다.`, body: `${n}달(${+a[0].date.slice(5, 7)}월~${+a[a.length - 1].date.slice(5, 7)}월) 동안 나간 ${c(sum(a))}를 나눈 값입니다. 하루는 발주가 있는 날 ${d}일로 나눴습니다.`, src: osrc } : null;
  }
  // 마지막으로 언제 나갔나, 제일 많이 나간 달
  if (/언제/.test(q) && /나갔|나간|갔어/.test(q) && /마지막|최근|언제/.test(q) && !/제일\s*많이|가장\s*많이/.test(q) && (!w || w.from <= today)) {
    const a = O.filter(r => r.date <= today && (!w || (r.date >= w.from && r.date <= w.to))), ds = group(a, r => r.date).reverse(); if (!ds.length) return { text: `${w ? w.label + '에 ' : ''}${nm}나간 기록이 없습니다.`, src: osrc };
    return { text: `${nm}${jo(pc, '은', '는')} ${show(ds[0][0])}에 마지막으로 나갔습니다. ${c(sum(ds[0][1]))}입니다.`.replace(ds[0][0] === today ? '에 마지막으로 나갔습니다' : /$^/, ' 오늘 나갈 것이 마지막입니다'), ...cut(ds.map(([d, x]) => [show(d), c(sum(x))]), '일'), src: osrc };
  }
  if (/(제일|가장).*(나간|나가는|나갔).*달|몇\s*월에\s*(제일|가장).*나[가갔]/.test(q) && !/지난\s*달|이번\s*달|다음\s*달|보다/.test(q)) {
    const y = w ? w.from.slice(0, 4) : today.slice(0, 4), few = /적|안\s*나/.test(q), l = group(O.filter(r => r.date.slice(0, 4) === y && r.date <= today), r => +r.date.slice(5, 7)).map(([m, x]) => [m, sum(x)]).sort((a, b) => few ? a[1] - b[1] : b[1] - a[1]);
    return l.length ? { text: `${y}년에 ${nm}${jo(pc, '이', '가')} 제일 ${few ? '적게' : '많이'} 나간 달은 ${l[0][0]}월이고, ${c(l[0][1])}입니다.`, rows: l.map(([m, v]) => [`${m}월`, c(v)]), src: osrc } : null;
  }
  // 날짜별로: 이번 주 언제 나가, 수출 며칠에 나가, GIFU
  const gifu = /gifu|기후/i.test(q);
  if ((gifu || (w && !w.day && !it)) && /언제|날짜별|요일별|일별|며칠|나가|발주/.test(q) && (gifu || /언제|날짜별|요일별|일별|며칠/.test(q)) && !/제일|가장|마지막|다음\s*발주|확정|처음|첫/.test(q)) {
    const ex = /수출/.test(q), inn = /내수/.test(q), a = (ex || inn ? D.plan.filter(r => r.kind === pc && r.exp === ex) : O).filter(r => (!gifu || /GIFU/i.test(r.model)) && r.date >= (w ? w.from : today) && r.date <= (w ? w.to : '9999')), l = group(a, r => r.date).sort((x, y) => x[0] < y[0] ? -1 : 1);
    return { text: l.length ? `${w ? w.label : '오늘부터'} ${gifu ? 'GIFU ' : ex ? '수출 ' : inn ? '내수 ' : ''}${jo(pc, '은', '는')} ${l.length}일 나가고, 모두 ${c(sum(a))}입니다.` : `${w ? w.label : '오늘부터'} ${gifu ? 'GIFU ' : ex ? '수출 ' : inn ? '내수 ' : ''}발주가 없습니다.`, ...cut(l.map(([d, x]) => [show(d), c(sum(x))]), '일'), src: ex || inn ? '조립계획서' : osrc };
  }
  if (/확정/.test(q) && /언제\s*(와|오|나와|나오|확정|되|돼|들어)/.test(q)) { const f = D.firm.reduce((m, r) => r.date > m ? r.date : m, ''); return { text: f ? `확정 발주서는 지금 ${show(f)} 것까지 있습니다.` : '확정 발주서가 없습니다.', body: '다음 확정 발주서가 언제 오는지는 자료에 없습니다.', src: osrc } }
  // 형명과 전조 잇기
  if (it && it.hits.length && !/별|제일|가장|나가|발주|몇\s*개\s*(남|있)|재고/.test(q)) {
    if (it.byModel && /(어떤|무슨|어느)\s*(전조|거|것|케이스)|전조\s*(가\s*)?(뭐|이름)/.test(q)) return { text: `${name}에 쓰는 전조입니다.`, ...cut(it.hits.map(s => [s.label, val(left(s))])), src };
    if (/(어떤|무슨|어느)\s*(형명|모델|제품|배터리)|형명|모델|어디에?\s*(써|쓰|들어|사용)|쓰는\s*(거|것|데|곳)/.test(q)) { const l = it.hits.map(s => [s.label, s.models.join(', ')]).filter(x => x[1]); if (l.length) return { text: `${name} 전조를 쓰는 형명입니다.`, ...cut(l), src: '전조 재고판' } }
  }
  // 280하고 480 중에 뭐가 더 많아
  if (it && /중에|이랑|랑|하고|[과와]\s|비교|vs/i.test(q) && /많|적|비교/.test(q) && !/나가|나갔|발주|제일|가장|보다/.test(q)) {
    const l = group(it.hits, s => s.group).map(([g, a]) => [g, a.reduce((x, s) => x + left(s), 0)]).sort((a, b) => b[1] - a[1]);
    if (l.length > 1) return { text: l[0][1] === l[1][1] ? '남은수량이 같습니다.' : `${l[0][0]} 전조가 ${l[1][0]}보다 ${c(l[0][1] - l[1][1])} 더 많이 남았습니다.`, ...cut(l.map(([g, v]) => [g, val(v), v < 0])), src };
  }
  if (!it && (/카바/.test(q) ? /몇\s*(종류|가지)/ : /몇\s*(종류|가지|개)/).test(q) && /카바|형명/.test(q) && !/나가|나갔|발주|남|재고|많|적/.test(q)) {
    const m = uniq(D.codes.flatMap(x => x[3].map(y => y[0]))), k = uniq(D.codes.flatMap(x => x[3].map(y => y[1])).filter(Boolean)); if (/카바/.test(q) ? k.length : m.length) return /카바/.test(q) ? { text: `코드표에 있는 카바 코드는 ${k.length}가지입니다.`, src: '코드표' } : { text: `코드표에 있는 형명은 ${m.length}가지입니다.`, ...cut(m.map(x => [x, ''])), src: '코드표' };
  }
  return null;
}
const WHAT = [[/전조/, '전조는 지게차 배터리의 케이스입니다.'], [/카바/, '카바는 지게차 배터리의 커버입니다.'], [/안장/, '안장은 같은 형명의 전조를 나누는 크기(mm)입니다. F280(안장25)처럼 형명 뒤에 적습니다.'], [/남은\s*수량/, '남은수량은 총수량에서 나가는 수량을 뺀 것입니다.'], [/나가는\s*수량/, '나가는 수량은 확정 발주서로 나갈 개수입니다.'], [/총\s*수량/, '총수량은 지금 있는 개수입니다.'], [/부족/, `남은수량이 ${LOW}개보다 적으면 부족으로 봅니다.`], [/(기준\s*)?타발수|shot\s*수?|샷\s*수?/i, 'Shot 수는 금형으로 지금까지 찍은 횟수입니다. 기준 타발수를 넘으면 빨간 글씨로 나옵니다.'], [/확정\s*(발주서?)?/, '확정 발주서는 실제로 받은 발주서입니다. 전조 재고의 나가는 수량에 들어갑니다.'], [/임시\s*(발주서?)?/, '임시 발주서는 조립계획서로 미리 뽑은 것입니다. 재고에서는 빠지지 않고, 확정이 오면 확정이 우선입니다.'], [/조립\s*계획서?/, '조립계획서는 어느 날 어떤 형명을 몇 개 만들지 적어 메일로 오는 계획입니다. 임시 발주서와 생산량이 여기서 나옵니다.'], [/생산량/, '생산량은 조립계획서의 계획 수량입니다. 실제로 만든 개수와 다를 수 있습니다.'], [/gifu|기후/i, 'GIFU는 일본으로 나가는 물량입니다.'], [/둘\s*다|묶(인|음)\s*금형/, '480-513 + 280-513처럼 묶인 금형은 하나로 두 종류를 같이 만드는 금형입니다.']];
const HOW = [
  [/qr|라벨/i, '생산QR과 라벨은 생산QR 탭에서 만들고 인쇄합니다. 생산QR의 자료는 챗봇에 없습니다.'],
  [/생산\s*날짜/, '발주서 표의 생산날짜 칸을 눌러 적습니다. 다 적었으면 꼭 SEND 보내기를 누르세요.', '아직 안 보낸 날짜는 노란 칸으로 나옵니다.'],
  [/준비|체크/, '발주서에서 날짜를 고르고 준비 완료를 누릅니다. 전조는 전조 탭에서, 카바는 카바 탭에서 따로 누릅니다.', '다시 누르면 지울 수 있습니다.'],
  [/인쇄|출력|프린트|pdf|엑셀|다운/i, '발주서 화면에서 PDF나 엑셀을 누르면 파일로 받습니다.'],
  [/새로\s*고침|새로\s*불러|예전\s*(거|것|숫자)|안\s*맞|안\s*바뀌|틀려|다른데/, '맨 아래 새로 불러오기를 누르세요. 직접 세어 본 것과 다르면 전조 재고에서 형명을 누르고 총수량 고치기에 실제 센 개수를 적습니다.'],
  [/발주.*(고치|수정|바꾸|변경)/, '확정 발주서 아래쪽 발주 수량 고치기에서 형명을 누릅니다.', '전조와 카바가 같이 바뀌고, 전조 재고의 나가는 수량도 같이 바뀝니다.'],
  [/더하|입고|들어오|들어왔/, '전조 재고에서 형명을 누르고 수량 더하기에 늘어난 개수를 적습니다.'],
  [/금형.*(추가|넣)/, '금형 정보 탭에서 금형 추가하기를 누릅니다.'],
  [/수리/, '금형 정보 탭의 수리 기록에서 "수리할 금형 적기"를 누릅니다. 나갈 때는 "수리 나감", 돌아오면 "돌아옴"을 누릅니다.'],
  [/(재고|수량).*(고치|고쳐|수정|바꾸|바꿔|변경|적|넣)/, '전조 재고에서 형명을 누릅니다. 만든 전조가 들어오면 수량 더하기에, 직접 세어 보니 다르면 총수량 고치기에 적습니다.', '고치면 구글시트 재고판도 바로 바뀝니다.'],
  [/금형|타발|shot/i, '금형 정보 탭에서 봅니다. 자세히 보기를 누르면 Shot 수와 기준 타발수도 나옵니다.'],
  [/코드/, '코드 찾기 탭에서 형명, 코드, 전조 이름, 높이로 찾습니다. 챗봇에 "VCF280 코드"라고 물어도 됩니다.'],
  [/일정|조립\s*계획|생산\s*계획/, '생산 일정 탭에서 달력의 날짜를 누르면 그날 만들 형명과 수량이 나옵니다.'],
  [/생산량/, '생산량 탭에서 월별 그래프와 표, 연도별 차이를 봅니다.'],
  [/발주/, '발주서 탭에서 날짜를 고르고 전조나 카바를 누릅니다.'],
  [/재고|부족|찾/, '전조 재고 탭의 찾기 칸에 280처럼 숫자만 쳐도 나옵니다. 부족을 누르면 부족한 것만 나옵니다.'],
];
// 준비 완료 체크: 전조와 카바를 따로 적는다. 예전의 한꺼번에 적은 체크가 더 나중이면 그것을 쓴다(발주서 화면과 같은 방법)
const checked = (D, d, kind, plan) => { const code = { 전조: ['MDV99997', 'MDV99995'], 카바: ['MDV99996', 'MDV99994'] }[kind][+!!plan], was = plan ? 'MDV99998' : 'MDV99999', v = x => D.prod[d]?.[x.replace('MDV9', 'MCV0')], t = x => D.marks[d + x] || ''; return v(v(code) === undefined || (v(was) !== undefined && t(was) > t(code)) ? was : code) === '1/1' };
// 적힌 생산날짜: 그 출고일이나 그보다 앞선 가장 가까운 출고일에 적힌 값(발주서 화면과 같은 방법)
const stamped = (D, code, d) => { for (const src of [D.prod, D.old]) { const k = Object.keys(src).filter(x => x <= d && src[x]?.[code]).sort().pop(); if (k) return src[k][code] } return '' };

function read(q, D, now, ctx) {
  q = q.replace(/(?:지지난|저저번|전전)\s*주/g, '지지난 주').replace(/담\s*주|차주/g, '다음 주').replace(/금주/g, '이번 주').replace(/담\s*달|내달/g, '다음 달').replace(/금월/g, '이번 달');
  const today = iso(now), src = `전조 재고판, ${D.at || today} 기준`, msrc = '금형 정보', osrc = '확정 발주서와 임시 발주서';
  if (WRITE.test(q)) return { text: '챗봇은 보여 주기만 하고 숫자는 고치지 않습니다. 고칠 때는 전조 재고나 발주서 화면에서 해 주세요.' };
  q = canon(tidy(q).replace(/재작년/g, `${now.getFullYear() - 2}년`).replace(/작년|지난\s*해|전년(?:도)?/g, `${now.getFullYear() - 1}년`).replace(/올해|금년|올\s*한\s*해/g, `${now.getFullYear()}년`).replace(/내년/g, `${now.getFullYear() + 1}년`).replace(/(20\d\d)\s*년도/g, '$1년'));
  const HELP = { help: true };
  if (/안녕|반가|고마|감사|수고|^\s*(너|넌|당신|챗봇)?\s*(는|은)?\s*누구(야|니|세요|냐|예요)|이름이?\s*뭐|뭐\s*할\s*수|뭘\s*할\s*수|도와|사용법|어떻게\s*(써|쓰|물어)|도움말/.test(q) && !/금형|재고|발주/.test(q)) return { text: `${/고마|감사|수고/.test(q) ? '도움이 됐다니 다행입니다.' : '저는 백산산업 챗봇입니다.'} 재고, 발주서, 조립계획, 생산량, 금형을 물어보세요.`, ...HELP, ok: true };
  if (/농담|심심|웃겨|웃긴|재미있는\s*(얘기|이야기|말)/.test(q)) return { text: JOKE[1], body: JOKE[2], ok: true };
  if (/게임/.test(q)) return { text: '글쎄요. 오늘의 농담을 몇 번 눌러 보세요.', ok: true };
  if (/(조립\s*계획|생산량|임시).*(발주|조립\s*계획).*(차이|달라|다른|뭐가\s*달)|발주.*(조립\s*계획|생산량).*(차이|달라|다른)/.test(q) && !/확정|\d/.test(q)) return { text: '조립계획서와 생산량은 만들기로 계획한 수량이고, 발주는 나갈 수량입니다.', body: '확정 발주서가 아직 안 온 날은 조립계획서로 임시 발주를 미리 보여 줍니다.', src: '인트라넷 사용법' };
  if (/재고.*(틀린|틀려|틀렸|이상해|이상한|왜\s*이래|잘못)/.test(q)) return { text: '맨 아래 새로 불러오기를 먼저 눌러 보세요. 직접 세어 본 것과 다르면 전조 재고에서 형명을 누르고 총수량 고치기에 실제 센 수를 적습니다.', src: '인트라넷 사용법' };
  if (/엑셀|pdf/i.test(q) && !/어떻게|어디/.test(q)) return { text: '발주서 화면에서 PDF나 엑셀을 누르면 파일로 받습니다.', src: '인트라넷 사용법' };
  if (/^\s*(생산\s*)?QR/i.test(q) && !/어떻게|어디/.test(q)) return { text: '생산QR과 라벨은 생산QR 탭에서 만들고 인쇄합니다. 생산QR의 자료는 챗봇에 없습니다.', src: '인트라넷 사용법' };
  if (/오늘.*(며칠|몇\s*일|무슨\s*요일|날짜)/.test(q) && !/생산/.test(q)) return { text: `오늘은 ${show(today)}입니다.` };
  if (/아이디|비밀번호|비번|패스워드|암호|계정|로그인|열쇠/.test(q)) return { text: '아이디와 비밀번호는 챗봇이 알려 드릴 수 없습니다.', ok: true };
  if (/불량|거래처|고객|업체\s*전화|전화번호|연락처|주소|월급|급여|매출|단가|가격|원가|수리비|비용|원료|직원\s*(?:수|몇|이름|명단)|담당자|사장|대표님?|과장|부장|반장|날씨|이익|매입|견적|세금|휴가|식단|점심|뉴스/.test(q)) return { text: '그 자료는 챗봇에 없습니다. 챗봇은 전조 재고, 발주서, 조립계획, 생산량, 금형만 압니다.', ...HELP };
  const how = /어떻게\s*(?!돼|되|계산)|방법|하는\s*법|[는은]\s*법|어디(서|에서|에)?\s*(봐|보|있|찾|적|눌|들어가|해|하)|새로\s*고침|안\s*맞아|안\s*맞는|예전\s*(거|것)/.test(q) && !/수리.*(보냈|갔|나갔|간)|금형\s*(이\s*)?(지금\s*)?어디\s*(있|에)(?!.*정보)|\d{3}/.test(q);
  if (how) { const h = HOW.find(x => x[0].test(q)); if (h) return { text: h[1], body: h[2] || '', src: '인트라넷 사용법' } }
  { const m = q.trim().match(/^(.{2,12}?)\s*(?:이|가|은|는|란|이란)?\s*(?:뭐야|뭐예요|뭐에요|뭔데|뭐지|뭐임|뭔가요|무엇|무슨\s*(?:뜻|말)|뜻|의미|어떻게\s*계산|기준)/), x = m && WHAT.find(([re]) => (m[1].trim().match(re) || [])[0] === m[1].trim()) || (/몇\s*개\s*(부터|이하|미만).*부족|부족\s*기준/.test(q) && WHAT.find(x => x[1].includes('부족으로'))); if (x) return { text: x[1], src: '인트라넷 사용법' } }
  if (/(언제|몇\s*시|어느)\s*(자료|기준|숫자|업데이트|갱신)|(자료|숫자|재고|이거|이게|정보)\s*(는|가|이)?\s*(언제\s*(거|것|기준|업데이트|갱신|자)|최신이)/.test(q)) return { text: `지금 보이는 재고와 발주서는 ${D.at || today} 기준입니다. 화면은 5분마다 새로 불러옵니다.`, body: D.asof ? `조립계획서는 ${show(D.asof)}에 배포된 것입니다.` : '', src: '더 새로 보려면 맨 아래 새로 불러오기를 누르세요' };
  if (/바뀐|바뀌었|바꼈|바뀜|변경된|변경됐|달라진|취소된|추가된/.test(q)) return { text: '무엇이 바뀌었는지는 챗봇이 알 수 없습니다. 지금 자료만 보여 줍니다.', ...HELP };
  if (/확정/.test(q) && /임시/.test(q) && /차이|뜻|무슨\s*말|다른|달라/.test(q)) return { text: '확정은 확정 발주서로 온 것이고, 임시는 조립계획서로 미리 본 것입니다.', body: '같은 날에 둘 다 있으면 같은 물량이라 확정만 셉니다.' };
  if (isMade(q)) q = q.replace(/(지금|여태|오늘)\s*까지/g, x => /월|년|주|분기|반기|달/.test(q) || /오늘/.test(x) ? ' ' : x);
  let w = when(q, now); if (w?.bad) return { text: '없는 날짜입니다. 날짜를 다시 확인해 주세요.' };
  let r = w ? q.replace(w.text, ' ') : q, wq = w ? w.text : ''; let w2 = when(r, now); if (w && w2?.day && w2.to < w.from && /요일/.test(w2.text) && /부터/.test(r)) { const [yy, mm, dd] = w2.to.split('-').map(Number), d = iso(new Date(yy, mm - 1, dd + 7)); w2 = { ...w2, from: d, to: d, label: show(d) } }
  if (w2 && !w2.bad) r = r.replace(w2.text, ' ');
  // 월요일부터 수요일까지 / 화요일까지 / 화요일부터
  if (w && w2 && !w2.bad && /부터/.test(r) && w2.to >= w.from) { w = { ...w, to: w2.to, day: false, label: `${w.label}부터 ${w2.label}까지` }; wq += `부터 ${w2.text}까지` }
  else if (w && !w2 && /까지/.test(r) && isMade(q)) { w = { ...w, from: w.from.slice(0, 4) + '-01-01', day: false, label: `${w.from.slice(0, 4)}년 1월부터 ${w.label.replace(/^\d{4}년 /, '')}까지` }; wq += '까지' }
  else if (w && !w2 && /까지/.test(r) && w.to >= today) { w = { ...w, from: today, day: w.to === today, label: `${w.label}까지` }; wq += '까지' }
  else if (w && !w2 && /부터/.test(r) && !/뭐부터|무엇부터/.test(r)) { w = { ...w, to: '9999-12-31', day: false, label: `${w.label}부터` }; wq += '부터' }
  else if (w && w2 && !w2.bad && !/보다|비교|차이/.test(r) && /랑|하고|및|,|[과와]\s/.test(r)) { w = { ...w, from: w.from < w2.from ? w.from : w2.from, to: w.to > w2.to ? w.to : w2.to, day: false, parts: [[w.from, w.to], [w2.from, w2.to]], label: `${w.label}, ${w2.label}` }; wq += `랑 ${w2.text}`; r = r.replace(/랑|하고|및|,/, ' ') }
  else if (w && w2 && !w2.bad) wq += ' ' + w2.text;
  if (w && !w2 && w.from <= today && w.to > today && w.to < '9999' && /나갔|나간|갔어/.test(r)) w = { ...w, to: today, day: w.from === today, label: `${w.label} 오늘까지` };
  else if (w && !w2 && w.from < today && w.to >= today && /남은|남았/.test(r) && /발주|나가|나갈|출고/.test(r)) w = { ...w, from: today, day: w.to === today, label: `${w.label} 가운데 오늘부터 남은` };
  if (w?.day && w.from === today && !/까지/.test(q) && /만들|해야/.test(q)) { r = q.replace(w.text, ' '); w = null; wq = '' }
  r = r.replace(/(?<!뭐|무엇)부터|까지/g, ' ');
  // '480 안장25도 280 금형 나가면 문제가 생겨?': 앞의 전조가 뒤의 금형 때문에 문제가 되는지만 답한다
  if (D.molds && OUT.test(q) && /문제|괜찮|지장|돼|되나/.test(q) && !/\d\s*개/.test(q)) {
    const i = q.search(OUT), pre = q.slice(0, i), post = q.slice(i).replace(OUT, ' '), sp = pre.match(/^(.*?\d.*?)\s*(?:전조)?\s*(?:도|은|는|이|가)\s+(.*\d.*)$/), A = item(post, D) || (sp && item(sp[1], D)), B = A && item(item(post, D) ? pre : sp[2], D);
    const out = new Set(D.repairs.filter(x => /본체/.test(x.part) || !x.part).map(x => x.m)), live = D.molds.filter(m => !m.scrap && m.kind === '전조'), Bm = B ? live.filter(m => B.mold(m)) : [];
    if (A?.hits.length && Bm.length) {
      const makes = (m, s) => m.makes.some(x => { const [g, h] = x.toUpperCase().split('-'); return (s.group === g || s.group.replace(/^[A-Z]+/, '') === g) && (!h || !s.h || s.h === h) }), end = [...D.firm, ...D.plan].reduce((m, x) => x.date > m ? x.date : m, today);
      const l = A.hits.map(s => { const all = live.filter(m => makes(m, s) && !out.has(m.id)), byB = Bm.filter(m => makes(m, s)), x = run(D, s, today, end); return { s, x, byB, bad: x.v < 0 && byB.length > 0 && (!all.length || (all.length === 1 && Bm.includes(all[0]))) } });
      const bad = l.filter(y => y.bad).sort((a, b) => a.x.first < b.x.first ? -1 : 1), w0 = bad[0], short = l.filter(y => !y.bad && y.x.v < 0), yn = /문제|지장/.test(q) && !/없지|없어|없나/.test(q) ? (bad.length ? '네, ' : '아니요, ') : '';
      (ctx.keep || ctx).last = { when: '', item: A.text.join(' '), bare: `도 ${B.text.join(' ')} 금형 수리 나가면 문제 있어` };
      return { text: `${yn}${B.asked} 금형이 수리를 ${bad.length ? `나가면 ${jo(A.asked, '은', '는')} 문제가 됩니다.` : `나가도 ${jo(A.asked, '은', '는')} 문제없습니다.`}`,
        body: w0 ? `${w0.byB[0].id} 금형으로 ${w0.s.label} 전조를 만드는데, 대신 만들 금형이 없습니다. 지금 있는 것만으로는 ${show(w0.x.first)} 발주부터 모자라니, 수리 보내기 전에 ${c(-w0.x.v)}를 더 만들어 두어야 합니다.` : l.every(y => !y.byB.length) ? `${B.asked} 금형으로는 ${jo(A.asked, '을', '를')} 만들지 않습니다.` : short.length ? '다른 금형으로도 만들 수 있습니다.' : `새로 만들지 않아도 ${show(end)}까지 재고로 버팁니다.`,
        ...cut(l.map(y => [y.s.label, val(y.x.v), y.x.v < 0])), note: short.length ? `수리와 상관없이 ${short.map(y => y.s.label).join(', ')} 전조는 더 만들어야 합니다.` : '', src: `${show(end)}까지의 확정과 임시 발주를 뺀 값. ${src}` };
    }
  }
  // 나머지도 보여줘: 바로 앞 답을 줄이지 않고 다시 보여 준다
  if (ctx.last && !w && /^(그럼\s*)?(나머지|더|모두|전부|다|전체)\s*(것|거)?\s*(도|를|는)?\s*(다|더|모두|전부)?\s*(보여\s*줘|보여|알려\s*줘|볼래|보기|뭐야|있어|줘)?[?.\s]*$/.test(q)) { const l = ctx.last; maxRow = 200; try { return read(`${l.when} ${l.item} ${l.bare}`, D, now, { last: null, keep: ctx }) } finally { maxRow = MAXROW } }
  if (/금형/.test(q) && D.molds) {
    const T = q.match(/(\d{3,4})\s*톤/), N = q.match(/(?:타발수?|shot|샷)\D*(\d+)\s*만|(\d+)\s*만\s*(?:번|회|타|샷|shot)/i), who = /만든|만들|제작/.test(q) && uniq(D.molds.map(m => m.maker).filter(x => x && x.length > 1)).find(x => q.replace(/\s/g, '').includes(x.replace(/\s/g, '')));
    const n = N && (N[1] || N[2]) * 10000, up = !/이하|미만|안\s*넘|아래/.test(q), a = D.molds.filter(m => !m.scrap && (T ? num(String(m.ton).replace(/\D/g, '')) === +T[1] : N ? m.shot && (up ? m.shot >= n : m.shot < n) : who && m.maker === who));
    if (/수리/.test(q) && /(제일|가장)?\s*(많이|자주)\s*(한|받|나간|고장|수리)/.test(q)) { const l = group([...D.fixed, ...D.repairs], x => x.m).map(([k, x]) => [D.molds.find(m => m.id === k), x.length]).filter(x => x[0]).sort((x, y) => y[1] - x[1]); return { text: l.length ? '수리를 많이 나간 금형 순서입니다.' : '금형 수리 기록이 없습니다.', ...cut(l.map(([m, n]) => [`${m.makes.join(' + ') || m.name} (${m.id})`, `${n}번`]), '개'), src: '금형 수리 기록' } }
    if (w && w.to >= today && /수리/.test(q) && /나가|나갈|보낼|보내|예정|갈/.test(q) && !/나가면|가면|보내면|돌아|나갔|나간/.test(q)) { const a = D.need.filter(x => x.plan && x.plan >= w.from && x.plan <= w.to); return { text: `${w.label}에 수리 나갈 금형${a.length ? `은 ${a.length}건입니다.` : '이 없습니다.'}`, ...cut(a.map(x => { const m = D.molds.find(m => m.id === x.m) || { makes: [], name: '' }; return [`${m.makes.join(' + ') || m.name} (${x.m})`, [show(x.plan), x.why].filter(Boolean).join(', ')] }), '건'), src: '금형 수리 기록' } }
    if (T || N || who) return { text: `${T ? `${T[1]}톤` : N ? `${N[1] || N[2]}만 번 ${up ? '넘게' : '아래로'} 찍은` : `${who}에서 만든`} 금형${a.length ? `은 ${a.length}개입니다.` : '이 없습니다.'}`, ...cut(a.map(m => [`${m.makes.join(' + ') || m.name} (${m.id})`, N ? `${m.shot.toLocaleString()}번` : T ? m.kind : m.ton ? String(m.ton).replace(/톤?$/, '톤') : m.kind]), '개'), note: N && D.molds.some(m => !m.scrap && !m.shot) ? 'Shot 수를 모르는 금형은 뺐습니다.' : '', src: msrc };
  }
  const byId = (D.molds || []).filter(m => q.toUpperCase().replace(/\s/g, '').includes(m.id.toUpperCase()));
  const it = byId.length ? { id: true, asked: byId.map(m => m.id).join(', '), text: byId.map(m => m.id), hits: [], order: () => false, mold: m => byId.includes(m), models: new Set } : item(r, D), bare = (it?.text || []).reduce((s, t) => s.replace(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' '), r);
  const rest = bare.replace(/그럼|그러면|혹시|전조|카바|[은는이가도요의?!.,\s]/g, '');
  // 이어 묻기: 형명이나 날짜만 바꿔 물으면 앞 질문에 넣어 다시 읽는다
  const sort = /확정/.test(q) !== /임시|계획/.test(q) ? (/확정/.test(q) ? '확정' : '임시') : '';
  if (ctx.last && (!rest ? it || w || /전조|카바/.test(q) : sort && !rest.replace(/확정|임시|계획|발주|서|만/g, ''))  && !(w && sort)) {
    const l = ctx.last, k = q.match(/전조|카바/); let b = l.bare; if (k) b = b.replace(/전조|카바/g, '') + ' ' + k[0]; if (sort) b = b.replace(/확정|임시|계획/g, '') + ` ${sort} 발주`;
    return read(`${w ? w.text : l.when} ${it ? it.text.join(' ') : l.item} ${b}`, D, now, { last: null, keep: ctx });
  }
  // 그게 왜 문제야: 바로 앞에 물은 것의 이유를 말한다
  const why = /왜|이유|어째서|문제|부족한\s*게\s*뭐/.test(q) && !/많|늘|줄|안\s*나/.test(q);
  if (why && !it && !w && ctx.last?.item && !rest.replace(/그게|그거|그건|그런데|근데|어째서|이유|문제|부족|모자|뭐|무슨|어떤|왜|라고|냐고|냐|야|돼|되|한|게|거|건|지|데|라|고|있|없|어|그/g, '')) {
    const l = ctx.last; return read(needMold(l.bare) && /수리|고장|없으면|빠지면/.test(l.bare) ? `${l.when} ${l.item} ${l.bare}` : `${l.when} ${l.item} 왜 부족해`, D, now, { last: null, keep: ctx });
  }
  const save = { when: wq, item: it ? it.text.join(' ') : '', bare }; (ctx.keep || ctx).last = save;
  const name = it ? it.asked : '', mine = r => !it || it.order(r), S = it ? it.hits : D.stock, kind = /카바/.test(q) && /전조/.test(q) ? '' : /카바/.test(q) ? '카바' : /전조/.test(q) ? '전조' : '';
  { const a = also(q, D, now, { w, it, name, mine, kind, S, src, osrc, msrc }); if (a) return a }
  const lastPlan = [...D.firm, ...D.plan].reduce((m, r) => r.date > m ? r.date : m, today), end = w && w.to < '9999' ? w.to : lastPlan;
  const known = !it || it.hits.length || it.models.size, unknown = { text: `'${name}'에 맞는 형명을 찾지 못했습니다. 형명을 다시 확인해 주세요.` };
  const isMold = (moldWord(q) || byId.length) && D.molds, qty = [...bare.matchAll(QTY)].map(m => num(m[1]));

  if (isMold) {
    const live = D.molds.filter(m => !m.scrap), away = new Set(D.repairs.filter(r => /본체/.test(r.part) || !r.part).map(r => r.m)), title = m => m.makes.join(' + ') || m.name;
    const hit = D.molds.filter(m => (!it || it.mold(m)) && (!/카바|전조|기타/.test(q) || m.kind === q.match(/카바|전조|기타/)[0]) && (!/둘\s*다|같이\s*만|모두\s*만드/.test(q) || !it || it.text.every(x => item(x, D)?.mold(m))));
    const kindOf = /카바|전조|기타/.test(q) ? q.match(/카바|전조|기타/)[0] + ' ' : '', makersOf = t => live.filter(m => !away.has(m.id) && m.makes.includes(t)), sayNo = { text: '금형에 대한 그 질문은 아직 모르겠습니다. 이렇게는 답할 수 있습니다.', asks: [['제일 오래된 금형', '제일 오래된 금형은 뭐야?'], ['10년 넘은 금형', '10년 넘은 금형 뭐야?'], ['제일 많이 찍은 금형', '제일 많이 찍은 금형은 뭐야?'], ['수리 나간 금형', '수리 나간 금형 뭐야?']] };
    if (it && !hit.length) return { text: `${jo(name, '으로', '로')} 찾은 금형이 없습니다.`.replace(/^(.*?)(으로|로) 찾은/, "'$1'에 맞는"), src: msrc };
    const outRow = m => D.repairs.find(x => x.m === m.id);
    // 수리 나가면 못 만드는 종류와, 그 종류의 재고로 버틸 수 있는지
    if (/(가면|나가면|보내면|나면|없으면|빠지면|맡기면|문제|지장|괜찮|돼|되나)/.test(q) && /수리|고장|없으면|빠지면/.test(q) && !/어디|언제|나간|나갔|갔어|해야|가야|보내야|맡겨야/.test(q)) {
      const go = hit.filter(m => !m.scrap && !away.has(m.id) && m.kind === '전조'); if (!go.length) return { text: `${name} 전조 금형 가운데 수리 보낼 수 있는 것을 찾지 못했습니다.`, body: hit.some(m => away.has(m.id)) ? '이미 수리 나가 있습니다.' : '', src: msrc };
      const rows = []; let bad = 0, worst = null;
      for (const m of go) {
        const no = m.makes.filter(t => !live.some(o => o.id !== m.id && !away.has(o.id) && o.makes.includes(t)));
        if (!no.length) { rows.push([`${title(m)} (${m.id})`, '다른 금형으로 가능']); continue }
        for (const t of no) {
          const [g, h] = t.toUpperCase().split('-'), ss = D.stock.filter(s => (s.group === g || s.group.replace(/^[A-Z]+/, '') === g) && (!h || !s.h || s.h === h));
          if (!ss.length) { rows.push([`${t} (${m.id})`, '재고를 찾지 못함']); continue }
          for (const s of ss) { const x = run(D, s, today, end); if (x.v < 0) { bad++; if (!worst || x.first < worst.x.first) worst = { m, t, s, x } } rows.push([`${s.label} (${m.id})`, x.v < 0 ? `${c(-x.v)} 부족${x.first ? `, ${show(x.first)}부터` : ''}` : `재고로 가능, ${c(x.v)} 남음`, x.v < 0]) }
        }
      }
      if (!it) { const l = rows.filter(x => x[2]); return { text: l.length ? `수리를 나가면 바로 문제가 되는 것은 ${l.length}가지입니다. 대신 만들 금형이 없고 재고도 모자랍니다.` : `어느 금형 하나가 수리를 나가도 ${show(end)}까지는 재고로 버팁니다.`, ...cut(l), src: `금형이 하나씩 나간다고 보고 계산했습니다. ${src}` } }
      const main = bad ? rows.filter(x => x[2] || /찾지 못함/.test(x[1])) : rows, fine = rows.length - main.length;
      return { text: bad ? `${name} 금형이 수리를 나가면 문제가 됩니다. ${show(end)}까지 모자라는 전조가 ${bad}가지 있습니다.` : `${name} 금형이 수리를 나가도 ${show(end)}까지는 문제없습니다.`,
        body: worst ? `${worst.m.id} 금형으로 ${it.id || it.mold({ makes: [worst.t], name: '' }) ? jo(worst.t, '을', '를') : worst.t + '도'} 만드는데, 대신 만들 금형이 없습니다. ${worst.s.label} 전조는 지금 있는 것만으로는 ${show(worst.x.first)} 발주부터 모자랍니다. 수리 보내기 전에 ${c(-worst.x.v)}를 더 만들어 두어야 합니다.` : '', ...cut(main.sort((a, b) => !!b[2] - !!a[2])), ...(fine ? { more: `${main.length > MAXROW ? `${main.length - MAXROW}가지 더 있습니다. ` : ''}나머지 ${fine}가지는 문제없습니다.` } : {}), note: hit.some(m => away.has(m.id)) ? '이미 수리 나간 금형은 못 쓰는 것으로 계산했습니다.' : '', src: `그동안 새로 만들지 못한다고 보고 계산했습니다. ${src}` };
    }
    const more1 = [[/원자재/, 'mat', '원자재'], [/cavity/i, 'cav', 'Cavity'], [/(?<![a-z])CT(?![a-z])/i, 'ct', 'CT'], [/등급/, 'grade', '등급'], [/자산\s*번호/, 'asset', '자산번호'], [/안장\s*부품/, 'sad', '안장 부품'], [/확인할\s*(것|거)|확인\s*필요/, 'check', '확인할 것']].find(x => x[0].test(q));
    if (more1) { const a = hit.filter(m => !m.scrap && (it || m[more1[1]])); return { text: a.length ? `${name ? name + ' ' : ''}금형의 ${more1[2]}입니다.` : `${more1[2]}이 적힌 금형이 없습니다.`, ...(it ? { rows: a.map(m => [`${title(m)} (${m.id})`, m[more1[1]] || '안 적힘']) } : cut(a.map(m => [`${title(m)} (${m.id})`, m[more1[1]]]), '개')), src: msrc } }
    if (/수리/.test(q) && /기록|이력|했었|받은|했던|완료|끝난|몇\s*번|언제\s*(수리\s*)?(했|받|고쳤)|돌아온/.test(q)) {
      const a = D.fixed.filter(x => hit.some(m => m.id === x.m)).sort((x, y) => x.back < y.back ? 1 : -1), now1 = D.repairs.filter(x => hit.some(m => m.id === x.m)).length;
      return { text: a.length ? `${name ? name + ' ' : ''}금형의 끝난 수리 기록은 ${a.length}건입니다.` : `${name ? name + ' ' : ''}금형의 끝난 수리 기록이 없습니다.`, ...cut(a.map(x => { const m = D.molds.find(m => m.id === x.m); return [`${title(m)} (${m.id})`, [x.why, `${show(x.back)} 돌아옴`].filter(Boolean).join(', ')] }), '건'), note: now1 ? `지금 수리 나가 있는 것은 ${now1}건입니다.` : '', src: '금형 수리 기록' };
    }
    if (/하나\s*(밖에|뿐|만)|대신|대체|여벌|예비/.test(q)) {
      const ts = uniq(live.filter(m => hit.includes(m) && m.kind === '전조').flatMap(m => m.makes)).filter(t => !it || it.id || it.mold({ makes: [t], name: '' })), l = ts.map(t => [t, makersOf(t)]);
      if (it && !/하나/.test(q)) return { text: l.some(x => x[1].length > 1) ? `${jo(name, '은', '는')} 대신 쓸 금형이 있습니다.` : `${jo(name, '은', '는')} 대신 쓸 금형이 없습니다.`, ...cut(l.map(([t, m]) => [t, m.map(x => x.id).join(', ') || '지금 쓸 금형 없음', m.length < 2])), src: `${msrc}. 수리 나간 금형은 뺐습니다` };
      const one = l.filter(x => x[1].length === 1); return { text: `지금 쓸 수 있는 금형이 하나뿐인 전조는 ${one.length}가지입니다.`, ...cut(one.map(([t, m]) => [t, m[0].id])), src: `${msrc}. 수리 나간 금형은 뺐습니다` };
    }
    if (!it && /금형\s*(이\s*)?없는|없는\s*금형/.test(q)) {
      const l = D.stock.filter(s => !live.some(m => m.makes.some(t => { const [g, h] = t.toUpperCase().split('-'); return (s.group === g || s.group.replace(/^[A-Z]+/, '') === g) && (!h || !s.h || s.h === h) })));
      return { text: l.length ? `금형 정보에서 금형을 찾지 못한 전조는 ${l.length}가지입니다.` : '재고판의 전조는 모두 금형이 있습니다.', ...cut(l.map(s => [s.label, ''])), src: msrc };
    }
    if (it && /못\s*만[드들]|만들\s*수\s*있/.test(q) && !/금형\s*뭐|어떤\s*금형|뭐\s*있/.test(q)) {
      const ts = uniq(hit.filter(m => !m.scrap && m.kind === '전조').flatMap(m => m.makes)).filter(t => it.id || it.mold({ makes: [t], name: '' })), l = ts.map(t => [t, makersOf(t).map(m => m.id).join(', ') || '못 만듦', !makersOf(t).length]);
      if (l.length) return { text: l.every(x => !x[2]) ? `${jo(name, '은', '는')} 지금 만들 수 있습니다.` : l.every(x => x[2]) ? `${jo(name, '은', '는')} 금형이 수리 나가서 지금 못 만듭니다.` : `${name} 가운데 지금 못 만드는 것이 있습니다.`, ...cut(l), src: msrc };
    }
    if (/못\s*만[드들]/.test(q)) {
      const no = uniq(live.filter(m => away.has(m.id)).flatMap(m => m.makes)).filter(t => !live.some(o => !away.has(o.id) && o.makes.includes(t)));
      return { text: no.length ? `금형이 수리 나가서 지금 못 만드는 전조는 ${no.length}가지입니다.` : '금형 때문에 못 만드는 전조가 없습니다.', ...cut(no.map(t => [t, '', true])), src: msrc };
    }
    if (/(제일|가장|많이|순서)/.test(q) && /찍|타발|shot|샷/i.test(q)) {
      const a = hit.filter(m => !m.scrap && m.shot).sort((x, y) => y.shot - x.shot), none = hit.filter(m => !m.scrap).length - a.length;
      return { text: a.length ? `제일 많이 찍은 금형은 ${title(a[0])} (${a[0].id})이고, ${a[0].shot.toLocaleString()}번입니다.` : 'Shot 수가 적힌 금형이 없습니다.', ...cut(a.map(m => [`${title(m)} (${m.id})`, m.shot.toLocaleString() + '번', m.limit && m.shot >= m.limit]), '개'), note: none ? `Shot 수를 모르는 금형 ${none}개는 뺐습니다.` : '', src: msrc };
    }
    if (/타발|shot|샷|몇\s*번\s*(이나\s*)?찍|한계|기준\s*넘/i.test(q)) {
      const a = hit.filter(m => !m.scrap), over = a.filter(m => m.shot && m.limit && m.shot >= m.limit), l = it ? a : over;
      return { text: it ? `${name} 금형의 Shot 수입니다.` : over.length ? `기준 타발수를 넘은 금형은 ${over.length}개입니다.` : '기준 타발수를 넘은 금형이 없습니다. Shot 수를 적지 않은 금형은 알 수 없습니다.', ...cut(l.map(m => [`${title(m)} (${m.id})`, `${m.shot ? m.shot.toLocaleString() : '모름'} / ${m.limit ? m.limit.toLocaleString() : '모름'}`, over.includes(m)]), '개'), src: `${msrc}. 찍은 수 / 기준 타발수` };
    }
    if ((/수리/.test(q) && /해야|할|가야|보내야|맡겨야|보낼|곧|필요|예정|때\s*(가|된)|다\s*된/.test(q) && !/언제\s*(와|오|돌아)|돌아/.test(q)) || /수명/.test(q)) {
      const need = /수명/.test(q) ? [] : D.need.filter(x => hit.some(m => m.id === x.m)).sort((x, y) => (x.plan || '9') < (y.plan || '9') ? -1 : 1);
      if (need.length) return { text: `수리해야 한다고 적힌 ${name ? name + ' ' : ''}금형은 ${need.length}건입니다.`, ...cut(need.map(x => { const m = D.molds.find(m => m.id === x.m); return [`${title(m)} (${m.id})`, [x.why, x.plan ? `${show(x.plan)} 나갈 예정${x.plan < today ? ', 지남' : ''}` : '나갈 날 안 정함'].filter(Boolean).join(', '), x.plan && x.plan < today] }), '건'), src: '금형 수리 기록' };
      const a = hit.filter(m => !m.scrap && m.shot && m.limit).sort((x, y) => y.shot / y.limit - x.shot / x.limit);
      return { text: a.length ? `${/수명/.test(q) ? '' : `수리해야 한다고 적힌 ${name ? name + ' ' : ''}금형은 없습니다. `}기준 타발수에 많이 찬 금형 순서입니다.` : 'Shot 수와 기준이 적힌 금형이 없어서 알 수 없습니다.', ...cut(a.map(m => [`${title(m)} (${m.id})`, `${Math.round(m.shot / m.limit * 100)}%`, m.shot >= m.limit]), '개'), src: `${msrc}. 찍은 수를 기준 타발수로 나눈 값` };
    }
    const age = m => { const [y, mo, d] = m.made.split('-'); return `${y}년${mo ? ` ${+mo}월` : ''}${d ? ` ${+d}일` : ''}` };
    // 제작일로 고르기: 제일 오래된 것, 새것, 몇 년 넘은 것, 어느 해에 만든 것
    const over = q.match(/(\d+)\s*년\s*(?:넘|이상|지난|지났|된)/), inYear = w && /만든|만들|제작/.test(q);
    if (/오래|낡|최신|최근|새\s*금형|새로\s*만든|신작|제작일|언제\s*(만든|만들|제작)/.test(q) || over || inYear) {
      const live = hit.filter(m => !m.scrap), known = live.filter(m => m.made), none = live.length - known.length, fresh = /최신|최근|새\s*금형|새로|신작/.test(q);
      let a = known.sort((x, y) => (x.made < y.made ? -1 : x.made > y.made ? 1 : 0) * (fresh ? -1 : 1));
      if (inYear) a = a.filter(m => m.made.length < w.from.length && !w.from.startsWith(m.made.slice(0, 7)) ? m.made === w.from.slice(0, 4) && w.to.slice(5) === '12-31' : m.made >= w.from.slice(0, m.made.length) && m.made <= w.to);
      if (over) { const lim = `${now.getFullYear() - over[1]}${today.slice(4)}`; a = a.filter(m => m.made <= lim) }
      const pre = `${name ? name + ' ' : ''}${/카바|전조/.test(q) && !name ? q.match(/카바|전조/)[0] + ' ' : ''}`, note = none ? `제작일이 안 적힌 금형 ${none}개는 뺐습니다.` : '';
      if (!a.length) return { text: known.length ? `${pre}맞는 금형이 없습니다.` : `${pre}금형에 제작일이 적힌 것이 없습니다.`, note, src: msrc };
      const top = a.filter(m => m.made === a[0].made).length;
      return { text: over ? `만든 지 ${over[1]}년 넘은 ${pre}금형은 ${a.length}개입니다.` : inYear ? `${w.label}에 만든 ${pre}금형은 ${a.length}개입니다.` : /제작일|언제/.test(q) ? `${pre}금형을 만든 때입니다.` : `${pre}금형 가운데 제일 ${fresh ? '새것' : '오래된 것'}은 ${title(a[0])} (${a[0].id})${top > 1 ? ` 등 ${top}개` : ''}이고, ${age(a[0])}에 만들었습니다.`, ...cut(a.map(m => [`${title(m)} (${m.id})`, age(m)]), '개'), note, src: msrc };
    }
    if (/수리|고장|돌아/.test(q)) {
      const ids = new Map(D.molds.map(m => [m.id, m])), a = D.repairs.filter(r => hit.includes(ids.get(r.m)));
      return { text: a.length ? `수리 나간 ${name ? name + ' ' : ''}금형은 ${a.length}건입니다.${/왜|이유/.test(q) ? ' 수리 이유입니다.' : /어디|업체/.test(q) ? ' 보낸 곳입니다.' : ''}` : `${name ? name + ' ' : ''}수리 나간 금형이 없습니다.`, ...cut(a.map(r => { const m = ids.get(r.m), late = r.due && r.due < today; if (/왜|이유/.test(q)) return [`${title(m)} (${m.id})`, r.why || '이유 안 적힘']; if (/어디|업체/.test(q)) return [`${title(m)} (${m.id})`, r.shop || '업체 안 적힘']; return [`${title(m)} (${m.id})`, r.due ? `${show(r.due)} ${late ? '예정, 지남' : '돌아올 예정'}` : '돌아올 날 모름', late] }), '건'), src: msrc };
    }
    const old = /폐기/.test(q), a = hit.filter(m => m.scrap === old), gone = old ? 0 : hit.length - a.length, more = /톤|업체|제작|연도/.test(q);
    if (/상태|어디/.test(q) && !/업체|만든\s*(데|곳)|제작/.test(q)) return { text: `${name || '전체'} 금형의 상태입니다.`, ...cut(a.map(m => { const o = outRow(m); return [`${title(m)} (${m.id})`, m.scrap ? '폐기' : o ? `수리 나감${o.shop ? `, ${o.shop}` : ''}` : '수리 나간 기록 없음', !!o] }).sort((x, y) => !!y[2] - !!x[2]), '개'), src: msrc };
    if (it?.id && hit.length === 1 && !more && !/누가/.test(q)) { const m = hit[0], o = outRow(m); return { text: `${m.id} 금형 정보입니다.`, rows: [['종류', m.kind], ['만드는 것', title(m)], ['톤수', m.ton ? (/mm$|톤$/.test(m.ton) ? m.ton : m.ton + '톤') : '모름'], ['만든 곳', m.maker || '모름'], ['만든 때', m.made ? age(m) : '모름'], ['찍은 수', m.shot ? m.shot.toLocaleString() + '번' : '모름'], ['상태', m.scrap ? '폐기' : o ? '수리 나감' : '수리 나간 기록 없음', !!o]], src: msrc } }
    const one = /톤/.test(q) ? m => m.ton ? (/mm$|톤$/.test(m.ton) ? m.ton : m.ton + '톤') : '모름' : /누가|업체|제작사|만든\s*(데|곳)|어디서\s*만/.test(q) ? m => m.maker || '모름' : null;
    if (one) return { text: `${name ? name + ' ' : ''}${kindOf}금형의 ${/톤/.test(q) ? '톤수' : '만든 곳'}입니다.`, ...(it ? { rows: a.map(m => [`${title(m)} (${m.id})`, one(m)]) } : cut(a.map(m => [`${title(m)} (${m.id})`, one(m)]), '개')), src: msrc };
    // 못 알아들은 조건이 있으면 목록을 쏟아 내지 않고 모른다고 한다
    if (/제일|가장|왜|언제|누가|어디|얼마|평균|비싼|무거운|(?:^|\s)(?:큰|작은)|빠른|느린|보다/.test(q)) return sayNo;
    if (!it && !w && q.replace(/금형|전조|카바|기타|폐기|한|된|뭐|있|어|몇|개|전부|모두|다|전체|목록|보여|줘|알려|이름|번호|총|제작|연도|리스트|종류|[은는이가야요의를을좀거것들지금\s?!.,]/g, '')) return sayNo;
    if (!it && /몇\s*개/.test(q)) return { text: `${old ? '폐기한 ' : ''}${kindOf}금형은 모두 ${a.length}개입니다.`, rows: group(a, m => m.kind).map(([k, x]) => [k, c(x.length)]), more: gone ? `폐기한 금형 ${gone}개는 뺐습니다.` : '', src: msrc };
    // 목록은 줄이지 않고 전부 보여 준다
    return { text: a.length ? `${name ? name + ' ' : ''}${old ? '폐기한 ' : ''}${/둘\s*다/.test(q) ? '둘 다 만드는 ' : ''}${kindOf}금형은 ${a.length}개입니다.` : `${name ? name + ' ' : ''}${old ? '폐기한 ' : ''}금형을 찾지 못했습니다.`, rows: a.map(m => { const t = title(m), o = D.repairs.some(r => r.m === m.id); return [t.includes(m.kind) ? t : `${t} ${m.kind}`, more ? [m.ton && (/mm$/.test(m.ton) ? m.ton : m.ton + '톤'), m.maker, m.year && m.year + '년'].filter(Boolean).join(', ') || '모름' : m.id + (o ? ' (수리 나감)' : ''), o && !more] }), more: gone ? `폐기한 금형 ${gone}개는 뺐습니다.` : '', src: msrc };
  }
  const codeRow = (q.toUpperCase().match(/M[CD]V\d{5}/g) || []).flatMap(x => D.codes.flatMap(([j, n, h, ms]) => j === x ? [[x, `전조 ${n}${h ? `, 높이 ${h}` : ''}${ms.length ? ` (${ms.map(m => m[0]).join(', ')})` : ''}`]] : ms.filter(m => m[1] === x).map(m => [x, `카바 ${m[0]}`])));
  if (/M[CD]V\d{5}/i.test(q) && !/몇\s*개|수량|얼마|재고|남|발주|언제|나가|만들|생산|부족/.test(q)) return codeRow.length ? { text: `${codeRow[0][0]} 코드는 ${codeRow[0][1]}입니다.`, ...(codeRow.length > 1 ? cut(codeRow) : {}), src: '코드표' } : { text: `${name || '그 코드'}: 코드표에 없습니다. 비슷한 코드로 대신하지 말고 확인해 주세요.`, src: '코드표' };
  if (/M[CD]V\d{5}/i.test(q) && !it?.hits.length && codeRow.length) return { text: `${codeRow[0][0]} 코드는 ${codeRow[0][1]}입니다.`, body: /^카바/.test(codeRow[0][1]) && /재고|남/.test(q) ? '카바는 재고 자료가 없습니다.' : '', src: '코드표' };
  if (isMade(q)) { if (!known) return unknown; return output(q, D, now, { w, w2: w2 && !w2.bad ? w2 : null, it, name, mine, kind, r }) }
  if (it?.id) return { text: `${name} 금형의 무엇이 궁금하세요?`, asks: [['금형 정보', `${name} 금형 정보`], ['수리 가면 문제', `${name} 금형 수리 가면 문제 있어?`]] };
  if (!known) return unknown;

  if (/높이|안장(?!\s*\d)|종류|(?:형명|전조)\s*(?:뭐|목록|이름)/.test(q) && !/재고|남|나가|나갔|발주|부족|만들|계획|언제/.test(q) && !(it && !it.hits.length)) {
    const l = S.map(s => [s.label, [s.h && `높이 ${s.h}`, s.sad && `안장 ${s.sad}`].filter(Boolean).join(', ') || '높이 안 적힘']);
    return { text: `${name ? name + ' ' : ''}전조는 ${l.length}가지입니다.`, ...(it ? { rows: l } : cut(l)), src: '전조 재고판' };
  }
  if (/생산\s*날짜/.test(q)) {
    if (!kind) return { text: '전조와 카바 중에 어느 것을 볼까요?', asks: ['전조', '카바'].map(k => [k, `${k} ${q.trim()}`]) }; // 전조와 카바는 생산날짜를 따로 적는다(사용자 지시)
    const a = orders(D, w ? w.from : today, w ? w.to : it ? '9999' : today).filter(x => mine(x) && x.kind === kind), none = /안\s*적|없는|빠진|빈|안\s*쓴/.test(q), l = a.map(x => [`${show(x.date)} ${x.model}`, stamped(D, x.code, x.date) || '안 적힘']).filter(x => !none || x[1] === '안 적힘'), lab = w ? w.label : it ? '오늘부터' : '오늘';
    return { text: a.length ? none ? `${lab} ${name ? name + ' ' : ''}발주 가운데 생산날짜를 안 적은 ${jo(kind, '은', '는')} ${l.length}가지입니다.` : `${lab} ${name ? name + ' ' : ''}${kind} 생산날짜입니다.` : `${lab} ${name ? name + ' ' : ''}발주가 없습니다.`, ...cut(uniq(l.map(x => x.join('|'))).map(x => x.split('|')).map(x => [x[0], x[1], x[1] === '안 적힘'])), src: '발주서의 생산날짜' };
  }
  if (/준비|체크/.test(q) && !it) {
    const ds = uniq(orders(D, w ? w.from : today, w ? w.to : '9999').filter(x => sort ? x.t === sort : w || x.t === '확정').map(x => x.date)), ks = kind ? [kind] : ['전조', '카바'], l = ds.map(d => { const plan = !D.days.has(d), no = ks.filter(k => !checked(D, d, k, plan)); return [`${show(d)}${plan ? ' (임시)' : ''}`, no.length === ks.length ? '준비 안 됨' : no.length ? `${no[0]}만 남음` : '준비 완료', !!no.length] }), left = l.filter(x => x[2]).length;
    return { text: !ds.length ? `${w ? w.label : '오늘부터'} 발주가 없습니다.` : ds.length === 1 ? `${l[0][0]} ${kind ? kind + ' ' : ''}발주는 ${{ '준비 완료': '준비가 끝났습니다', '준비 안 됨': '아직 준비 완료 체크가 없습니다' }[l[0][1]] || `${l[0][1].replace('만 남음', '')}만 준비 완료 체크가 없습니다`}.` : left ? `준비 완료 체크가 안 된 ${kind ? kind + ' ' : ''}발주는 ${left}일입니다.` : `${kind ? kind + ' ' : ''}발주는 모두 준비가 끝났습니다.`, ...(ds.length > 1 ? cut(l, '일') : {}), src: '발주서의 준비 완료 체크' };
  }

  // 발주 날짜를 고르는 질문
  const pick = orders(D, w ? w.from : today, w ? w.to : '9999-12-31').filter(x => mine(x) && (!kind || x.kind === kind)), nm = name ? name + ' ' : '', days = uniq(pick.map(x => x.date));
  if (/확정/.test(q) && /(언제|어디|며칠)\s*까지/.test(q)) { const f = D.firm.filter(mine).map(x => x.date).sort().pop(); return { text: f ? `${nm}확정 발주서는 ${show(f)} 것까지 있습니다.` : `${nm}확정 발주서가 없습니다.`, src: osrc } }
  if (/계획/.test(q) && /언제\s*(거|것|꺼|나온|자|까지)|최신|배포|며칠\s*(거|것|자)/.test(q)) return { text: D.asof ? `${show(D.asof)}에 배포된 조립계획서입니다.` : '조립계획서 배포일이 적혀 있지 않습니다.', body: `계획은 ${show(lastPlan)}까지 있습니다.` };
  const edge = r.match(/(다음|첫|처음|마지막|(?:제일|가장|맨)\s*(?:빠른|늦은|먼저|나중|처음|마지막|빨리|늦게))\s*(?:번|으로|에)?\s*(?:에\s*)?(?:전조|카바)?\s*(발주|나가|나갈|출고|날|거|것)/);
  if (edge) {
    const l = /다음/.test(edge[1]) && !w ? days.filter(d => d > today) : days.filter(d => d >= today || (w && w.to < today)), d = /마지막|늦|나중/.test(edge[1]) ? l[l.length - 1] : l[0]; if (!d) return { text: `${nm}발주가 없습니다.`, src: osrc };
    const x = pick.filter(y => y.date === d); return { text: `${nm}${edge[1].trim()} 발주는 ${show(d)}이고, ${pair(x)}입니다.${x.every(y => y.t === '임시') && d >= today ? ' 아직 임시입니다.' : ''}`, rows: group(x, y => y.model).map(([m, y]) => [m, pair(y)]), src: osrc };
  }
  if (/(많은|적은|바쁜|한가한|많이\s*나가는)\s*날/.test(q)) {
    const few = /적은|한가한/.test(q), l = days.map(d => [d, pick.filter(y => y.date === d)]).map(([d, x]) => [d, sum(x.filter(y => y.kind === (kind || '전조')))]).filter(x => x[1]).sort((a, b) => few ? a[1] - b[1] : b[1] - a[1]);
    return { text: l.length ? `${nm}발주가 제일 ${few ? '적은' : '많은'} 날은 ${show(l[0][0])}이고, ${kind || '전조'} ${c(l[0][1])}입니다.` : `${nm}발주가 없습니다.`, ...cut(l.map(([d, v]) => [show(d), c(v)]), '일'), src: osrc };
  }
  if (/(없는|쉬는|비는)\s*날/.test(q)) {
    const l = []; for (let k = 0, d; (d = iso(plus(now, k))) <= end && k < 370; k++) if (d >= (w ? w.from : today) && ![0, 6].includes(plus(now, k).getDay()) && !days.includes(d)) l.push(d);
    return { text: l.length ? `${show(end)}까지 평일 가운데 ${nm}발주가 없는 날은 ${l.length}일입니다.` : `${show(end)}까지 평일에는 모두 ${nm}발주가 있습니다.`, ...cut(l.map(d => [show(d), '']), '일'), src: osrc };
  }
  if (/수출|내수/.test(q)) {
    const e = /수출/.test(q), both = e && /내수/.test(q), x = D.plan.filter(y => y.date >= (w ? w.from : today) && y.date <= (w ? w.to : '9999') && mine(y) && y.kind === (kind || '전조')), l = group(x.filter(y => both || y.exp === e), y => y.model).sort((a, b) => sum(b[1]) - sum(a[1])).map(([m, y]) => [m, c(sum(y))]);
    return { text: `${w ? w.label : '오늘부터'} ${nm}${both ? `수출은 ${c(sum(x.filter(y => y.exp)))}, 내수는 ${c(sum(x.filter(y => !y.exp)))}` : `${e ? '수출' : '내수'}은 ${kind || '전조'} ${c(sum(x.filter(y => y.exp === e)))}`}입니다.`.replace('내수은', '내수는'), ...(both ? {} : cut(l)), src: '조립계획서' };
  }

  // 왜 부족한지, 뭐가 문제인지: 어느 날 발주에서 몇 개 모자라는지 보여 준다
  if (it && (why || (/충분|넉넉|괜찮|여유|부족|모자/.test(bare) && !/만들|언제|며칠|버티|버텨|이하|미만|아래|밑/.test(q))) && !qty.length) {
    if (end < today) return { text: '지난 날짜로는 계산할 수 없습니다.' };
    if (!S.length) return { text: `${name}의 전조 재고를 찾지 못했습니다.`, src };
    const all = S.map(s => ({ s, ...run(D, s, today, end) })).sort((a, b) => a.v - b.v), z = all.filter(x => x.first).sort((a, b) => a.first < b.first ? -1 : 1)[0] || all[0];
    const o = orders(D, today, end).filter(x => x.kind === '전조' && z.s.codes.includes(x.code)), have = left(z.s) + sum(orders(D, today, '9999').filter(x => x.t === '확정' && x.kind === '전조' && z.s.codes.includes(x.code)));
    let v = have; const days = group(o, x => x.date).map(([d, x]) => { v -= sum(x); return [`${show(d)} ${c(sum(x))} 나감${x.every(y => y.t === '임시') ? ' (임시)' : ''}`, val(v), v < 0] }), i = days.findIndex(x => x[2]), n = days.length > MAXROW && i >= MAXROW ? i - MAXROW + 1 : 0;
    return { text: z.first ? `${z.s.label} 전조가 ${show(z.first)}${o.some(x => x.date === z.first) ? ' 발주' : ''}부터 모자랍니다.` : z.v < LOW ? `${z.s.label} 전조는 모자라지는 않지만, ${o.length ? `${show(end)}까지 나가면 ` : ''}${c(z.v)}만 남습니다.` : `${name} 전조는 ${show(end)}까지 다 나가도 모자라지 않습니다.`,
      body: z.v < 0 ? `${have > 0 ? `지금 있는 것은 ${c(have)}인데` : '지금 남은 것이 없는데'} ${show(end)}까지 ${c(z.used)}가 나가야 해서 ${c(-z.v)} 모자랍니다.` : z.v < LOW ? `${o.length ? '' : `${show(end)}까지 나갈 발주는 없습니다. `}부족으로 보는 기준은 ${c(LOW)}입니다.` : '',
      ...(z.v < LOW ? { rows: days.slice(n, n + MAXROW), more: days.length > MAXROW ? `모두 ${days.length}일 가운데 ${MAXROW}일만 보여 줍니다.` : '' } : cut(all.map(x => [x.s.label, val(x.v)]))),
      note: z.v < LOW && all.length > 1 ? `다른 ${name}: ${all.filter(x => x !== z).map(x => `${x.s.label} ${val(x.v)}`).join(', ')}` : '', src: `확정과 임시 발주를 뺀 계산. ${src}` };
  }
  // 기간 견주기
  const past = (a, b) => orders(D, a, b).filter(r => r.kind === '전조' && mine(r));
  if ((/보다/.test(bare) || (w && w2 && /비교|차이/.test(bare))) && (w || /많|적|늘|줄|비교/.test(q)) && !qty.length) {
    let a = w, b = w2; const mon = x => ({ ...when(`${x.getFullYear()}년 ${x.getMonth() + 1}월`, now) });
    if (!b || b.bad) { a = w && /주/.test(w.text) ? when('이번 주', now) : mon(now); b = w || mon(plus(new Date(now.getFullYear(), now.getMonth(), 1), -1)) }
    if (a.from < b.from) [a, b] = [a, b]; const [n, o] = a.from > b.from ? [a, b] : [b, a], A = past(n.from, n.to), B = past(o.from, o.to);
    if (!A.length || !B.length) return { text: `${!A.length ? n.label : o.label} 형명별 자료가 없어서 견줄 수 없습니다.`, src: osrc };
    const diff = uniq([...A, ...B].map(r => r.model)).map(m => [m, sum(A.filter(r => r.model === m)) - sum(B.filter(r => r.model === m))]), less = /적|줄/.test(q), l = diff.filter(x => less ? x[1] < 0 : x[1] > 0).sort((x, y) => less ? x[1] - y[1] : y[1] - x[1]);
    return { text: `${name ? name + ' ' : ''}전조 합계는 ${o.label} ${c(sum(B))}, ${n.label} ${c(sum(A))}입니다. ${o.label}보다 ${n.label}에 ${less ? '적은' : '많은'} 형명은 ${l.length}가지입니다.`, ...cut(l.map(x => [x[0], `${c(Math.abs(x[1]))} ${less ? '적음' : '많음'}`])), src: `${osrc}${n.to >= today ? '. 아직 안 나간 계획도 들어 있습니다' : ''}` };
  }
  if ((/제일|가장|순서/.test(q) || (!it && /많은|많이/.test(q) && !qty.length)) && /재고|남/.test(q) && !/발주|나가/.test(q)) {
    const few = /적|없/.test(q), l = [...S].sort((x, y) => (left(x) - left(y)) * (few ? 1 : -1));
    if (l.length) return { text: `제일 ${few ? '적게' : '많이'} 남은 ${name ? name + ' ' : ''}전조는 ${l[0].label}이고, ${val(left(l[0]))}입니다.`.replace('부족입니다', '부족합니다').replace('남음입니다', '남았습니다'), ...cut(l.map(s => [s.label, val(left(s)), left(s) < 0])), src };
  }
  if (/(제일|가장|많이\s*나간|많이\s*나가|순위|순서)/.test(q) && !/부족|모자|만들|문제/.test(q)) {
    const from = w ? w.from : now.getFullYear() + '-01-01', to = w ? w.to : today, a = past(from, to), l = group(a, r => r.model).map(([m, x]) => [m, sum(x)]).sort((x, y) => /적게|적은|안\s*나/.test(q) ? x[1] - y[1] : y[1] - x[1]);
    return { text: l.length ? `${w ? w.label + '에' : '올해'} ${/적게|적은|안\s*나/.test(q) ? '적게' : '많이'} 나가는 전조 순서입니다. 모두 ${c(sum(a))}입니다.` : `${w ? w.label : '올해'} 자료가 없습니다.`, ...cut(l.map(([m, v]) => [m, c(v)])), src: osrc };
  }
  // 몇 개 더 나가면 / 몇 개 있으면 되는지
  if (it && qty.length && !sort && /나가면|나가도|빠지면|빠져도|괜찮|발주|주문|가능|돼|되나|될까|충분/.test(bare)) {
    if (!S.length) return { text: `${name}의 전조 재고를 찾지 못했습니다.`, src };
    const l = S.map(s => [s.label, run(D, s, today, end, qty[0]).v]);
    return { text: S.length === 1 ? l[0][1] < 0 ? `${c(qty[0])}가 더 나가면 ${c(-l[0][1])} 모자랍니다.` : `${c(qty[0])}가 더 나가도 ${c(l[0][1])} 남습니다.` : `각각 ${c(qty[0])}씩 더 나갈 때입니다.`, ...cut(l.map(([a, v]) => [a, val(v), v < 0])), src: `${show(end)}까지의 확정과 임시 발주를 뺀 값. ${src}` };
  }
  if (!w && !/만들/.test(q) && (/마이너스|바닥난|바닥났|다\s*떨어[진졌]/.test(q) || /재고.*없는|없는\s*재고/.test(q) || (qty.length && qty[0] === 0))) {
    const l = S.filter(s => left(s) <= 0).sort((a, b) => left(a) - left(b)), soon = S.filter(s => left(s) > 0 && run(D, s, today, end).first).length;
    return { text: l.length ? `남은수량이 없거나 모자라는 ${name ? name + ' ' : ''}전조는 ${l.length}가지입니다.` : `남은수량이 없는 ${name ? name + ' ' : ''}전조는 없습니다.`, ...cut(l.map(s => [s.label, val(left(s)), true])), note: soon ? `임시 발주까지 나가면 ${soon}가지가 더 모자랍니다.` : '', src };
  }
  if (it && qty.length && /있어|있나|있니|되나|될까/.test(q) && S.length) { const ok = S.filter(s => left(s) >= qty[0]); return { text: ok.length ? `${c(qty[0])} 넘게 남은 ${name} 전조는 ${ok.length}가지입니다.` : `${c(qty[0])}가 남은 ${name} 전조는 없습니다.`, ...cut(S.map(s => [s.label, val(left(s)), left(s) < qty[0]])), src } }
  if (qty.length && /이상|넘는|넘게|많은|많이/.test(q) && /재고|남/.test(q)) { const l = S.filter(s => left(s) >= qty[0]).sort((a, b) => left(b) - left(a)); return { text: `남은수량이 ${c(qty[0])} 이상인 ${name ? name + ' ' : ''}전조는 ${l.length}가지입니다.`, ...cut(l.map(s => [s.label, val(left(s))])), src } }
  const lim = v => qty.length && /이하/.test(q) ? `${c(qty[0])} 이하인` : `${c(v)}보다 적은`;
  const plan = /계획|임시|조립/.test(q), short = /부족|모자|문제|떨어진|적게\s*남|적은|밑|아래|미만|이하/.test(q), low = short && qty.length ? qty[0] + (/이하/.test(q) ? 1 : 0) : LOW;
  if (end < today && (short || /만들/.test(q))) return { text: '지난 날짜로는 계산할 수 없습니다.' };
  const lost = sum(orders(D, today, end).filter(r => r.kind === '전조' && !D.stock.some(s => s.codes.includes(r.code)))), warn = lost && !it ? `금형을 모르는 발주 ${c(lost)}는 빼고 계산했습니다. ` : '';
  // 무엇부터, 얼마나 만들지 / 언제 떨어지는지
  if (/만들|생산해|찍어야|뭐\s*해야|뭘\s*해야|(?:제일|가장)\s*문제|언제.*(떨어|바닥|모자|부족)|며칠|버티|버텨/.test(q) || (!it && !w && /문제/.test(q))) {
    const all = S.map(s => ({ s, ...run(D, s, today, end) })), l = all.filter(x => x.v < LOW).sort((a, b) => (a.first || '9') < (b.first || '9') ? -1 : (a.first || '9') > (b.first || '9') ? 1 : a.v - b.v);
    if (it && all.length && /떨어|바닥|부족|모자|며칠|버티|버텨/.test(q)) {
      const f = all.filter(x => x.first).sort((a, b) => a.first < b.first ? -1 : 1);
      return { text: f.length ? `${f[0].s.label} 전조가 ${show(f[0].first)}부터 모자랍니다.` : `${name} 전조는 ${show(end)}까지 떨어지지 않습니다.`, ...cut(all.map(x => [x.s.label, x.first ? `${show(x.first)}부터 부족` : val(x.v), !!x.first])), src: `확정과 임시 발주를 뺀 계산. ${src}` };
    }
    if (!l.length) return { text: `${name ? name + ' 전조는 ' : ''}${show(end)}까지 ${c(LOW)} 넘게 남습니다. 급히 만들 것이 없습니다.`, ...(it ? cut(all.map(x => [x.s.label, val(x.v)])) : {}), src: warn + src };
    return { text: `${show(end)}까지 나간 뒤에 ${c(LOW)}가 남으려면 이만큼 만들어야 합니다. 먼저 떨어지는 순서입니다.`, ...cut(l.map(x => [x.s.label, `${c(LOW - x.v)} 만들기${x.first ? `, ${show(x.first)}부터 부족` : ''}`, !!x.first])), src: `${warn}확정과 임시 발주를 뺀 계산. ${src}` };
  }
  if (short) {
    const far = w || plan, l = S.map(s => [s.label, far ? run(D, s, today, end).v : left(s)]).filter(x => x[1] < low).sort((a, b) => a[1] - b[1]), minus = l.filter(x => x[1] < 0).length, pre = far ? `${show(end)}까지 계획대로 나가면 ` : '';
    return { text: !l.length ? `${pre}남은수량이 ${lim(low)} ${name ? name + ' ' : ''}전조가 없습니다.` : `${pre}남은수량이 ${lim(low)} 전조는 ${l.length}가지입니다.${minus ? ` 그중 ${minus}가지는 모자랍니다.` : ''}`, ...cut(l.map(([a, v]) => [a, val(v), v < 0])), src: (far ? warn : '') + src };
  }
  if (/코드/.test(q) && it) {
    const l = D.codes.flatMap(([j, n, h, ms]) => ms.filter(m => it.models.has(m[0])).map(m => [m[0], [j, m[1]].filter(Boolean).join(', ')]));
    return { text: l.length ? `${name} 코드입니다. 전조, 카바 순서입니다.` : `${name} 코드를 찾지 못했습니다.`, ...cut(l), src: '코드표' };
  }
  if (!w && !it && /^\s*(이미\s*)?(발주\s*)?(이미\s*)?나간\s*(발주|거|것)?\s*(뭐|있|보여|알려|[은는?]|$)/.test(q)) return { text: '언제 나간 것을 볼까요?', asks: [['이번 주', '이번 주 나간 거'], ['이번 달', '이번 달 나간 거'], ['지난달', '지난달 나간 거']] };
  if (!w && !it && !sort && !plan && /나가|나갈|나갔|발주|언제|출고/.test(q) && q.replace(/발주|출고|나가|나갈|나갔|앞으로|오늘|전조|카바|언제|뭐|무엇|있|없|어|몇|개|전부|모두|다|전체|목록|보여|줘|알려|얼마|총|합계|수량|남|예정|[서은는이가야요의를을좀거것들지금나니\s?!.,]/g, '')) return { text: '그 질문은 아직 모르겠습니다.', body: '이렇게 물어봐 주세요. 예: 280 전조 몇 개 남았어? 이번 주 뭐 나가?', ...HELP };
  if (w || plan || /나가|나갈|나갔|발주|언제|출고|확정/.test(q)) {
    if (w && w.to < today && /남은\s*발주/.test(q)) return { text: `${w.label} 발주가 실제로 나갔는지는 자료에 적혀 있지 않습니다. 날짜가 지난 발주는 나간 것으로 봅니다.`, asks: [['그때 발주 보기', `${w.text} ${it ? it.text.join(' ') : ''} 발주`], ['오늘부터 남은 발주', '남은 발주']], src: osrc };
    const from = w ? w.from : today, to = w ? w.to : '9999-12-31', inr = r => r.date >= from && r.date <= to && (!w?.parts || w.parts.some(p => r.date >= p[0] && r.date <= p[1])), byDate = (x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0;
    // 확정만, 임시만 물으면 그 발주서만 본다. 임시만 볼 때는 확정이 나온 날의 임시도 보여 준다
    const which = (/확정/.test(q) && /임시|계획/.test(q)) || /확정\s*(이|인|됐|된|났|나왔|맞)/.test(q);
    const pool = which ? orders(D, from, to).filter(inr).filter(x => x.date >= today || to < today) : sort === '확정' ? D.firm.filter(inr).sort(byDate) : sort === '임시' ? D.plan.filter(inr).map(r => ({ ...r, t: '임시' })).sort(byDate) : orders(D, from, to).filter(inr);
    const a = pool.filter(r => mine(r) && (!kind || r.kind === kind)), lab = `${w ? w.label : '오늘부터'}${sort && !which ? ` ${sort}` : ''}`, yr = w && !w.day && /-01$/.test(w.from) && ((w.to === today && !/주/.test(w.label)) || +iso(plus(new Date(w.to + 'T00:00'), 1)).slice(8) === 1) && D.years[w.from.slice(0, 4)];
    // 해나 달을 물었는데 형명별 자료가 그 앞부분에 없으면, 합계는 월별 합계로 말하고 형명별은 어디부터인지 밝힌다
    const first = [...D.firm, ...D.plan].reduce((m, r) => r.date < m ? r.date : m, '9999'), gap = w && !w.day && first < '9999' && w.from < iso(plus(new Date(first + 'T00:00'), -7)), since = gap ? `형명별 자료는 ${first.slice(0, 4)}년 ${show(first)}부터 있습니다.` : '';
    const whole = gap && yr && !it && !sort && kind !== '카바' && w.from.slice(0, 4) === w.to.slice(0, 4) ? yr.slice(w.from.slice(5, 7) - 1, +w.to.slice(5, 7)).reduce((x, y) => x + num(y), 0) - (w.to === today ? sum(D.plan.filter(r => r.kind === '전조' && r.date > today && r.date.slice(0, 7) === today.slice(0, 7))) : 0) : 0;
    if (!a.length) { const v = yr && !it ? w.from.slice(0, 7) === w.to.slice(0, 7) ? num(yr[+w.from.slice(5, 7) - 1]) : yr.reduce((x, y) => x + num(y), 0) : 0; const other = sort && orders(D, from, to).filter(r => mine(r) && r.t !== sort).length; if (other) return { text: `${lab} ${name ? name + ' ' : ''}발주는 없습니다. ${sort === '임시' ? '확정만 있습니다' : to < today ? '지난 날은 나간 기록만 있습니다' : '아직 임시만 있습니다'}.`, asks: [[sort === '임시' ? '확정 보기' : to < today ? '나간 기록 보기' : '임시 보기', `${w ? w.text : ''} ${it ? it.text.join(' ') : ''} ${sort === '확정' ? '임시' : '확정'} 발주`]], src: osrc }; return v ? { text: `${w.label} 전조는 모두 ${c(v)}입니다. 형명별 자료는 없습니다.`, src: '월별 합계' } : { text: `${lab} ${name ? name + ' ' : ''}발주가 없습니다.`, body: w?.day && from >= today && (x => x ? `그다음 ${name ? name + ' ' : ''}발주는 ${show(x.date)}입니다.` : '')(orders(D, from, '9999').find(x => mine(x) && x.date > from)) || since, src: osrc } }
    // 확정이야 임시야?
    if (which && to < today) return { text: `${w.label}은 이미 지난 날이라 나간 기록만 있습니다.`.replace(/([가-힣)])은 이미/, (x, k) => jo(k, '은', '는') + ' 이미'), src: osrc };
    if (which) {
      const f = a.filter(r => r.t === '확정'), p = a.filter(r => r.t === '임시'), ds = group(a, r => r.date);
      return { text: `${w ? w.label : '오늘부터'} ${name ? name + ' ' : ''}발주는 ${!p.length ? '모두 확정입니다' : !f.length ? '아직 임시입니다. 확정 발주서는 없습니다' : '확정과 임시가 섞여 있습니다'}.`, ...cut(ds.map(([d, x]) => [show(d), `${x[0].t}, ${pair(x)}`]), '일'), src: osrc };
    }
    // 되묻기: 확정과 임시를 나눠 보기, 요일만 적었을 때 다른 주 보기
    const asks = [], it1 = it ? it.text.join(' ') + ' ' : '', k1 = kind ? kind + ' ' : '';
    if (w && !w.parts && !/부터|까지|나갔|나간|남은/.test(q)) {
      const wd = w.text.match(/^\s*([월화수목금토일]요일)$/);
      if (wd) for (const p of ['지난주', '이번 주', '다음 주']) { const x = when(`${p} ${wd[1]}`, now); if (x.from !== w.from) asks.push([`${p} ${wd[1]}`, `${p} ${wd[1]} ${it1}${k1}${sort ? sort + ' ' : ''}발주`]) }
      if (!sort && D.firm.some(r => inr(r) && mine(r)) && D.plan.some(r => inr(r) && mine(r))) for (const s of ['확정', '임시']) asks.push([`${s}만`, `${w.text} ${it1}${k1}${s} 발주`]);
    }
    // 지난 날의 계획 자료는 이미 나간 기록이다
    const b = sort ? a : a.map(r => (r.t === '임시' && r.date < today) || (w && !w.day && to <= today && r.date <= today) ? { ...r, t: '나간 것' } : r);
    const t = ['나간 것', '확정', '임시'].map(k => [k, b.filter(r => r.t === k)]).filter(x => x[1].length).map(([k, x]) => `${(to <= today && k === '나간 것') || sort ? '' : k + ' '}${['전조', '카바'].map(z => [z, sum(x.filter(r => r.kind === z))]).filter(z => z[1]).map(z => `${z[0]} ${c(z[1])}`).join(', ')}`).join(' / ');
    const byDay = it && !w?.day, tag = x => !sort && x.every(r => r.t === '임시') && to >= today ? ' (임시)' : '';
    const l = byDay ? group(b, r => r.date + '|' + r.model).map(([k, x]) => [`${show(k.slice(0, 10))} ${x[0].model}`, pair(x) + tag(x)]) : group(b, r => r.model).sort((x, y) => sum(y[1]) - sum(x[1])).map(([m, x]) => [m, pair(x) + tag(x)]);
    return { text: whole ? `${w.label} 전조는 모두 ${c(whole)}입니다.${to > today ? ' 오늘 뒤로 잡힌 것도 들어 있습니다.' : ''}` : `${lab} ${name ? name + ' ' : ''}발주는 ${t}입니다.`, body: whole ? `${since} 그 뒤로는 ${t}입니다.` : since, ...(w?.day ? { rows: l } : cut(l, byDay ? '줄' : '가지')), asks, note: /왜|이유/.test(q) ? '왜 그런지는 자료에 적혀 있지 않습니다.' : '', src: sort === '확정' ? '확정 발주서' : sort === '임시' ? `임시 발주서${D.asof ? `, 조립계획서 ${show(D.asof)} 배포` : ''}` : osrc };
  }
  if (/재고|남|몇\s*개|수량|얼마|있어|있나|비교|차이/.test(q)) {
    if (kind === '카바') return { text: '카바는 재고 자료가 없습니다. 카바는 나갈 날짜와 수량만 알 수 있습니다.' };
    if (!it) return /재고|남|전조/.test(q) ? { text: `전조는 ${S.length}가지, 남은수량은 모두 ${c(S.reduce((x, s) => x + left(s), 0))}입니다. 적게 남은 순서입니다.`, ...cut([...S].sort((a, b) => left(a) - left(b)).map(s => [s.label, val(left(s)), left(s) < 0])), src } : { text: '어떤 전조인지 형명을 같이 적어 주세요. 예: 280 전조 몇 개 남았어?', ...HELP };
    if (!S.length) return { text: `${name}의 전조 재고를 찾지 못했습니다.`, src };
    if (S.length === 1) { const s = S[0], v = left(s); return { text: `${it.byModel ? `${name}에 쓰는 ` : ''}${s.label} 전조는 ${v < 0 ? c(-v) + ' 부족합니다' : c(v) + ' 남았습니다'}.`, rows: [['총수량', c(s.total)], ['나가는 수량', c(s.out)], ['남은수량', c(v), v < 0]], src } }
    return { text: `${name} 전조는 ${S.length}가지입니다. 남은수량입니다.`, ...cut(S.map(s => [s.label, val(left(s)), left(s) < 0])), src };
  }
  (ctx.keep || ctx).last = ctx.keep ? ctx.keep.last : null;
  if (it) { const n = it.text.join(' '); return { text: `${name}의 무엇이 궁금하세요?`, asks: [[`남은 재고`, `${n} 전조 몇 개 남았어?`], ['나갈 날짜', `${n} 언제 나가?`], ['금형', `${n} 금형은 뭐가 있어?`]] } }
  return { text: '그 질문은 아직 모르겠습니다.', body: '이렇게 물어봐 주세요. 예: 280 전조 몇 개 남았어? 이번 주 뭐 나가?', help: true };
}
// ---------- 모르면 모른다고 한다 (사용자 지시: 틀린 답을 말하지 말고 모르겠다고 할 것) ----------
// 아는 낱말로 다 읽히지 않는 질문에는 답하지 않는다. 모르는 말을 빼고 답하면 틀린 답이 되기 때문이다
const KNOWN = new Set(`재고 전조 카바 커버 케이스 금형 몰드 발주 발주서 주문 주문서 출고 출하 납품 납기 선적 생산 생산량 생산날짜 생산일정 생산실적 실적 계획 계획서 조립 조립계획 조립계획서 일정 수출 내수 수리 정비 보수 수선 고장 고치 고친 고칠 고쳐 고쳤 고침 코드 품번 형명 모델 제품 물건 품목 기종 종류 가지 배터리 지게차 안장 높이 원자재 재질 캐비티 싸이클타임 사이클타임 싸이클 사이클 타임 등급 자산 자산번호 번호 부품 타발 타발수 한계 기준 수명 톤수 샷수 기록 이력 정보 상태 업체 제작 제작업체 제작일 라벨 목록 현황 내역 리스트 상황 자료 숫자 수량 물량 개수 총수량 남은수량 잔량 잔고 보유 보유량 합계 전체 전부 모두 누적 평균 월평균 연평균 일평균 최고 최저 최대 최소 순위 순서 추이 비교 대비 차이 증감 비율 표 그래프
오늘 내일 어제 모레 그제 그저께 글피 금일 명일 익일 전일 이번 다음 다다음 지난 지지난 저번 다음번 금주 차주 내주 전주 금월 익월 차월 전월 내달 담달 담주 이달 올해 작년 재작년 내년 금년 전년 전년도 지난해 새해 연말 연초 월말 월초 주말 평일 매일 매주 매달 매년 해마다 하루 이틀 일주일 보름 한달 두달 세달 상반기 하반기 반기 분기 초순 중순 하순 이맘때 요맘때 최근 요즘 지금 현재 여태 이제 이미 벌써 아직 앞으로 나중 먼저 마지막 처음 며칠 언제 언제쯤 요일 월요일 화요일 수요일 목요일 금요일 토요일 일요일 월별 연도별 년도별 달별 날짜 날짜별 요일별 일별 연도 년도 연간 월간 주간 역대 보통 평소 대략
부족 모자라 모자란 모자랄 모자람 모자랐 충분 넉넉 여유 괜찮 바닥 떨어져 떨어지 떨어진 떨어질 떨어졌 버텨 버티 버틸 딸리 딸려 모지라 마이너스 많이 많은 많아 많고 많았 많지 적게 적은 적어 적고 높은 낮은 얼마 얼마나 얼마치 제일 가장 넘는 넘은 넘게 넘었 넘어 이상 이하 미만 초과 아래 밑으로 이내 급한 급하 급해 빠른 빨리 늦은 오래된 오래 낡은 최신 새것 새거 예비 여벌 대신 대체 하나 하나밖에 둘다 둘중 하나뿐
나가 나간 나갈 나갔 나감 나갑 나갈까 나온 나오 나올 나와 나왔 들어가 들어간 들어갈 들어갔 들어오 들어온 들어올 들어와 들어왔 돌아오 돌아온 돌아올 돌아와 돌아왔 보내 보낸 보낼 보냈 맡기 맡긴 맡길 맡겨 맡겼 남아 남은 남을 남는 남았 남음 남지 남나 남냐 남겨 남습 만들 만드 만든 만듦 찍어 찍은 찍을 찍었 찍는 찍고 찍나 사출 뽑아 뽑은 뽑을 뽑았 만약 내보내 빠지 빠진 빠져 끝나 끝난 끝내 끝났 바꾸 바꿔 바꿀 바뀌 바뀐 바뀜 수정 변경 추가 취소 삭제 지워 등록 더하 빼줘 적는 적으 적은거 적힌 적었 안적은 누르 눌러 확인 체크 준비 완료 인쇄 출력 다운 엑셀 새로고침 불러오 업데이트 최신화 갱신 배포 배포일 도착 필요 가능 불가능 예정 예정인 확정 임시 폐기 폐기한 새로 다시 자세히 나머지 문제 이유 영향 우선 우선순위 인기 잘나가 바쁜 한가 한가한 쉬는 비는 없는 없이 없어 없나 없지 없었 없으 없음 있는 있어 있나 있지 있을 있으 있었 있음 있습 필요한 해당 사용 쓰는 쓰고 쓰나 쓰여 쓰이 같이 같은 같아 각각 따로 섞여 다른 달라 틀린 틀려 틀렸 틀리 안맞 맞아 맞는 맞나 맞지 맞춰
둘 어때 어떠 이렇게 저렇게 그렇게 이런 저런 그런 무엇 뭐야 뭐부터 뭐가 뭐뭐 뭔가 뭔데 뭔지 무슨 어떤 어느 어디 어디서 어디로 어디에 어떻게 어떡 어째서 누가 누구 얼마야 몇개 몇가지 몇톤 몇번 몇월 몇일 몇년 몇건 몇종 몇벌 몇달 몇주 몇이 그날 그때 그거 그건 그게 그것 이거 이건 이게 이것 저거 그럼 그러면 그런데 그리고 근데 혹시 저기 여기 우리 회사 우리회사 백산 산업 챗봇 로봇 진짜 정말 그냥 일단 알려 알려줘 보여 보여줘 말해 말해줘 가르쳐 찾아 찾아줘 찾는 찾을 찾고 궁금 궁금해 볼래 볼까 보고 보는 보면 보자 봐줘 뽑아줘 정리 정리해 합쳐 합친 더한 합해 나눠 별로 거의 정도 이름 의미 뜻이 방법 사용법 계산 표로 그래프로 문의 이후 이전 사이 중에 가운데 순으로 순번 동안 기간 전에 뒤에 후에 말까지 초까지 요약 간추려 브리핑 중요한 중요 할일 안녕 안녕하세요 고마워 감사 수고 반가 도와 도움말 농담 웃긴 심심 게임 시간 당장 추정 예상 예측 불러 기억 표시 정상 수리비 사용중 작업 해야 하면 되면 그만큼 이만큼 만큼 계속 매번 자주 가끔 총합 총량 총계 이번달 이번주 다음달 다음주 지난달 지난주 저번달 저번주 만들어진 생겨 생기 생긴 생길 생겼 늘었 늘어 늘어난 늘고 줄었 줄어 줄어든 줄고 예전 받을 받은 받는 받아 받았 바닥난 미출고 고장난 경우 나면 화면 탭 버튼 단추 재고판 구글시트 시트 사백 삼백 이백 오백 백 천 만`.split(/\s+/));
const ONE = new Set([...'날달해주월일년개톤번건거것게걸뭐몇왜총더덜못안다또꼭잘좀첫새그이저때곳데수말초중뒤후전내표뜻법봐써쓴쓸와온올갈간갔가할한함하돼된될되됐됨있없좋줘오곧딱각샷점분천백만쯤별낼볼본남순적많째했왔봤모둘탭']), TAIL = new Set(`은 는 이 가 을 를 의 에 도 만 로 와 과 랑 나 요 야 냐 니 지 죠 임 들 뿐 고 면 서 까 네 데 래 게 거 것 건 걸 음 다 어 아 해 했 하 한 할 함 되 된 될 돼 됐 됨 던 줘 주 줄 세 있 없 겠 져 진 졌 질 인 일 써 쓰 쓴 라 자 며 든 였 았 었 십 시 습 입 까 보 봐 볼 별 씩 쯤 대 군 구 개 월 년 톤 번 짜 리 때 날 달 중 기 째 분 간 치 순 호 급 못 안 좀 더 와 왔 오 온 올 갔 갈 간 놔 둬 두 려 렴 렵 엔 에는 에서 으로 까지 부터 보다 마다 처럼 대로 이랑 하고 짜리 정도 밖에 입니까 습니까 습니다 합니까 됩니까 합니다 주세요 할까 될까 인가요 인가 인지 인데 예요 에요 이에요 는데 는지 나요 가요 건가 던데 거야 거지 거든 같은데 같아 이나 라도 라고 려고 려면 어야 아야 해야 해줘 해서 하면 하는 하기 하나 하니 하지 합 됩 갑 옵 봅 씨 님`.split(/\s+/));
// 낱말이 아는 글자로만 되어 보여도 뜻이 다른 것, 자료에 없는 것
const NOTHERE = /가로|세로|안전|수주|안내|전시|주간\s*회의|몇\s*(?:시|분|명|사람|층|대|판|박스|줄)(?!간|기|\s*(?:기준|자료))|시간당|작업\s*시간|몇\s*시간|호기|사출기|반품|도착|야간|말고|빼고|제외|아닌\s*(?:거|것|게|전조|카바|형명)|않은\s*(?:거|것|게|전조)|못\s*쓰|안\s*쓰는|덜\s*(?:만들|생산)|계획\s*(?:보다|대비)|대비\s*실적|얼마\s*받|누가(?!.*(?:만[들든]|제작))|생산\S*\s*완료|걸려|걸리|하면\s*알려|\d\s*(?:년|달|개월|주)\s*(?:뒤|후)|금형.*하루|하루.*금형/;
function strange(q, D) {
  let s = q; for (const m of D.molds || []) for (const x of [m.maker]) if (x && x.length > 1) s = s.split(x).join('금형'); for (const x of D.repairs || []) if (x.shop) s = s.split(x.shop).join(' ');
  s = s.replace(/몇\s*시(?=\s*(?:기준|자료))/g, '언제');
  const no = s.match(NOTHERE); if (no) return no[0].trim();
  for (const m of s.matchAll(/[가-힣]+/g)) { const x = m[0], n = x.length, num = /[\dA-Za-z)\/.]\s?$/.test(s.slice(0, m.index)) && !/\s$/.test(s.slice(0, m.index)) || (/\d\s$/.test(s.slice(0, m.index)));
    // 0 처음, 1 긴 낱말이나 숫자 뒤, 2 한 글자 낱말 뒤
    const ok = Array.from({ length: n + 1 }, () => [false, false, false]); ok[0][num ? 1 : 0] = true; let far = 0;
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) if (ok[i][k]) for (let j = i + 1; j <= Math.min(n, i + 6); j++) { const w = x.slice(i, j); let to = -1; if (j - i > 1 && KNOWN.has(w)) to = 1; else if (k && TAIL.has(w)) to = k; else if (j - i === 1 && k < 2 && ONE.has(w)) to = 2; if (to >= 0) { ok[j][to] = true; far = Math.max(far, j) } }
    if (!ok[n].some(Boolean)) return x; }
  return '';
}
// 답이 물은 것을 정말 말하고 있는지 본다. 형명, 카바, 날짜, 금형, 생산량을 물었는데 답에 없으면 못 믿는다
function missed(q, a, D, now) {
  const said = [a.text, a.body, a.note].filter(Boolean).join(' '), t = [a.text, a.body, a.note, a.src, ...(a.rows || []).flat()].filter(x => typeof x === 'string').join(' ').toUpperCase(), has = re => re.test(t);
  const y = now.getFullYear(), p = q.replace(/재작년/g, `${y - 2}년`).replace(/작년|지난\s*해|전년(?:도)?/g, `${y - 1}년`).replace(/올해|금년|올\s*한\s*해/g, `${y}년`).replace(/내년/g, `${y + 1}년`).replace(/(20\d\d)\s*년\s*도/g, '$1년'), w = when(canon(p), now), num1 = n => new RegExp(`(?<!\\d)0*${n}(?!\\d)`);
  let left0 = canon(p).toUpperCase(); if (w?.text) left0 = left0.replace(w.text.toUpperCase(), ' '); const w2 = when(left0, now); if (w2?.text) left0 = left0.replace(w2.text.toUpperCase(), ' ');
  const it = item(left0, D);
  const lone = it && it.text.filter(x => /\d/.test(x) && !/^M[CD]V/i.test(x)).map(x => (x.match(/\d+/g) || []).pop()).find(x => !t.includes(x)); if (lone) return lone;
  // 숫자와 영어 낱말도 답에 나와야 한다. 날짜에 든 것은 뺀다
  const flat = t.replace(/,/g, ''); for (const x of left0.replace(/M[CD]V\d+/g, ' ').replace(/,/g, '').match(/\d+/g) || []) if (+x && !num1(+x).test(flat)) return x;
  for (const x of left0.match(/[A-Z]{2,}/g) || []) if (!/^(VC[A-Z]*|M[CD]V|QR|PDF|CT|SHOT|CAVITY|VS|GIFU|MM|ZS|WD|PLUS)$/.test(x) && !t.includes(x)) return x;
  if (/들어[온왔]|입고/.test(q) && !/금형|수리|발주|어떻게/.test(q) && !/들어[온왔]|입고|들어오/.test(said)) return q.match(/들어[온왔]\S*|입고\S*/)[0];
  // 물은 조건이 답에 나오지 않으면 그 조건을 빼먹은 답이다
  for (const [ask, say] of [[/카바|커버/, /카바/], [/수출/, /수출/], [/내수/, /내수/], [/확정/, /확정|이미 지난|임시입니다/], [/임시/, /임시|이미 지난|모두 확정|계획대로/], [/폐기/, /폐기/], [/코드|품번/, /코드/], [/톤수?/, /톤/], [/높이/, /높이|전조/], [/수리/, /수리|타발/], [/준비/, /준비/], [/제일|가장|최고|최저|최대|최소/, /제일|가장|순서|많이|적게|먼저|마지막|수명|돌아|문제|버팁니다/], [/부족|모자라|모자란/, /부족|모자|이만큼|보다 적|떨어지|이하/], [/실적/, /생산/], [/바닥|떨어[져질진]/, /떨어|남은수량|부족|모자/]]) { const m = q.match(ask); if (m && !say.test(said + ' ' + (a.rows || []).flat().join(' '))) return m[0] }
  if (/(오래된|새로\s*(만든|온)|새\s*(전조|카바))/.test(q) && /재고|전조|카바|발주/.test(q) && !/금형/.test(q)) return q.match(/오래된|새로|새/)[0];
  if (/금형|몰드/.test(q) && !has(/금형|SHOT|타발|수리/)) return '금형';
  if (/생산량|생산\s*실적/.test(q) && !has(/생산|조립계획/)) return '생산량';
  if (w && !w.bad && !t.includes(w.text.trim().toUpperCase()) && !t.includes(w.label.toUpperCase()) && !has(/\d+월|\d{4}년|주\(|오늘|어제|재고는 자료에|모두 확정|이미 지난/)) return w.text.trim();
  if (/평균/.test(q) && !has(/평균/)) return '평균';
  if (/왜|이유/.test(q) && !/왜|이유|부족|모자|새로 불러|적혀 있지|나갈|수리/.test(said) && !(/부족|모자/.test(q) && /남은수량/.test(said))) return '왜';
  return '';
}
// ---------- 인사 주고받기 ----------
// 문장 전체가 인사일 때만 받는다. 일을 묻는 말이 섞이면 인사는 떼고 물은 것에 답한다
const CHAT = [
  ['hello', /^(안녕|안뇽|안냥|안녕하세[요용여]|안녕하십니까|하이|하이요|하이루|헬로|헬로우|hi|hello|ㅎㅇ|ㅎㅇㅎㅇ|방가|반가워요?|반갑습니다|반갑네요?|처음뵙겠습니다|좋은(아침|오후|저녁|하루)(이야|이에요|입니다|이네요?)?|굿모닝|굿애프터눈|출근했(어요?|습니다)|나?왔어요?)$/i],
  ['long', /^(오랜만|오랜만이(야|네|에요|네요|다)|오랜만입니다|잘(있었|지냈|지내|있|계셨)(어|어요|니|냐|나|나요|지|죠|습니까)?|어떻게지내(요|니|세요)?|별일없(지|어|죠|어요)?)$/],
  ['year', /^(새해복?많이받(아|아요|으세요|으십시오|자)|새해복(많이)?|새해인사|해피뉴이어|happynewyear|새해축하(해|해요|합니다)?|올해도잘부탁(해|해요|드려요|드립니다|합니다)?|내년에도잘부탁(해|해요|드려요|드립니다|합니다)?|한해동안(고생|수고)(했어|했어요|하셨습니다|많았어|많으셨습니다))$/i],
  ['xmas', /^(메리크리스마스|메리크리스마스요|크리스마스잘보내(요|세요)?)$/],
  ['holiday', /^((즐거운|행복한|풍성한)(명절|추석|한가위|설날?|연휴)(보내(요|세요)?|되세요)?|(명절|추석|설날?|연휴)잘보내(요|세요)?)$/],
  ['thanks', /^((정말|진짜|너무|아주|오)?(고마워|고마워요|고맙다|고맙네|고맙습니다|감사|감사해|감사해요|감사합니다|감사드립니다|땡큐|땡스|쌩유|thankyou|thanks|thx|ㄱㅅ|ㄳ|ㄱㅅㄱㅅ|도움(이|많이)?(됐어|됐어요|됐습니다|되네|되네요)))$/i],
  ['work', /^(오늘도?|모두|다들|정말)?(수고|고생)(해|해요|하세요|하십시오|했어|했어요|했다|했습니다|하셨어요|하셨습니다|하십니다|하시네요|많았어|많으셨어요|많으셨습니다|많네|가많아|가많다|가많네|가많으세요|가많으십니다)?$/],
  ['bye', /^(잘가|잘가요|안녕히(가세요|계세요|가십시오|계십시오)|바이|바이바이|빠이|빠이빠이|ㅂㅂ|ㅃㅃ|ㅃㅇ|bye|(나|저|이제|나이제|저이제)?(먼저)?퇴근(할게|할게요|한다|합니다|해|해요|해야지|하겠습니다|이다)|(내일|다음에|나중에|또|월요일에|다음주에)(또)?(봐|봐요|보자|만나|만나요|뵙겠습니다|뵐게요|올게|올게요)|(먼저)?(간다|갈게|갈게요|가볼게|가볼게요|들어갈게|들어가보겠습니다))$/i],
  ['night', /^(잘자|잘자요|굿나잇|굿나이트|안녕히주무세요|좋은밤(보내|보내요|보내세요|되세요)?|좋은꿈꿔요?)$/],
  ['rest', /^((즐거운|좋은|행복한)?(주말|휴일|하루)(잘|즐겁게|재밌게)?(보내|보내요|보내세요|쉬어|쉬세요|되세요)|(주말|휴일|푹|잘)(잘|푹)?(쉬어|쉬어요|쉬세요)|주말잘보냈(어|어요|니)|즐거운주말)$/],
  ['meal', /^(너는?|넌)?((밥|점심밥?|저녁밥?|아침밥?|간식|커피)(은|는|을|를)?(맛있게)?(먹었|드셨|마셨)(어|어요|니|냐|나요|습니까)|식사(는)?(했|하셨)(어|어요|습니까|나요)|밥먹자|(맛점|맛저)(해|해요|하세요)?|(점심|저녁|밥|식사)?맛있게(먹어|먹어요|드세요|드십시오|하세요))$/],
  ['mood', /^(너는?|넌)?(오늘)?(기분|컨디션)(은|이)?(어때|어때요|어떠세요|좋아|좋아요|괜찮아)$/],
  ['doing', /^(너는?|넌)?(지금)?(뭐해|뭐해요|뭐하니|뭐하냐|뭐하고있어|뭐하세요|뭐하는중이야)$/],
  ['tired', /^(아|오늘|나|나는|너무|진짜|오늘너무|오늘은)*(힘들어|힘들어요|힘들다|힘드네|힘드네요|피곤해|피곤해요|피곤하다|피곤하네|지친다|지쳤어|졸려|졸려요|졸리다|죽겠다|죽겠네|바빠|바쁘다|바쁘네|일하기싫다|일하기싫어|집에가고싶다|집에가고싶어|퇴근하고싶다|퇴근하고싶어|ㅠ+|ㅜ+)$/],
  ['hungry', /^(아|나|너무)*(배고파|배고파요|배고프다|배고프네)$/],
  ['cold', /^(오늘|너무|진짜|많이)*(춥다|추워|추워요|춥네|춥네요|덥다|더워|더워요|덥네|덥네요)$/],
  ['praise', /^(너는?|넌|챗봇|와|오|우와|정말|진짜|너무|아주|역시|꽤|제법)*(잘했어|잘했어요|잘한다|잘하네|잘하네요|잘하는데|똑똑하네|똑똑하네요|똑똑하다|똑똑해|똑똑해요|최고|최고야|최고다|최고네|최고예요|대단하다|대단하네|대단해|대단해요|훌륭해|훌륭하다|좋아|좋아요|좋네|좋네요|좋다|귀엽다|귀여워|귀엽네|멋지다|멋있다|멋져|착하네|착하다|기특하네|기특하다|굿|굳|ㅊㅋ|짱|짱이야|짱이다|신기하다|신기하네|편하다|편하네|사랑해|사랑해요|사랑한다)$/],
  ['scold', /^(너는?|넌|챗봇|야|이|정말|진짜|왜이렇게|왜이리)*(바보|바보야|바보네|바보냐|멍청이|멍청이야|멍청하네|멍청해|멍청하다|답답하네|답답하다|답답해|못하네|못한다|별로야|별로네|짜증나|짜증난다|실망이야|실망이다|똥멍청이)$/],
  ['sorry', /^(정말|진짜)?(미안|미안해|미안해요|미안하다|죄송|죄송해요|죄송합니다|쏘리|sorry|ㅈㅅ)$/i],
  ['cheer', /^(오늘도?|우리|모두|다들|내일도|올해도|새해에도)*(화이팅|파이팅|홧팅|힘내|힘내요|힘내자|힘내세요|열심히하자|열심히해|열심히일하자|열심히일합시다|잘부탁해|잘부탁해요|잘부탁드려요|잘부탁드립니다|잘부탁합니다)(하자|합시다|하세요|이야|입니다)?$/],
  ['robot', /^(너는?|넌|챗봇은?)?(진짜|정말|혹시)?(로봇|사람|기계|ai|에이아이|인공지능|gpt|챗지피티|클로드)(이야|야|이니|이냐|냐|인가요|이에요|예요|입니까|맞아)$/i],
  ['age', /^(너는?|넌|챗봇은?)?(몇살(이야|이니|이냐|이에요|이세요)?|나이가?(어떻게돼|어떻게되세요|몇이야|몇살이야)|언제(태어났어|태어났니))$/],
  ['maker', /^(너는?|넌|너를|널|챗봇은?|챗봇을)(누가)(만들었어|만들었어요|만들었니|만들었냐|만든거야|만든거예요|만들었나요)$/],
  ['company', /^(여기는?|이회사는?|(백산산업|우리회사|백산|회사)(은|는|이|가)?)?(뭐|무엇을?|뭘|어떤거|어떤걸)?(하는|만드는)(회사|곳|데)(야|이야|예요|이에요|인가요|입니까|인지|지|냐)?(알려줘)?$|^(백산산업|우리회사|백산)(은|는|이|가)?(뭐야|뭐예요|뭔가요|어떤회사야|어떤회사예요|무슨회사야|무슨회사예요|소개|소개해줘|소개해주세요|에대해알려줘|(뭐|뭘|무엇을)(만들어|만들어요|만드나요|만드니|해|해요|하나요|파는데|팔아))$/],
  ['ok', /^(응|응응|웅|엉|어|네|네네|넵|넹|예|옙|ㅇㅇ|ㅇㅋ|ㅇㅋㅇㅋ|오케이|오키|오케|ok|okay|그래|그래요|그렇구나|그렇군|그렇군요|알겠어|알겠어요|알겠습니다|알았어|알았어요|확인했습니다|아하|아그렇구나|괜찮아|괜찮아요|아니야괜찮아)$/i],
  ['laugh', /^(ㅋ+|ㅎ+|하하+|헤헤+|호호+|크크+|ㅋㅎ+|웃기네|웃기다|재밌다|재밌네|재미있네|재미있다|ㅎㅎㅋ+)$/],
];
const PEEL = /^(hello|thanks|work|sorry|ok|long|year)$/;
function chatKind(s) { const x = s.replace(/[\s.,!?~^*;:'"…♡♥☆★ー-]|\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/^(챗봇아|챗봇님|챗봇씨|로봇아|봇아|얘야|챗봇(?=안녕|하이|반가|고마|감사|수고|고생|미안|화이팅|잘))(?=.)/, ''); const y = x.length > 1 ? x.replace(/(?<=[가-힣a-z])[ㅋㅎㅠㅜ]+$/i, '') : x; return x && x.length <= 24 ? (CHAT.find(c => c[1].test(y)) || [''])[0] : '' }
function chat(q, now, ctx) {
  // "누가 만들었어"는 금형 얘기를 하던 중이면 금형 만든 곳을 묻는 말이다
  const k = chatKind(q) || (/^\s*누가\s*만들었(어|어요|니|냐|나요)[?\s]*$/.test(q) && !/금형|몰드/.test(ctx.last?.bare || '') ? 'maker' : ''); if (!k) return null;
  const h = now.getHours(), day = now.getDay(), md = (now.getMonth() + 1) * 100 + now.getDate(), off = day === 0 || day === 6, n = ctx.chat = (ctx.chat || 0) + 1, one = (...l) => l[(n - 1) % l.length];
  const time = h < 5 ? '늦은 시간까지 고생 많으십니다.' : h < 11 ? '좋은 아침입니다.' : h < 14 ? '점심은 맛있게 드셨나요?' : h < 18 ? '오늘 오후도 힘내세요.' : '오늘 하루도 고생 많으셨습니다.';
  const bye = md === 1231 ? '새해 복 많이 받으세요!' : day === 5 && h >= 12 ? '주말 잘 보내세요!' : off ? '남은 휴일도 잘 보내세요!' : '조심히 들어가시고, 내일 또 뵙겠습니다.';
  const T = {
    hello: () => one(`안녕하세요, 백산산업 챗봇입니다. ${time}`, '네, 안녕하세요! 백산산업 챗봇입니다. 무엇을 찾아 드릴까요?', '반갑습니다! 백산산업 챗봇입니다. 편하게 물어보세요.'),
    long: () => one('저는 잘 있었습니다. 다시 와 주셔서 반갑습니다!', '네, 저는 늘 여기 있습니다. 잘 지내셨나요?'),
    year: () => '새해 복 많이 받으세요! 새해에도 잘 부탁드립니다.',
    xmas: () => '메리 크리스마스! 따뜻한 하루 보내세요.', holiday: () => '즐거운 명절 보내세요! 오가는 길 조심하세요.',
    thanks: () => one('도움이 됐다니 다행입니다. 또 물어보세요!', '천만에요. 도움이 됐다니 다행입니다.', '도움이 됐다니 다행입니다. 저도 감사합니다!'),
    work: () => one('감사합니다. 오늘도 수고 많으십니다!', '저보다 더 고생 많으십니다. 힘내세요!'),
    bye: () => `수고하셨습니다. ${bye}`, night: () => '안녕히 주무세요. 푹 쉬세요!', rest: () => '감사합니다. 푹 쉬고 좋은 시간 보내세요!',
    meal: () => one('저는 로봇이라 밥 대신 전기를 먹습니다. 식사 맛있게 하세요!', '저는 배터리만 있으면 됩니다. 식사 잘 챙겨 드세요!'),
    mood: () => '저는 늘 충전 완료입니다! 오늘 기분은 어떠세요?', doing: () => '재고판과 발주서를 보면서 질문을 기다리고 있었습니다.',
    tired: () => one('고생 많으십니다. 잠깐 쉬면서 물 한 잔 드세요.', '오늘도 애쓰셨습니다. 안전이 먼저이니 쉬어 가며 하세요.'), hungry: () => '맛있는 것 드시고 힘내세요! 저는 전기면 충분합니다.',
    cold: () => '건강 잘 챙기면서 일하세요. 저는 날씨는 잘 모르지만 응원하겠습니다!',
    praise: () => one('감사합니다! 더 잘하겠습니다.', '칭찬을 들으니 충전이 됩니다. 감사합니다!'), scold: () => '죄송합니다. 더 배우겠습니다. 어떤 것이 궁금한지 다시 물어봐 주세요.',
    sorry: () => '괜찮습니다! 편하게 물어보세요.', cheer: () => one('네, 오늘도 화이팅입니다!', '잘 부탁드립니다. 함께 힘내요!'),
    robot: () => '저는 백산산업 인트라넷에 있는 로봇 챗봇입니다. 정해진 자료 안에서만 답합니다.', age: () => '저는 2026년에 태어난 새내기 챗봇입니다.', maker: () => '저를 만든 사람은 김세윤입니다.',
    company: () => '백산산업은 지게차 배터리의 케이스인 전조와 커버인 카바를 만드는 회사입니다.',
    ok: () => one('네, 더 궁금한 것이 있으면 물어보세요.', '네! 또 필요하면 불러 주세요.'), laugh: () => one('웃으시니 저도 좋습니다!', '즐거우시다니 다행입니다!'),
  };
  return { text: T[k](), ...(/hello|long|sorry|scold/.test(k) ? { help: true } : {}), ok: true };
}
// "고마워 그럼 480은"처럼 인사 뒤에 물은 것이 있으면 그것만 남긴다
function peel(q) { const w = q.trim().split(/\s+/); for (let i = Math.min(w.length - 1, 4); i > 0; i--) { const rest = w.slice(i).join(' '); if (PEEL.test(chatKind(w.slice(0, i).join(' '))) && !/^(개|가지|번|달|시|명)(?![가-힣]{2})/.test(rest)) return rest } return q }
// ---------- 정보 탭 쓰는 법 안내 ----------
// 정보 탭은 비밀번호로 잠겨 있다. 정보 탭을 물으면 먼저 비밀번호를 적게 하고, 맞아야 답한다(사용자 지시)
const INFO_AT = /정보\s*(?:탭|칸|화면|메뉴|창|페이지)|점검\s*표|지적\s*(?:사항|받|건수|당|된|내용|은|이|을|$)|개선\s*대책|(?<!재고\s*)실사(?!용)|연도별\s*(?:지적|칸|탭)|자료\s*(?:폴더|칸|탭)/;
const INFO_FILE = /(?:파일|자료|서류|문서|사진|엑셀(?!로)|피디에프|pdf|양식)\S*\s*(?:은|는|을|를)?\s*(?:어디\S*|어떻게|안|못|왜|다시|새로)?\s*(?:올리|올려|올릴|올라|업로드|내려\s*받|다운|받는|받아|받을|지우|지워|삭제)|업로드|올릴\s*수\s*있는\s*(?:파일|자료|사진)|파일\s*(?:크기|용량|종류)/i;
const INFO_MORE = /올리|올려|올릴|올라|업로드|내려\s*받|다운|받는|받아|받을|받지|지우|지워|삭제|미리\s*보기|비번|비밀번호|잠[겨금기겼긴]|막혔|용량|크기|몇\s*메가|부서|상태|있음|안\s*[돼되열]|안열|못\s*열|양식|개인\s*정보|월급/;
// ---------- 비밀번호를 넣은 뒤: 정보 탭의 목록을 보고 답한다 (사용자 지시) ----------
// 맞는 비밀번호를 넣었을 때만 __bot.open이 사본을 준다. 챗봇은 비밀번호와 열쇠를 갖고 있지 않고, 닫거나 10분이 지나면 사본도 지운다
const IST = ['있음', '일부만', '옛 사진만', '자료 없음'], BOXTIME = 6e5;
function shapeBox(r) {
  const ups = (r.ups || []).map(u => ({ k: u[4], name: u[1], date: String(u[3] || '').slice(0, 10), dept: u[5] || '' })), of = k => ups.filter(u => u.k === k).map(u => u.name);
  const old = new Set((r.conf?.years || []).flatMap(y => [...(y[2] || []), ...(y[3] || [])])); // 정보 탭처럼 연도별 칸에 있는 파일은 자료 폴더에서 뺀다
  return { t: Date.now(), ups: ups.sort((a, b) => a.date < b.date ? 1 : -1),
    rows: (r.conf?.rows || []).flatMap(([g, l]) => l.map(x => ({ g, n: x.n, t: x.t || '', c: x.c || '', d: x.d || '', s: IST[r.marks?.[x.n] ?? x.s] || '', away: !!x.x, files: [...of(x.n), ...(x.f || []).map(f => f[1])] }))),
    years: (r.conf?.years || []).map(y => ({ y: String(y[0]), n: String(y[1] ?? ''), a: [...of(`y${y[0]}a`), ...(y[2] || [])], b: [...of(`y${y[0]}b`), ...(y[3] || [])], m: y[4] || '' })),
    files: (r.files || []).filter(f => f[5] || !old.has(f[1])).map(f => ({ name: f[1], date: String(f[4] || '').slice(0, 10) })) };
}
const INFO_HOW = /어떻게(?!\s*(?:됐|되|돼))|방법|(?:하|보|올리|받|지우|바꾸|쓰)는\s*법|안\s*(?:올라|돼|되(?!는)|올려)(?![ㄱ-힣]*\s*거)|올라가지|못\s*올|메가|한\s*번에|막혔|막혀|올려\s*도|올릴\s*수|지우|지워|삭제|비번|비밀번호|잠[겨금기겼긴]|크기|용량|종류|바꾸|바꿔|미리\s*보기|내려\s*받|다운/;
const INFO_SKIP = /(?:보여|알려|말해|가르쳐|찾아|확인\s*해|설명\s*해|정리\s*해|요약\s*해)\s*(?:주|줘|줄|봐|볼|드)\S*|볼\s*수\s*있\S*|보자|부탁\S*|뭔(?:가요?|지|데)|뭐지|뭘|무엇인\S*|보여\s*주(?:세요|실래요|라)|보여\s*줘|알려\s*주(?:세요|라)|알려\s*줘|말해\s*줘|찾아\s*줘|확인\s*해\s*(?:줘|주세요)|설명\s*해?\s*(?:줘|주세요)?|정리\s*해?\s*(?:줘|주세요)?|요약\s*해?\s*(?:줘|주세요)?|보고\s*싶\S*|볼래요?|볼까요?|궁금\S*|어떻게\s*(?:됐|되|돼)\S*|얼마나\s*(?:됐|되)\S*|됐\S*|준비\s*(?:안\s*)?(?:됐|된|해야)\S*|(?:뭐가?|안에)?\s*들어\s*있\S*|비어\s*있\S*|(?:누가\s*|언제\s*)?올렸\S*|챙[겨길]\S*|(?<![가-힣])전에|쪽|부분|중에|남았\S*|남아\S*|지금|자세히|올라온|올린|필요\S*|해야\S*|일부만?|옛날?\s*사진[만인]?|자료\s*없음|있음|있었\S*|미완료|미비한?|안\s*(?:끝난|올린)|못\s*(?:챙긴|끝낸|올린)|빠뜨린|모자란|더\s*준비할|준비할|준비된|더(?=\s)|얼마나(?=\s*남)|끝낸|끝났\S*|완료한|올린|예전\s*사진[만인]?|오래된|(?<![가-힣])것(?:이|은)?|게(?=\s)|중에서?|완성도|진행률|항목|제일(?=\s*(?:최근|오래|새))|최신|올린\s*사람|누구\S*|확인할|확인\s*해야\S*|몇\s*(?:프로|퍼센트|%)\S*|\d+\s*번(?![가-힣])|있어요?|있나요?|있니|있는|있지|없음|없어요?|없는|없나|안\s*[된한]|못\s*한|덜\s*된|다\s*된|끝난|완료된?|빠진|부족한?|남은|아직|뭐예요|뭐야|뭐뭐|뭐가|뭐|무엇이?|무슨|어디야|어디에서?|어디서|어디|어떤|어때요?|몇\s*(?:건|개|가지)\S*|전부|모두|전체|내용|목록|현황|상황|관련|관한|대해서?|그동안|혹시|챗봇아?|저기|좀|그거|그럼|우리|최근에?|마지막에?|새로|때(?=\s|$)|안에|봐|거(?=[가은는\s?]|$)|것|정보|탭|칸|화면|메뉴|점검표|실사(?!표)|준비|서류|자료|파일|폴더|상태|연도별|지적사항|지적|개선\s*대책|사진|양식/g;
const squash = s => s.replace(/[\s.,?!~()[\]·_\-/]/g, '').toLowerCase();
function inside(q, box, now, on) {
  if (INFO_HOW.test(q) || /사용\s*법|인쇄|출력|받을래|받고\s*싶/.test(q)) return null;
  const src = '정보 탭', nm = s => s.replace(/\.[^.]+$/, ''), md = d => d ? `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일` : '', none = text => ({ text, src }), Y = now.getFullYear();
  const yr = q.match(/((?:19|20)\d\d)|(?<!\d)(\d\d)\s*년/), y = /재작년/.test(q) ? Y - 2 : /작년|지난\s*해/.test(q) ? Y - 1 : /올해|금년/.test(q) ? Y : yr ? +(yr[1] || '20' + yr[2]) : on?.y && q.length < 9 && /^(그럼\s*)?(개선\s*대책|지적\s*(?:사항|건수))/.test(q.trim()) ? on.y : 0;
  const bare = w => w.length > 2 ? w.replace(/(?:으로|에서|에는|은|는|이|가|을|를|의|도|만|요)$/, '') : w, words = q.replace(INFO_SKIP, ' ').replace(/[?!.,~"']/g, ' ').split(/\s+/).filter(w => w.length > 1 && !/^(?:에서|에는|으로|이랑|하고|인데|에요|이야|은요|는요)$/.test(w));
  const fits = s => words.every(w => squash(s).includes(squash(w)) || squash(s).includes(squash(bare(w)))), whole = box.rows.filter(r => squash(r.t).length > 2 && squash(q).includes(squash(r.t)));
  const hit = whole.length ? whole : words.length ? box.rows.filter(r => fits(r.g + r.t + r.c + r.d + r.files.join(''))) : [], files = words.length ? box.files.filter(f => fits(f.name)) : [];
  if (!hit.length && !whole.length && words.length === 2 && /(?:하고|이?랑|와|과)(?=\s)/.test(q)) { const two = words.map(w => w.replace(/(?:하고|이랑|랑|와|과)$/, '')), f = w => box.rows.filter(r => squash(r.t + r.d).includes(squash(w))); if (two.every(w => f(w).length)) hit.push(...new Set(two.flatMap(f))) }
  const aboutYear = /지적|개선\s*대책|연도별/.test(q) || (on?.at === '연도별 지적사항' && y);
  const dep = q.match(/대표|관리부|생산부|품질부/), mon = /이번\s*달/.test(q) ? now.getMonth() + 1 : /지난\s*달/.test(q) ? now.getMonth() || 12 : +(q.match(/(\d{1,2})\s*월/)?.[1] || 0), my = mon > now.getMonth() + 1 ? Y - 1 : Y;
  const dd = /오늘|금일/.test(q) ? iso(now) : /어제/.test(q) ? iso(plus(now, -1)) : /이번\s*주/.test(q) ? 'w' : ''; if (dd && /올[리린려라렸]/.test(q)) { const a = plus(now, -((now.getDay() + 6) % 7)), l = box.ups.filter(u => dd === 'w' ? u.date >= iso(a) : u.date === dd); return l.length ? { text: `${q.match(/오늘|금일|어제|이번\s*주/)[0]} 올린 것은 ${l.length}개입니다.`, ...cut(l.map(u => [nm(u.name), `${md(u.date)}${u.dept ? ' ' + u.dept : ''}`])), src } : none(`${q.match(/오늘|금일|어제|이번\s*주/)[0]} 점검표와 연도별 칸에 올린 파일이 없습니다.`) }
  if (/올[리린려라렸]/.test(q) && (dep || mon || /누가|누구|최근|마지막|새로|언제/.test(q))) {
    const ks = new Set(hit.map(r => r.n)), one = hit.length && hit.length < box.rows.length && !dep, l = box.ups.filter(u => (!dep || u.dept === dep[0]) && (!mon || u.date.startsWith(`${my}-${String(mon).padStart(2, '0')}`)) && (!one || ks.has(u.k)));
    const rest = words.filter(w => !/대표|관리부|생산부|품질부|달|월|^이번|^지난|누가|누구|언제/.test(w)); if (rest.length && !one) return { text: '그 질문은 아직 모르겠습니다.', body: `정보 탭에서 "${rest.join(' ')}"에 맞는 것을 찾지 못했습니다.`, src };
    return l.length ? { text: `${dep ? dep[0] + '에서 ' : ''}${mon ? mon + '월에 ' : !dep ? '최근에 ' : ''}올린 순서입니다.`, ...cut(l.map(u => [nm(u.name), `${md(u.date)}${u.dept ? ' ' + u.dept : ''}`])), src } : none('점검표와 연도별 칸에 그렇게 올린 파일이 없습니다.');
  }
  if (aboutYear) {
    const num = r => +(r.n.match(/(\d+)\s*건/) || r.n.match(/^\s*(\d+)\s*$/) || [])[1], cnt = box.years.filter(r => num(r) >= 0), ys = [...new Set([...(/재작년/.test(q) ? [Y - 2] : []), ...(/(?<!재)작년|지난\s*해/.test(q) ? [Y - 1] : []), ...(/올해|금년/.test(q) ? [Y] : []), ...[...q.matchAll(/(?<!\d)(20)?(\d\d)(?=\s*년|이?랑|하고|과|와|\s|$)/g)].map(m => +('20' + m[2]))])].filter(x => x > 1999).sort();
    const from = q.match(/((?:20)?\d\d)\s*년\s*(?:부터|이후)/), to = q.match(/((?:20)?\d\d)\s*년\s*(?:까지|이전)/), late = q.match(/최근\s*(\d+|한|두|세|네|다섯)\s*(?:년|해|개년)/), full = s => s.length === 2 ? +('20' + s) : +s;
    const cond = q.match(/(\d+)\s*건\s*(?:을|이|보다)?\s*(넘|이상|초과|많|이하|미만|적|안\s*되)/);
    if (from || to || late || cond || (/없(?:는|었던)\s*(?:해|연도|년도)/.test(q) && !/개선/.test(q))) {
      const k = late && (+late[1] || { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 }[late[1]]), z = cond && { 넘: v => v > +cond[1], 초과: v => v > +cond[1], 많: v => v > +cond[1], 이상: v => v >= +cond[1], 이하: v => v <= +cond[1] }[cond[2]], ok = cond ? z || (v => v < +cond[1]) : from || to || late ? null : v => v === 0;
      const l = box.years.filter(r => (!from || +r.y >= full(from[1])) && (!to || +r.y <= full(to[1])) && (!late || +r.y > Y - k) && (!ok || ok(num(r)))); return l.length ? { text: `지적사항입니다. ${l.length}개 연도${l.every(r => num(r) >= 0) ? `, 모두 ${l.reduce((a, r) => a + num(r), 0)}건` : ''}입니다.`, ...cut(l.map(r => [`${r.y}년`, `${r.n || '건수 없음'}${r.b.length ? '' : ', 개선대책 ' + (r.m || '없음')}`])), src } : none('그런 해가 없습니다.') }
    if (/개선\s*대책\S*\s*(?:모두|전부|총)?\s*몇\s*개/.test(q) && !y) return { text: `개선대책 파일이 있는 해는 ${box.years.length}개 가운데 ${box.years.filter(r => r.b.length).length}개입니다.`, ...cut(box.years.map(r => [`${r.y}년`, r.b.length ? `파일 ${r.b.length}개` : r.m || '없음'])), src };
    if (/제일|가장|최고|최다|최소|순위|많은\s*순|적은\s*순/.test(q) && !/개선/.test(q)) { if (!cnt.length) return none('지적 건수가 적힌 해가 없습니다.'); const few = /적은|적었|적게|최소/.test(q), l = [...cnt].sort((a, b) => few ? num(a) - num(b) : num(b) - num(a)), top = l.filter(r => num(r) === num(l[0])); return { text: `지적사항이 제일 ${few ? '적은' : '많은'} 해는 ${top.map(r => r.y + '년').join(', ')}이고, ${num(l[0])}건입니다.`, ...cut(l.map(r => [`${r.y}년`, `${num(r)}건`])), src } }
    if (/총|합계|합쳐|합치|합한|합하|모두\s*몇|전부\s*몇|다\s*합|평균/.test(q) && !y && cnt.length) { const s = cnt.reduce((a, r) => a + num(r), 0); return { text: /평균/.test(q) ? `지적사항은 한 해 평균 ${Math.round(s / cnt.length * 10) / 10}건입니다.` : `지적사항은 ${cnt.length}개 연도를 더해 모두 ${s}건입니다.`, ...cut(cnt.map(r => [`${r.y}년`, `${num(r)}건`])), src } }
    if (ys.length > 1 || /비교|차이|보다|늘었|줄었|늘어|줄어|추이/.test(q)) { if (/보다/.test(q) && ys.length === 1) ys.push(ys[0] === Y ? Y - 1 : Y); const l = ys.length > 1 ? box.years.filter(r => ys.includes(+r.y)) : box.years, a = l.filter(r => num(r) >= 0).sort((a, b) => a.y - b.y), lo = ys.filter(v => !box.years.some(r => +r.y === v)); if (lo.length) return none(`${lo.join('년, ')}년 지적사항은 정보 탭에 없습니다.`); if (a.length > 1) { const p = a[a.length - 2], z = a[a.length - 1], d = num(z) - num(p); return { text: `지적 건수는 ${p.y}년 ${num(p)}건, ${z.y}년 ${num(z)}건으로 ${d ? `${Math.abs(d)}건 ${d > 0 ? '늘었습니다' : '줄었습니다'}` : '같습니다'}.`, ...cut(a.map(r => [`${r.y}년`, `${num(r)}건`])), src } } }
    if (/(?:개선\s*대책)\S*\s*(?:낸|있는|올린)/.test(q) && !/안\s*(?:낸|올린)/.test(q) && !y) { const l = box.years.filter(r => r.b.length); return l.length ? { text: `개선대책 파일이 있는 해는 ${l.length}개입니다.`, ...cut(l.map(r => [`${r.y}년`, `파일 ${r.b.length}개`])), src } : none('개선대책 파일이 있는 해가 없습니다.') }
    const has = (l, m) => l.length ? `파일 ${l.length}개` : m || '없음';
    if (y) { const r = box.years.find(r => r.y === String(y)); return r ? { text: `${y}년 지적사항입니다.`, rows: [['지적 건수', r.n || '적혀 있지 않음'], ['지적사항', has(r.a, '')], ['개선대책', has(r.b, r.m), !r.b.length]], note: '자세한 내용은 파일 안에 있습니다. 정보 탭의 "연도별 지적사항" 칸에서 "미리 보기"를 누르세요.', src } : none(`${y}년 지적사항은 정보 탭에 없습니다.`) }
    const l = /없|안\s*(?:낸|올린|쓴|만든)|빠진/.test(q) ? box.years.filter(r => !(/개선/.test(q) ? r.b : /지적사항/.test(q) ? r.a : [...r.a, ...r.b]).length) : box.years;
    return l.length ? { text: l === box.years ? '연도별 지적사항입니다.' : `${/개선/.test(q) ? '개선대책' : '지적사항'} 파일이 없는 해는 ${l.length}개입니다.`, ...cut(l.map(r => [`${r.y}년`, `${r.n || '건수 없음'}${r.b.length ? '' : ', 개선대책 ' + (r.m || '없음')}`])), src } : none('파일이 없는 해가 없습니다.');
  }
  const mine = box.rows.filter(r => r.s), line = r => [`${r.n}. ${r.t}`, r.away ? '회사에 따로 보관' : r.s || (r.files.length ? `파일 ${r.files.length}개` : '파일 없음'), r.s === IST[3]];
  const nos = [...q.matchAll(/(?<!\d)(\d{1,2})\s*번(?!째)/g)].map(m => +m[1]);
  if (nos.length > 1) { const range = /부터|~|에서\s*\d/.test(q), l = box.rows.filter(r => range ? +r.n >= Math.min(...nos) && +r.n <= Math.max(...nos) : nos.includes(+r.n)); return l.length ? { text: `점검표 ${nos.join(range ? '번부터 ' : '번, ')}번${range ? '까지' : ''}입니다.`, ...cut(l.map(line)), src } : none('점검표에 그 번호가 없습니다.') }
  if (/묶음|분야|분류|종류별|항목별/.test(q)) { const g = [...new Set(box.rows.map(r => r.g))].map(g => { const l = mine.filter(r => r.g === g); return [g, l.length, l.filter(r => r.s === IST[3]).length] }); if (/부족|없는|빠진|제일|가장/.test(q)) g.sort((a, b) => b[2] - a[2]); return { text: `점검표는 ${g.length}개 묶음입니다.`, ...cut(g.map(x => [x[0], `${x[1]}가지${x[2] ? `, 자료 없음 ${x[2]}` : ''}`])), src } }
  const no = q.match(/(?<!\d)(\d{1,2})\s*번(?!째)/), nth = no && box.rows.find(r => r.n === no[1]); if (no && !nth) return none(`점검표에 ${no[1]}번은 없습니다.`);
  if (nth) hit.splice(0, hit.length, nth);
  const KIND = [[/엑셀/, /\.(xls[xm]?|csv|ods)$/i, '엑셀'], [/피피티|ppt|파워포인트/i, /\.(pptx?|odp)$/i, '파워포인트'], [/pdf|피디에프/i, /\.pdf$/i, 'PDF'], [/한글|hwp/i, /\.hwpx?$/i, '한글'], [/워드/, /\.(docx?|odt)$/i, '워드'], [/사진|그림/, /\.(jpe?g|png|gif|webp|heic)$/i, '사진']].find(k => k[0].test(q));
  const folder = /자료\s*(?:폴더|칸|탭)/.test(q), plain = KIND && !words.some(w => !KIND[0].test(w));
  if (folder && !plain) hit.length = 0;
  if (KIND && plain && !/옛|예전|오래된/.test(q)) { const chk = !folder && /점검\s*표|실사|서류/.test(q), l = chk ? box.rows.filter(r => r.files.some(f => KIND[1].test(f))) : box.files.filter(f => KIND[1].test(f.name)); return l.length ? { text: `${chk ? '점검표' : '자료 폴더'}에서 ${KIND[2]} 파일이 있는 것은 ${l.length}${chk ? '가지' : '개'}입니다.`, ...cut(chk ? l.map(line) : l.map(f => [nm(f.name), md(f.date)])), src } : none(`${chk ? '점검표' : '자료 폴더'}에 ${KIND[2]} 파일이 없습니다.`) }
  if (/파일\S*\s*(?:있는|없는)/.test(q) && /점검\s*표|실사/.test(q) && !hit.length) { const no = /없는/.test(q), l = box.rows.filter(r => !r.away && !r.files.length === no); return { text: `점검표에서 파일이 ${no ? '없는' : '있는'} 것은 ${l.length}가지입니다.`, ...cut(l.map(line)), src } }
  if (/따로\s*보관/.test(q)) { const l = box.rows.filter(r => r.away); return l.length ? { text: `회사에 따로 보관하는 것은 ${l.length}가지입니다.`, ...cut(l.map(r => [`${r.n}. ${r.t}`, '회사에 따로 보관'])), src } : none('회사에 따로 보관하는 것이 없습니다.') }
  if (/퍼센트|프로(?!그)|%|진행률|완성도|얼마나(?!\s*남)/.test(q) && !hit.length && mine.length) { const k = mine.filter(r => r.s === IST[0]).length; return { text: `점검표 ${mine.length}가지 가운데 ${k}가지가 "있음"입니다 (${Math.round(k / mine.length * 100)}%).`, rows: IST.map(s => [s, `${mine.filter(r => r.s === s).length}가지`]), src } }
  if (hit.length === 1) { const r = hit[0]; return { text: `${r.n}. ${r.t}`, rows: [...(r.s ? [['상태', r.s, r.s === IST[3]]] : []), ...(r.c ? [['확인할 것', r.c]] : []), ...(r.d ? [['준비할 서류', r.d]] : []), [r.away ? '보관' : '파일', r.away ? '회사에 따로 보관' : r.files.length ? r.files.map(nm).join(', ') : '없음']], src } }
  const st = folder ? '' : /자료\s*없|서류\s*없|없는|비어|미완료|미비|안\s*(?:[된한]|끝난|올린)|못\s*(?:챙긴|끝낸|올린)|빠뜨린|모자란|준비할|준비\s*해야|더\s*필요|덜\s*된|빠진|부족|모자|남은|남았|못\s*한/.test(q) ? IST[3] : /일부/.test(q) ? IST[1] : /옛|예전|오래된/.test(q) ? IST[2] : /파일\s*있는/.test(q) ? '' : /있는|있음|다\s*된|끝난|끝낸|완료|준비된/.test(q) ? IST[0] : '', pool = hit.length ? hit : mine;
  if (st && (hit.length || !words.length)) { const l = pool.filter(r => r.s === st); return l.length ? { text: `점검표에서 "${st}"인 것은 ${l.length}가지입니다.`, ...cut(l.map(r => [`${r.n}. ${r.t}`, r.d || st])), src } : none(`점검표에서 "${st}"인 것은 없습니다.`) }
  if (hit.length) return { text: `점검표에서 ${hit.length}가지를 찾았습니다.`, ...cut(hit.map(line)), src };
  if (files.length) return { text: `자료 폴더에서 파일 ${files.length}개를 찾았습니다.`, ...cut(files.map(f => [nm(f.name), md(f.date)])), src };
  if (words.length && !nth) return on || INFO_AT.test(q) ? { text: '그 질문은 아직 모르겠습니다.', body: `정보 탭에서 "${words.join(' ')}"에 맞는 것을 찾지 못했습니다.`, src } : null;
  if (/자료\s*(?:폴더|칸|탭)|파일/.test(q)) return box.files.length ? /최근|새로|최신|오래된/.test(q) ? { text: `자료 폴더에서 ${/오래된/.test(q) ? '오래된' : '최근'} 순서입니다.`, ...cut([...box.files].sort((a, b) => (a.date < b.date ? 1 : -1) * (/오래된/.test(q) ? -1 : 1)).map(f => [nm(f.name), md(f.date)]), '개'), src } : { text: `자료 폴더에 파일이 ${box.files.length}개 있습니다.`, ...cut(box.files.map(f => [nm(f.name), md(f.date)]), '개'), src } : none('자료 폴더가 비어 있습니다.');
  if (/점검\s*표|실사/.test(q)) { const l = mine.filter(r => r.s === IST[3]); return { text: `실사 준비 점검표는 모두 ${mine.length}가지입니다.`, rows: IST.map(s => [s, `${mine.filter(r => r.s === s).length}가지`, s === IST[3] && l.length > 0]), asks: l.length ? [['자료 없는 것 보기', '점검표 자료 없는 거']] : [], src } }
  if (/정보\s*(?:탭|칸|화면|메뉴|창|페이지)/.test(q)) return { text: '정보 탭에 있는 것입니다.', rows: [['실사 준비 점검표', `${mine.length}가지`], ['자료 폴더', `파일 ${box.files.length}개`], ['연도별 지적사항', `${box.years.length}개 연도`]], src };
  return null;
}
function info(q, now, ctx) {
  const on = ctx.info; ctx.info = false; if (ctx.box && Date.now() - ctx.box.t > BOXTIME) ctx.box = null;
  const busy = /금형|몰드|재고|발주|조립\s*계획|생산(?!부)|전조|카바|나가|나갔|형명|부족|\d{3}/.test(q), bits = ctx.box ? q.replace(INFO_SKIP, ' ').replace(/[?!.,~"']/g, ' ').split(/\s+/).filter(w => w.length > 1).map(w => w.length > 2 ? w.replace(/(?:에서|은|는|이|가|을|를|의)$/, '') : w) : [];
  const named = ctx.box && (ctx.box.rows.some(r => squash(r.t).length > 2 && squash(q).includes(squash(r.t))) || (!busy && bits.length > 0 && [...ctx.box.rows.map(r => r.g + r.t + r.d + r.files.join('')), ...ctx.box.files.map(f => f.name)].some(s => bits.every(w => squash(s).includes(squash(w))))) || (/따로\s*보관/.test(q)) || (/대표|관리부|생산부|품질부/.test(q) && /올[리린려라렸]/.test(q)) || (on && /^\s*\d{1,2}\s*번/.test(q)) || (!busy && /지적/.test(q)));
  const work = /금형|몰드|재고|발주|조립\s*계획|생산|전조|카바/.test(q.replace(/재고\s*말고/g, '')), at = INFO_AT.test(q) && !/금형\s*정보/.test(q);
  const more = on && ctx.box && !work && (/자료\s*없|없는|일부|옛\s*사진|있는\s*거|서류|파일|몇\s*건|(?:20)?\d\d\s*년|작년|재작년|올해/.test(q));
  if (!named && !more && !at && (work || !(INFO_FILE.test(q) || (on && INFO_MORE.test(q))))) return null;
  if (!named && at && work && !/정보\s*탭|점검\s*표|지적|개선\s*대책|실사/.test(q)) return null;
  const where = /지적|개선\s*대책|연도별|\d{2,4}\s*년|작년|재작년|올해/.test(q) ? '연도별 지적사항' : /점검\s*표|실사|상태|양식/.test(q) ? '실사 준비 점검표' : /자료\s*(?:폴더|칸|탭)/.test(q) ? '자료 폴더' : !at && on?.at || '', go = `정보 탭을 열고 비밀번호를 넣은 뒤 ${where ? `"${where}" 칸을` : '보고 싶은 칸을'} 누르세요.`;
  const y1 = q.match(/20\d\d/) || [], Y1 = now.getFullYear(); ctx.info = { at: where, y: /재작년/.test(q) ? Y1 - 2 : /작년|지난\s*해/.test(q) ? Y1 - 1 : /올해/.test(q) ? Y1 : +y1[0] || (on?.at === where && on?.y) || 0 }; ctx.last = null;
  if (!ctx.box) return { text: '정보 탭 비밀번호를 적어 주세요.', body: '맞으면 정보 탭에 대해 답해 드립니다. 적은 비밀번호는 화면에 보이지 않고 기록에도 남지 않습니다.', pw: true, ok: true };
  const found = inside(q, ctx.box, now, on); if (found) return { ...found, secret: true, ok: !/모르겠습니다/.test(found.text) };
  const out = (text, body, rows) => ({ text, body, rows, src: '정보 탭 사용법', ok: true });
  if (/비번|비밀번호|암호|잠[겨금기겼긴]|막혔|틀렸|틀려/.test(q)) return /뭐|무엇|알려|몰라|모르|까먹|잊/.test(q) && !/왜|막혔|틀렸|틀려|다시/.test(q) ? out('정보 탭 비밀번호는 챗봇이 알려 드릴 수 없습니다.', '인트라넷 비밀번호와 다릅니다. 정보 탭을 맡은 분께 물어봐 주세요.')
    : out('정보 탭은 따로 정한 비밀번호를 넣어야 열립니다.', '다른 탭에 갔다 오거나 시간이 지나면 다시 잠깁니다. 여러 번 틀리면 잠시 막히니 10분 뒤에 다시 해 주세요.');
  if (/지우|지워|삭제/.test(q)) return out('자료 폴더에 올린 파일은 "지우기"를 두 번 누르면 지워집니다.', '모든 사람의 화면에서 사라지니 파일 이름을 먼저 확인하세요. 챗봇은 지우지 못합니다.');
  if (/개인\s*정보|월급|급여|세금|주민|이력서|매출|통장/.test(q)) return out('월급, 개인정보, 세금, 매출 서류는 정보 탭에 올릴 수 없습니다.', '파일 이름과 파일 속 글자를 보고 막습니다.');
  if (/(?:안|못)\s*(?:올라|올려|올리|돼|되|됨)|안올라|안돼|안되|실패|왜\s*.*(?:올|안)|용량|크기|메가|종류|몇\s*개|한\s*번에|올라가지/.test(q) && (/올리|올려|올라|업로드|파일|사진|서류|용량|크기|메가|종류/.test(q) || on)) return out('파일이 안 올라가면 이것을 확인하세요.', '', [['크기', '한 개에 15MB까지'], ['개수', '한 번에 10~20개씩'], ['종류', '엑셀, PDF, 사진, 한글, 워드, 파워포인트, 압축파일'], ['못 올리는 것', '월급, 개인정보, 세금, 매출 서류'], ['올리는 동안', '다른 화면으로 나가지 않기']]);
  if (/올리|올려|올릴|올라|업로드|추가|등록|넣/.test(q)) return where && where !== '자료 폴더' ? out(`${where}에 올리는 방법입니다.`, `정보 탭을 열고 비밀번호를 넣은 뒤 "${where}" 칸을 누르세요. ${where[0] === '연' ? '연도를 확인하고 그 줄의 "올리기"를' : '순번과 이름을 확인하고 그 줄의 "올리기"나 "업데이트"를'} 누르고, 부서와 파일을 고르세요. 개인정보 서류가 아니라는 칸에 체크한 뒤 맨 아래 "올리기"를 누르면 됩니다.`)
    : out('정보 탭의 "자료 폴더" 칸에서 "파일 올리기"를 누르세요.', '실사 서류는 "실사 준비 점검표", 지적사항과 개선대책은 "연도별 지적사항" 칸의 맞는 줄에 올려 주세요. 파일 한 개는 15MB까지입니다.');
  if (/상태|있음|바꾸|바꿔/.test(q)) return out('점검표 상태는 그 줄에 서류를 올린 뒤에 "있음으로 바꾸기"를 누르면 바뀝니다.', '실제로 서류가 있을 때만 바꿔 주세요. 챗봇은 바꾸지 못합니다.');
  if (/내려\s*받|다운|받는|받아|받을|받지|미리\s*보기|크게|인쇄|출력|양식/.test(q) && !/지적\s*받/.test(q)) return out('정보 탭에서 화면으로 보거나 내려받을 수 있습니다.', `${go} "미리 보기"나 "보기"는 화면에서 보는 것이고, "내려받기"나 "받기"는 파일을 받는 것입니다.`);
  if (/부서/.test(q)) return out('올릴 때 대표, 관리부, 생산부, 품질부 가운데 하나를 고릅니다.', '점검표와 연도별 칸에서 올릴 때만 고릅니다.');
  if (where) return out(`${where}은 정보 탭에 있습니다.`.replace(/(점검표|폴더)은/, '$1는'), `${go} ${where[0] === '연' ? '연도마다 지적 건수, 지적사항, 개선대책이 나옵니다.' : where[0] === '실' ? '확인할 것, 준비할 서류, 상태가 나오고, "자료 없음"을 누르면 없는 것만 모아 봅니다.' : '실사 자료와 회사 문서가 있습니다.'}`);
  return out('정보 탭에는 세 칸이 있습니다. 비밀번호를 넣어야 열립니다.', '보고 싶은 것을 물어보세요.', [['실사 준비 점검표', '준비할 서류와 상태'], ['자료 폴더', '실사 자료와 회사 문서'], ['연도별 지적사항', '지적사항과 개선대책']]);
}
function reply(q, D, now, ctx) {
  const hi = chat(q, now, ctx); if (hi) return hi;
  if (/^\s*누가\s*만들었(어|어요|니|냐|나요)[?\s]*$/.test(q)) q = `${ctx.last?.item || ''} 금형 만든 곳`;
  const rest = peel(q); if (rest !== q) { const b = chat(rest, now, ctx); if (b) return b; q = rest }
  const tip = info(q, now, ctx); if (tip) return tip;
  const a = read(q, D, now, ctx); if ((a.help && !/같이 적어/.test(a.text)) || a.ok || /모르겠습니다|자료에 없습니다|챗봇에 없습니다|없는 날짜/.test(a.text) || /챗봇은 보여 주기만/.test(a.text)) return a;
  const s = tidy(q), odd = strange(s, D), gap = odd ? '' : missed(s, a, D, now); if (!odd && (!gap || /궁금하세요|볼까요|못했습니다|맞는 금형이 없습니다|자료가 없습니다|같이 적어/.test(a.text) || (/없습니다|않습니다/.test(a.text) && !a.rows?.length) || /사용법/.test(a.src || ''))) return a;
  ctx.last = null; const x = odd || gap; return { text: '그 질문은 아직 모르겠습니다.', body: odd ? `"${x}"${/[가-힣]$/.test(x) && (x.charCodeAt(x.length - 1) - 0xac00) % 28 ? '이라는' : '라는'} 말을 알아듣지 못했습니다. 틀린 답을 드리지 않으려고 답하지 않았습니다.` : `"${x}"에 맞는 답을 찾지 못했습니다. 틀린 답을 드리지 않으려고 답하지 않았습니다.`, help: true };
}

const BOT = '<svg viewBox="0 0 96 100" aria-hidden="true"><path d="M48 20V11" stroke="#0F2F54" stroke-width="5"/><circle cx="48" cy="9" r="7" fill="#FFD54A" stroke="#0F2F54" stroke-width="3"/><rect x="3" y="40" width="12" height="24" rx="5" fill="#6E9CCB" stroke="#0F2F54" stroke-width="3"/><rect x="81" y="40" width="12" height="24" rx="5" fill="#6E9CCB" stroke="#0F2F54" stroke-width="3"/><rect x="11" y="20" width="74" height="62" rx="18" fill="#fff" stroke="#0F2F54" stroke-width="4"/><rect x="20" y="32" width="56" height="37" rx="12" fill="#0F2F54"/><g class="eye" fill="#8FD0FF"><circle cx="37" cy="47" r="5.5"/><circle cx="59" cy="47" r="5.5"/></g><path d="M40 58q8 6 16 0" fill="none" stroke="#8FD0FF" stroke-width="3.5" stroke-linecap="round"/><path d="M32 82h32l5 15H27z" fill="#6E9CCB" stroke="#0F2F54" stroke-width="3" stroke-linejoin="round"/></svg>';
const CSS = `:host{all:initial;color-scheme:light}*{box-sizing:border-box;min-width:0}
.w{position:fixed;left:16px;bottom:calc(var(--chatbot-bottom,16px) + env(safe-area-inset-bottom));z-index:50;font:17px/1.5 'IBM Plex Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#13263A;word-break:keep-all;overflow-wrap:anywhere}
button,input{font:inherit;color:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible{outline:3px solid #2F7FD0;outline-offset:2px}
#bot{display:grid;justify-items:center;border:0;background:none;padding:0;width:88px}#bot svg{width:76px;display:block}
#bot span{margin-top:-9px;position:relative;background:#0F2F54;color:#fff;font-weight:700;font-size:16px;line-height:1;padding:7px 14px;border-radius:6px;border:2px solid #fff}
@media(hover:hover){#bot:hover span{background:#1D5FA8}}
@media(prefers-reduced-motion:no-preference){.eye{transform-origin:48px 47px;animation:b 5s infinite}@keyframes b{0%,95%,100%{transform:none}97.5%{transform:scaleY(.1)}}}
#p{width:min(400px,calc(100vw - 32px));height:min(600px,calc(100dvh - 32px - var(--chatbot-bottom,16px)));display:flex;flex-direction:column;background:#fff;border:1.5px solid #0F2F54;border-radius:10px;overflow:hidden;box-shadow:0 10px 30px #0F2F5440}
[hidden]{display:none!important}
header{display:flex;align-items:center;gap:10px;background:#0F2F54;color:#fff;padding:8px 8px 8px 14px}header svg{width:38px}h2{margin:0;font-size:20px;flex:1}
#x,#b{border:1.5px solid #6E9CCB;background:none;color:#fff;border-radius:6px;min-height:44px;padding:0 14px;font-weight:600}
#log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:12px;overscroll-behavior:contain}
.me{align-self:flex-end;max-width:85%;background:#0F2F54;color:#fff;border-radius:10px;padding:8px 12px}.me[data-n]{position:relative}.me[data-n]::before{content:attr(data-n);position:absolute;right:calc(100% + 6px);bottom:2px;min-width:24px;padding:0 6px;border-radius:12px;background:#FFD84A;color:#0F2F54;font-size:16px;font-weight:700;line-height:24px;text-align:center}
.a{align-self:stretch;background:#EEF2F6;border-radius:10px;padding:10px 14px}.a p{margin:0}.a .t{font-weight:600}
.k{margin-top:10px}dl{margin:8px 0 0}dl div{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid #CBD5DF}dd{margin:0;font-weight:700;text-align:right;flex:none;max-width:60%}.l dd{color:#B3131B}
.s{font-size:14px;color:#51606F;margin-top:8px!important}
.k{display:flex;flex-wrap:wrap;gap:8px}.k button{border:1.5px solid #0F2F54;background:#fff;color:#0F2F54;border-radius:6px;min-height:44px;padding:6px 12px;text-align:left}
#g{flex:1;display:flex;flex-direction:column;position:relative;min-height:0}.gi{display:flex;align-items:center;gap:8px;padding:4px 8px 4px 14px;font-weight:600;border-bottom:1px solid #D5DDE5}.gi span{flex:1;white-space:pre-wrap}.gi button{flex:none;min-height:44px;border:1.5px solid #0F2F54;background:#fff;color:#0F2F54;border-radius:6px;padding:0 12px;font-weight:600}canvas{flex:1;min-height:0;width:100%;display:block;touch-action:none;outline:none}
.gm{position:absolute;inset:62px 14px auto;background:#EEF2F6;border-radius:10px;padding:16px;display:grid;gap:8px}.gm p{margin:0}.gm .t{font-weight:700;font-size:20px}.gm button{border:0;border-radius:6px;background:#0F2F54;color:#fff;font-weight:700;min-height:48px;margin-top:6px}
form{display:flex;gap:8px;padding:10px;border-top:1px solid #D5DDE5}input{flex:1;min-height:48px;border:1.5px solid #7C8A99;border-radius:6px;padding:0 12px;background:#fff}input::placeholder{color:#51606F}
@media print{.w{display:none}}
form button{border:0;border-radius:6px;background:#0F2F54;color:#fff;font-weight:700;padding:0 16px}
@media(max-width:800px){.w{left:8px}#bot{width:56px}#bot svg{width:46px}#bot span{font-size:14px;padding:5px 8px;margin-top:-7px}}
@media(max-width:480px){#p{width:calc(100vw - 24px)}}`;

// [사용자 허락한 단 하나의 예외] 질문과 답을 재고판과 다른 파일인 '챗봇 질문 기록' 시트에 한 줄 적는다.
//   비어 있으면 아무것도 보내지 않는다. 다른 주소나 다른 자료를 보내지 말 것
const LOG = 'https://script.google.com/macros/s/AKfycbwQ9acn0ckzdXVgPItYXeU2XhhjnxVmk9VBiQWFmff7TRP6M0M_Ze8RMYgXhCOEIo-seA/exec';
function note(q, a, ok) {
  if (!LOG || location.hostname !== 'baeksan-kr.github.io' || /demo/.test(location.pathname)) return; // 시안과 시험 화면의 질문은 적지 않는다
  if (/비번|비밀번호|암호|패스워드/.test(q)) q = '(비밀번호 이야기라 질문을 적지 않음)'; // 비밀번호가 섞여 있을 수 있다
  const t = a.secret ? '(정보 탭 답은 적지 않음)' : [a.text, a.body, ...(a.rows || []).map(x => `${x[0]}: ${x[1]}`), a.more, a.note].filter(Boolean).join('\n').slice(0, 1000);
  try { fetch(LOG, { method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, body: JSON.stringify({ q, a: t, ok }) }).catch(() => {}) } catch {}
}
// '오늘의 농담' 단추. 오늘 농담 하나만 둔다. 새 농담은 이 줄을 바꿔 쓴다: ['날짜', '물음', '답']
const JOKE = ['2027-01-01', '떡국이 화가 나면 하는 말은?', '국물도 없어!'];
// 숨은 게임: '오늘의 농담'을 하루에 세 번 누르면 나온다. 지게차로 배터리를 받는다. 하루에 한 판만 한다.
//   새로 고쳐도 한 판만 하도록 게임한 날짜 하나만 이 브라우저에 적는다(사용자 지시 '하루에 한 번'). 점수와 회사 자료는 저장하거나 보내지 않는다
let playedOn = '';
// 시험하는 동안은 몇 번이든 할 수 있다. 한국 시간 2026-12-31 오전 8시부터 하루 한 번
const testing = () => Date.now() < Date.parse('2026-12-31T08:00:00+09:00');
const DAYKEY = 'chatbot-game-day', played = () => { if (testing()) return false; try { playedOn = localStorage.getItem(DAYKEY) || playedOn } catch {} return playedOn === iso(new Date) };
const setPlayed = () => { if (testing()) return; playedOn = iso(new Date); try { localStorage.setItem(DAYKEY, playedOn) } catch {} };
// 게임 음악: 옛날 오락실 소리로 새로 지은 가락. 음원 파일 없이 브라우저가 소리를 만든다
const LEAD = [76, 79, 84, 79, 76, 79, 84, 88, 81, 84, 88, 84, 81, 84, 88, 84, 77, 81, 84, 81, 77, 81, 84, 89, 79, 83, 86, 83, 79, 83, 86, 91, 88, 0, 88, 86, 84, 0, 79, 0, 88, 0, 88, 86, 84, 81, 0, 0, 81, 84, 89, 88, 86, 84, 81, 84, 83, 86, 91, 86, 83, 79, 74, 79], BASS = [48, 45, 41, 43];
function tune() {
  let ac, vol, on = true, i = 0, at = 0;
  const note = (m, t, len, type, v, slide) => { const o = ac.createOscillator(), a = ac.createGain(), f = 440 * 2 ** ((m - 69) / 12); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + len); a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(.0005, t + len); o.connect(a).connect(vol); o.start(t); o.stop(t + len) };
  const live = () => ac && ac.state === 'running';
  return {
    start() { try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); vol = ac.createGain(); vol.connect(ac.destination) } ac.resume(); vol.gain.value = on ? 1 : 0; i = 0; at = 0 } catch { ac = null } },
    // 화면을 그릴 때마다 불러 조금 앞의 음까지만 예약한다. 그리기가 멈추면 음악도 멈춘다
    play(step) { if (!live()) return; if (at < ac.currentTime) at = ac.currentTime + .03; while (at < ac.currentTime + .15) { const k = i % 64, b = BASS[(k >> 3) % 4]; if (LEAD[k]) note(LEAD[k], at, step * .9, 'square', .045); note(b + (k % 2 ? 12 : 0), at, step * .8, 'triangle', .1); at += step; i++ } },
    good() { if (live()) { note(88, ac.currentTime, .06, 'square', .06); note(95, ac.currentTime + .06, .1, 'square', .06) } },
    bad() { if (live()) note(50, ac.currentTime, .35, 'sawtooth', .12, .4) },
    toggle() { on = !on; if (vol) vol.gain.value = on ? 1 : 0; return on },
    stop() { if (ac) ac.suspend() },
  };
}
function game(box, el, leave) {
  const bar = el('div', 'gi'), info = el('span'), snd = el('button', '', '소리 끄기'), T = tune(), cv = el('canvas'), msg = el('div', 'gm'), g = cv.getContext('2d'); let raf = 0, st = null;
  cv.tabIndex = 0; cv.setAttribute('aria-label', '지게차 게임. 왼쪽과 오른쪽 화살표로 움직입니다'); info.setAttribute('role', 'status'); snd.type = 'button'; snd.onclick = () => { snd.textContent = T.toggle() ? '소리 끄기' : '소리 켜기' }; bar.append(info, snd); box.append(bar, cv, msg);
  const HOW = matchMedia('(hover:hover)').matches ? '마우스를 좌우로 움직이거나 화살표 ← → 를 누르면 지게차가 움직입니다.' : '화면에 손가락을 대고 좌우로 움직이면 지게차가 따라옵니다.';
  const status = () => { info.textContent = `받은 배터리 ${st ? st.n : 0}개   목숨 ${st ? st.life : 3}개` };
  const card = (h, p, b, fn) => { const go = el('button', '', b); go.type = 'button'; go.onclick = fn; msg.replaceChildren(el('p', 't', h), ...p.map(x => el('p', '', x)), go); msg.hidden = false; go.focus() };
  const rect = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h) };
  const cell = (x, y, bad) => { rect('#13263A', x - 9, y - 15, 6, 5); rect('#13263A', x + 3, y - 15, 6, 5); rect(bad ? '#B3131B' : '#1F7A45', x - 15, y - 10, 30, 22); g.fillStyle = '#fff'; g.font = '700 17px sans-serif'; g.textAlign = 'center'; g.fillText(bad ? '×' : '+', x, y + 7) };
  function draw() {
    const { W, H, x, drops } = st; g.clearRect(0, 0, W, H); rect('#CBD5DF', 0, H - 6, W, 6);
    for (const d of drops) cell(d.x, d.y, d.bad);
    const y = H - 6; rect('#0F2F54', x - 34, y - 42, 68, 4); rect('#0F2F54', x - 2, y - 42, 5, 32); rect('#FFD54A', x - 22, y - 26, 44, 17); rect('#0F2F54', x - 17, y - 9, 9, 9); rect('#0F2F54', x + 9, y - 9, 9, 9);
  }
  function step(now) {
    const s = st, dt = Math.min(.05, (now - s.t) / 1000); s.t = now; T.play(Math.max(.095, .15 - s.age * .001)); s.x = Math.max(34, Math.min(s.W - 34, s.x + s.dir * 560 * dt));
    // 시작하고 3초는 조작법을 보여 주며 움직여 보게 한다
    if ((s.ready -= dt) > 0) { draw(); const F = "'IBM Plex Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif", o = Math.sin(now / 180) * 6, y = s.H - 80; g.textAlign = 'center'; g.fillStyle = '#0F2F54'; g.font = `700 72px ${F}`; g.fillText(Math.ceil(s.ready), s.W / 2, s.H * .32); g.font = `700 20px ${F}`; g.fillText(matchMedia('(hover:hover)').matches ? '마우스나 ← → 로 움직이세요' : '손가락으로 좌우로 움직이세요', s.W / 2, s.H * .32 + 44); g.font = `700 30px ${F}`; g.fillText('←', s.x - 62 - o, y + 56); g.fillText('→', s.x + 62 + o, y + 56); raf = requestAnimationFrame(step); return }
    s.age += dt; const v = Math.min(620, 260 + s.age * 9); s.wait -= dt; // 갈수록 빨리, 많이 떨어지고 빨간 배터리가 더 많이, 더 빨리 나온다. 초록은 놓쳐도 괜찮다
    if (s.wait <= 0) { for (let k = 0; k < 1 + (s.age > 15 && Math.random() < .3) + (s.age > 35 && Math.random() < .5); k++) s.drops.push({ x: 24 + Math.random() * (s.W - 48), y: -10 - k * 40, bad: s.age > 3 && Math.random() < Math.min(.8, .25 + s.age * .013) }); s.wait = Math.max(.2, .85 - s.age * .016) }
    s.drops = s.drops.filter(d => { d.y += v * (d.bad ? Math.min(1.5, 1 + s.age * .012) : 1) * dt; if (d.y > s.H - 56 && d.y < s.H - 26 && Math.abs(d.x - s.x) < 46) { if (d.bad) { s.life--; T.bad() } else { s.n++; T.good() } return false } return d.y <= s.H + 20 });
    status(); draw();
    if (s.life > 0) raf = requestAnimationFrame(step); else ending(s)
  }
  // 엔딩: 배터리가 너무 많이 쏟아져 쌓이면 백산산업 지게차가 와서 모두 거둬 가고, 크레딧이 올라간다
  function ending(s) {
    const { W, H, n } = s, floor = H - 6, cols = Math.floor(W / 33), pad = (W - cols * 33) / 2 + 16, t0 = performance.now();
    const pile = [...Array(cols * 6)].map((_, i) => ({ x: pad + i % cols * 33, y: floor - 12 - Math.floor(i / cols) * 28, at: Math.floor(i / cols) * .38 + Math.random() * .35, bad: Math.random() < .25 }));
    info.textContent = '배터리가 너무 많이 쏟아집니다!';
    const lines = [['백산산업', 30], ['지게차 게임', 22], ['', 16], [`받은 배터리 ${n}개`, 20], ['', 16], ['지게차 운전', 15], ['나', 20], ['배터리 수거', 15], ['백산산업 지게차', 20], ['만든 사람', 15], ['김세윤', 24], ['', 16], ['끝까지 함께해 주셔서', 18], ['고맙습니다', 18]];
    const all = lines.reduce((a, l) => a + l[1] * 1.7, 0), wheel = (x, y) => { g.fillStyle = '#13263A'; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.fillStyle = '#CBD5DF'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill() };
    const truck = (x, load) => { // x는 포크 끝
      const b = x - 214; rect('#0F2F54', x - 74, floor - 178, 8, 172); rect('#0F2F54', x - 66, floor - 16, 66, 6);
      for (let i = 0; i < load; i++) cell(x - 48 + i % 2 * 32, floor - 28 - Math.floor(i / 2) * 26, false);
      rect('#0F2F54', b + 30, floor - 138, 6, 66); rect('#0F2F54', b + 98, floor - 138, 6, 66); rect('#0F2F54', b + 24, floor - 144, 88, 8); rect('#FFD54A', b, floor - 76, 140, 58);
      g.fillStyle = '#0F2F54'; g.font = "700 26px 'IBM Plex Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif"; g.textAlign = 'center'; g.fillText('백산산업', b + 70, floor - 38); wheel(b + 28, floor - 15); wheel(b + 112, floor - 15) };
    const CAP = '열심히 일합시다!', cap = y => { g.font = "700 26px 'IBM Plex Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif"; const w = g.measureText(CAP).width + 36; rect('#0F2F54', (W - w) / 2, y - 34, w, 50); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(CAP, W / 2, y) }, rolled = 7 + (H + all + 40) / 85;
    const roll = now => {
      const e = (now - t0) / 1000; T.play(.19); g.clearRect(0, 0, W, H); rect('#CBD5DF', 0, floor, W, 6);
      const x = e < 3.4 ? -1 : (e - 3.4) / 4 * (W + 240); let got = 0;
      for (const p of pile) { if (p.x < x) { got++; continue } const y = Math.min(p.y, -20 + Math.max(0, e - p.at) * 520); if (e > p.at) cell(p.x, y, p.bad) }
      if (x > 0 && x < W + 240) { truck(x, Math.min(8, Math.ceil(got / 6))); info.textContent = '백산산업 지게차가 배터리를 거둬 갑니다.'; cap(H * .3) }
      if (e > 7) { info.textContent = '크레딧'; let y = H + 20 - (e - 7) * 85; g.textAlign = 'center'; for (const [s, z] of lines) { g.fillStyle = z < 16 ? '#51606F' : '#0F2F54'; g.font = `${z < 16 ? 400 : 700} ${z}px 'IBM Plex Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif`; y += z * 1.7; g.fillText(s, W / 2, y) } }
      if (e > rolled) cap(H / 2); // 자막을 한 번 더 띄우고 끝낸다
      if (e < rolled + 3) raf = requestAnimationFrame(roll);
      else { raf = 0; T.stop(); g.clearRect(0, 0, W, H); info.textContent = `받은 배터리 ${n}개`; card(`배터리 ${n}개를 받았습니다.`, [n >= 40 ? '지게차 달인입니다.' : n >= 15 ? '솜씨가 좋습니다.' : '내일은 더 받아 보세요.', testing() ? '지금은 시험 중이라 또 할 수 있습니다.' : '게임은 하루에 한 번입니다. 내일 다시 할 수 있습니다.'], testing() ? '다시 하기' : '챗봇으로 돌아가기', testing() ? start : leave) }
    };
    st = null; raf = requestAnimationFrame(roll);
  }
  function start() { if (played()) return leave(); setPlayed(); T.start(); const k = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); cancelAnimationFrame(raf); st = { W, H, x: W / 2, dir: 0, n: 0, life: 3, age: 0, ready: 3, wait: .3, drops: [], t: performance.now() }; msg.hidden = true; cv.focus(); raf = requestAnimationFrame(step) }
  const move = e => { if (st) st.x = Math.max(34, Math.min(st.W - 34, e.clientX - cv.getBoundingClientRect().left)) }; cv.onpointerdown = cv.onpointermove = move;
  const DIR = { ArrowLeft: -1, ArrowRight: 1 };
  cv.onkeydown = e => { if (st && DIR[e.key]) { st.dir = DIR[e.key]; e.preventDefault(); e.stopPropagation() } }; cv.onkeyup = e => { if (st && DIR[e.key] === st.dir) st.dir = 0 }; cv.onblur = () => { if (st) st.dir = 0 };
  return { open() { st = null; status(); g.clearRect(0, 0, cv.width, cv.height); card('숨은 게임을 찾았습니다!', [`조작법: ${HOW}`, '초록 배터리는 받고, 고장 난 빨간 배터리는 피하세요. 빨강을 받으면 목숨이 줄어듭니다. 초록은 놓쳐도 괜찮습니다.', '갈수록 빨간 배터리가 더 많이, 더 빨리 떨어집니다.', '목숨은 3개이고, 하루에 한 번만 할 수 있습니다.'], '시작', start) }, stop() { cancelAnimationFrame(raf); raf = 0; st = null; T.stop() } };
}
// 첫 화면에는 오늘의 농담 칸만 둔다(사용자 지시)
const FIRST = '●인트라넷 탭에 있는 것들은 전부 답변가능 합니다●';
function mount() {
  const host = document.createElement('div'), r = host.attachShadow({ mode: 'open' });
  r.innerHTML = `<style>${CSS}</style><div class="w"><button id="bot" aria-label="챗봇 열기" aria-expanded="false">${BOT}<span>챗봇</span></button><section id="p" role="dialog" aria-label="챗봇" hidden><header>${BOT}<h2>챗봇</h2><button id="b" hidden>뒤로</button><button id="x">닫기</button></header><div id="log" role="log"></div><div id="g" hidden></div><form><input aria-label="질문" placeholder="예: 280 전조 몇 개 남았어?" autocomplete="off" maxlength="200" enterkeyhint="send"><button>보내기</button></form></section></div>`;
  document.body.append(host);
  const $ = s => r.querySelector(s), log = $('#log'), box = $('input');
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e };
  const ex = el('div', 'k'); { const b = el('button', '', '오늘의 농담'); b.type = 'button'; b.onclick = () => ask('오늘의 농담'); ex.append(b) }
  const say = a => { const d = el('div', 'a'); d.append(el('p', 't', a.text)); if (a.body) d.append(el('p', '', a.body));
    if (a.rows?.length) { const l = el('dl'); for (const [k, v, late] of a.rows) { const g = el('div', late ? 'l' : ''); g.append(el('dt', '', k), el('dd', '', v)); l.append(g) } d.append(l) }
    if (a.asks?.length) { const k = el('div', 'k'); for (const [t, x] of a.asks) { const b = el('button', '', t); b.type = 'button'; b.onclick = () => ask(x); k.append(b) } d.append(k) }
    if (/더 있습니다/.test(a.more || '')) { const k = el('div', 'k'), b = el('button', '', '모두 보기'); b.type = 'button'; b.onclick = () => { if (busy) return; ctx.last = a.from || ctx.last; ask('나머지도 보여줘') }; k.append(b); d.append(k) }
    for (const x of [a.more, a.note]) if (x) d.append(el('p', 's', x)); if (a.src) d.append(el('p', 's', a.src)); log.append(d); return d };
  let busy = false, turn = 0, M, Mt = 0, ctx = { last: null }, jokes = { day: '', n: 0 }, lock = false;
  // 비밀번호를 적는 동안은 입력칸 글자를 가린다
  const pass = on => { lock = on; box.value = ''; box.type = on ? 'password' : 'text'; box.placeholder = on ? '정보 탭 비밀번호' : '예: 280 전조 몇 개 남았어?'; box.setAttribute('aria-label', on ? '정보 탭 비밀번호' : '질문'); $('form button').textContent = on ? '확인' : '보내기' };
  // 정보 탭처럼 다른 화면으로 가거나 10분이 지나면 다시 잠그고, 보여 준 답도 지운다
  let timer; const forget = () => { clearTimeout(timer); if (!ctx.box) return; ctx.box = null; ctx.info = false; const s = log.querySelectorAll('.sec'); s.forEach(x => x.replaceChildren(el('p', '', '다시 잠겼습니다. 정보 탭을 물으면 비밀번호를 다시 적을 수 있습니다.'))) };
  addEventListener('hashchange', forget);
  const quit = () => { const k = el('div', 'k'), b = el('button', '', '다른 것 묻기'); b.type = 'button'; b.onclick = () => { if (busy || !lock) return; pass(false); say({ text: '네, 다른 것을 물어보세요.' }); log.scrollTop = log.scrollHeight; box.focus() }; k.append(b); return k };
  async function unlock(pw) {
    if (!pw || busy) return; busy = true; box.value = ''; const my = turn, c = ctx; log.append(el('div', 'me', '••••••')); const wait = say({ text: '비밀번호를 확인하는 중입니다.' }); log.scrollTop = log.scrollHeight;
    let r; try { r = await __bot.open(pw) } catch { r = null } pw = ''; if (my !== turn) return; wait.remove(); busy = false;
    if (r?.ok) { c.box = shapeBox(r); clearTimeout(timer); timer = setTimeout(forget, BOXTIME); pass(false); say({ text: '무엇을 도와 드릴까요?' }) }
    else say(r?.bad ? { text: '비밀번호가 틀렸습니다', body: '다시 적어 주세요.' } : r?.wait ? { text: '여러 번 틀려서 잠시 막혔습니다.', body: '10분 뒤에 다시 적어 주세요.' } : { text: '지금은 비밀번호를 확인할 수 없습니다.', body: '인터넷을 확인하고 잠시 뒤에 다시 적어 주세요.' }).append(quit());
    log.scrollTop = log.scrollHeight; box.focus();
  }
  const G = game($('#g'), el, () => home()), play = on => { $('#g').hidden = !on; log.hidden = $('form').hidden = on; $('h2').textContent = on ? '지게차 게임' : '챗봇'; on ? G.open() : G.stop() };
  async function ask(q) {
    q = q.trim(); if (!q || busy) return; if (lock) pass(false); busy = true; box.value = ''; const my = turn, c = ctx; $('#b').hidden = false;
    ex.remove(); const me = el('div', 'me', q); log.append(me); const wait = say({ text: '찾는 중입니다.' }); log.scrollTop = log.scrollHeight;
    let a, bad = false; const joke = /농담|웃긴/.test(q); try {
      const { D, L } = __bot.data();
      if (joke) { const d = iso(new Date); if (jokes.day !== d) jokes = { day: d, n: 0 }; jokes.n++; if (!played()) me.dataset.n = 4 - jokes.n; a = { text: JOKE[1], body: JOKE[2], note: jokes.n >= 3 && played() ? '오늘 게임은 이미 했습니다. 내일 다시 할 수 있습니다.' : '' } }
      else if (L.s !== 'live') a = { text: L.s === 'wait' ? '재고와 발주서를 아직 불러오는 중입니다. 잠시 뒤에 다시 물어봐 주세요.' : '지금은 새 숫자를 받지 못하고 있습니다. 인터넷을 확인하고 새로 불러온 뒤에 물어봐 주세요.' };
      else { if (needMold(q) || (c.last && needMold(c.last.bare))) if (Date.now() - Mt > 60000) { M = await __bot.mold(); if (!M?.ok) throw 0; Mt = Date.now() } a = reply(q, shape(D, L, M), new Date, c); a.from = c.last && { ...c.last } }
    } catch { bad = true; a = { text: '자료를 불러오지 못했습니다. 잠시 뒤에 다시 물어봐 주세요.' } }
    if (my !== turn) return; // 답이 오기 전에 닫았다
    // 되물은 것도 '못함'으로 적는다
    wait.remove(); const d1 = say(a); if (a.secret) d1.classList.add('sec'); if (a.pw) { pass(true); d1.append(quit()); box.focus() } if (!joke) note(q, a, !!a.ok || (!bad && !a.help && !/모르겠습니다|궁금하세요/.test(a.text))); if (joke) log.append(ex);
    log.scrollTop = me.offsetTop - log.offsetTop - 12;
    // 숨은 게임: 농담을 누를 때마다 단톡방처럼 3, 2, 1이 뜨고, 1을 잠깐 보여 준 뒤 게임이 나온다(하루 한 판). 화면을 새로 고치면 다시 3부터 센다
    if (joke && jokes.n >= 3 && !played()) { jokes.n = 0; await new Promise(f => setTimeout(f, 900)); if (my !== turn) return; play(true) }
    busy = false;
  }
  // 닫으면 묻고 답한 것을 모두 지우고 처음으로 돌아간다
  const reset = () => { play(false); turn++; $('#b').hidden = true; busy = false; clearTimeout(timer); ctx = { last: null }; pass(false); log.replaceChildren(); say({ text: FIRST }); log.append(ex); log.scrollTop = 0 };
  // 뒤로: 묻던 중이든 게임 중이든 바로 챗봇 첫 화면으로 간다
  const home = () => { reset(); $('#x').focus() };
  $('#b').onclick = home;
  const toggle = on => { if (!on) reset(); $('#p').hidden = !on; $('#bot').hidden = on; $('#bot').setAttribute('aria-expanded', on); if (!on) $('#bot').focus(); else if (matchMedia('(hover:hover)').matches) box.focus(); else $('#x').focus() };
  $('#bot').onclick = () => toggle(true); $('#x').onclick = () => toggle(false);
  $('#p').onkeydown = e => { if (e.key === 'Escape') toggle(false) };
  $('form').onsubmit = e => { e.preventDefault(); lock ? unlock(box.value) : ask(box.value) };
  reset();
}
globalThis.Chatbot = { mount, shape, shapeBox, reply };
})();
