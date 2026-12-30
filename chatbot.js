// 챗봇: 화면 왼쪽 아래에 떠 있는 로봇. 정해진 종류의 질문에 자료의 숫자로만 답하고, 아무것도 고치지 않는다.
// [사용자 지시] 챗봇은 인트라넷에 절대 영향을 주지 않는다. 재고, 발주 등 어떤 것도 고치지 않고 보여 주기만 한다.
//   쓰기 요청, 직접 통신, 저장, 화면 자료 바꾸기를 넣지 말 것. 예외는 아래 LOG(질문 기록 시트) 하나뿐이다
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
  for (const d in D.days) for (const [model, q, , j, k] of D.days[d]) plan.push({ date: d, model, code: j || '', kind: '전조', qty: num(q) }, { date: d, model, code: k || '', kind: '카바', qty: num(q) });
  const out = { stock, firm, plan, days, years: D.years || {}, codes: D.codes || [], miss: D.miss, at: L.at || '', asof: D.asof || '' };
  if (M) {
    const RF = ['id', 'm', 'part', 'why', 'got', 'plan', 'out', 'shop', 'due', 'back', 'memo'];
    out.molds = M.molds.filter(r => r[0] && r[9] !== '지움').map(r => { const p = String(r[16] || '').split('/').map(x => x.trim()); return { id: r[0], kind: r[1] || '전조', name: r[2] || '', makes: String(r[3] || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean), ton: r[5] || '', maker: r[6] || '', year: r[7] || '', made: made(r[12], r[7]), scrap: !!r[9], shot: p.length > 1 ? num(p[0]) : 0, limit: num(p[p.length - 1]) } });
    out.repairs = M.repairs.map(r => Object.fromEntries(RF.map((f, i) => [f, r[i] || '']))).filter(r => r.out && !r.back);
  }
  return out;
}

// ---------- 질문 읽기 ----------
// 날짜: {from,to,label,text:질문에 적힌 글,day:하루인지}, 없는 날짜면 {bad}
function when(q, now) {
  const y = now.getFullYear(), mk = (text, a, b, label) => ({ text, from: iso(a), to: iso(b), label: label || show(iso(a)), day: iso(a) === iso(b) });
  const near = a => a.sort((p, r) => Math.abs(p - now) - Math.abs(r - now))[0];
  const month = (text, yy, mo) => mk(text, new Date(yy, mo, 1), new Date(yy, mo + 1, 0), `${new Date(yy, mo, 1).getFullYear() === y ? '' : new Date(yy, mo, 1).getFullYear() + '년 '}${new Date(yy, mo, 1).getMonth() + 1}월`);
  let m = q.match(/(?:(20\d\d)\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일|(?<![\d\-A-Za-z])(\d{1,2})\/(\d{1,2})(?!\d)/);
  if (m) {
    const mo = +(m[2] || m[4]), da = +(m[3] || m[5]);
    const a = (m[1] ? [+m[1]] : [y - 1, y, y + 1]).map(x => new Date(x, mo - 1, da)).filter(d => d.getMonth() === mo - 1 && d.getDate() === da);
    return a.length ? (d => mk(m[0], d, d))(near(a)) : { bad: true };
  }
  m = q.match(/(?:(20\d\d)\s*년\s*)?(\d{1,2})\s*월/);
  if (m) { const mo = +m[2]; if (mo < 1 || mo > 12) return { bad: true }; return month(m[0], m[1] ? +m[1] : near([y - 1, y, y + 1].map(x => new Date(x, mo - 1, 15))).getFullYear(), mo - 1) }
  for (const [re, k] of [[/그저께|그제/, -2], [/어제/, -1], [/내일\s*모레|모레/, 2], [/내일/, 1], [/오늘/, 0]]) if ((m = q.match(re))) return mk(m[0], plus(now, k), plus(now, k));
  // 요일: 주를 안 적으면 다가오는 그 요일, 지난 일을 물으면 지나간 그 요일
  if ((m = q.match(/(?:(지지난|지난|저번|이번|다다음|다음)\s*(주)?\s*)?([월화수목금토일])요일/))) {
    const i = '월화수목금토일'.indexOf(m[3]), t = (now.getDay() + 6) % 7, old = /지난|저번/.test(m[1] || '');
    const k = m[2] || /다음/.test(m[1] || '') ? i - t + (m[1] === '지지난' ? -14 : old ? -7 : { 다음: 7, 다다음: 14 }[m[1]] || 0) : old || (!m[1] && /나갔|갔어|했어|였/.test(q)) ? -((t - i + 7) % 7 || (old ? 7 : 0)) : (i - t + 7) % 7;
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
  const up = r.toUpperCase(), raw = up.match(TOKEN) || []; if (!raw.length) return null;
  const hs = new Set(D.stock.map(s => s.h).filter(Boolean)), same = (g, t) => g === t || (/^\d+$/.test(t) && g.replace(/^[A-Z]+/, '') === t);
  let height = ''; const toks = [];
  for (const x of raw) { const p = x.match(/^(.+)-(\d{3})$/); if (p && !/T$/.test(p[1])) { toks.push(p[1]); height = p[2] } else toks.push(x) }
  const grouped = t => D.stock.some(s => same(s.group, t));
  if (!height && toks.length > 1) { const i = toks.findIndex((t, i) => i && hs.has(t)); if (i > 0) height = toks.splice(i, 1)[0] }
  if (!height && toks.length === 1 && hs.has(toks[0]) && !grouped(toks[0])) { height = toks[0]; toks.length = 0 }
  const sv = sad ? sad[1] || sad[2] : '', base = m => m.toUpperCase().replace(/\(.*\)|,.*/g, '');
  const all = uniq([...D.stock.flatMap(s => s.models), ...D.firm.map(r => r.model), ...D.plan.map(r => r.model)]);
  const models = new Set, ids = new Set; let byModel = false;
  const pick = a => a.forEach(s => ids.add(s.id));
  if (!toks.length) pick(D.stock.filter(s => s.h === height));
  for (const t of toks) {
    const code = D.stock.filter(s => s.codes.includes(t)); if (code.length) { pick(code); continue }
    const g = D.stock.filter(s => same(s.group, t) && (!height || s.h === height)); if (g.length) { pick(g); continue }
    const exact = all.filter(m => m.toUpperCase() === t), a = exact.length ? exact : all.filter(m => base(m) === t || (/^\d+[A-Z]?$/.test(t) && base(m).replace(/^VC[A-Z]*?(?=\d)/, '').replace(/^(\d+)[A-Z]*$/, /[A-Z]$/.test(t) ? '$&' : '$1') === t));
    if (a.length) { byModel = true; a.forEach(m => models.add(m)); const cs = new Set([...D.firm, ...D.plan].filter(r => r.kind === '전조' && models.has(r.model)).map(r => r.code)); pick(D.stock.filter(s => s.models.some(m => models.has(m)) || s.codes.some(x => cs.has(x)))) }
  }
  const hits = D.stock.filter(s => ids.has(s.id) && (!sv || !s.sad || s.sad === sv));
  if (!byModel) hits.forEach(s => s.models.forEach(m => models.add(m)));
  const codes = new Set(hits.flatMap(s => s.codes));
  const order = r => byModel ? models.has(r.model) : r.kind === '전조' ? codes.has(r.code) : models.has(r.model);
  // 금형 정보의 '만드는 종류'는 280-513처럼 묶음과 높이다. 카바는 이름에만 적혀 있다
  const makes = m => { const [g, h] = m.toUpperCase().split('-'); return (byModel ? hits.some(s => same(s.group, g) && (!s.h || !h || s.h === h)) : (toks.length ? toks.some(t => same(g, t) || (/^[A-Z]+\d+$/.test(t) && t.replace(/^[A-Z]+/, '') === g)) : true) && (!height || !h || h === height)) };
  const mold = m => m.makes.length ? m.makes.some(makes) : (m.name.toUpperCase().match(/[A-Z0-9]+/g) || []).some(w => toks.some(t => same(w.replace(/[A-Z]+$/, x => /^\d/.test(w) ? '' : x), t) || w === t));
  return { asked: [raw.join(' '), sv && `안장${sv}`].filter(Boolean).join(' '), text: [...raw, sad && sad[0]].filter(Boolean), hits, order, mold, byModel, models };
}

// ---------- 계산 ----------
const cut = (rows, unit = '가지') => ({ rows: rows.slice(0, MAXROW), more: rows.length > MAXROW ? `${rows.length - MAXROW}${unit} 더 있습니다.` : '' });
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
const needMold = q => /금형|오래된|낡은|수리|고장|타발|shot|샷|톤수|못\s*만드/i.test(q);

function reply(q, D, now, ctx) {
  q = q.replace(/(?:지지난|저저번|전전)\s*주/g, '지지난 주').replace(/담\s*주|차주/g, '다음 주').replace(/금주/g, '이번 주').replace(/담\s*달|내달/g, '다음 달').replace(/금월/g, '이번 달');
  const today = iso(now), src = `전조 재고판, ${D.at || today} 기준`, msrc = '금형 정보', osrc = '확정 발주서와 임시 발주서';
  if (WRITE.test(q)) return { text: '챗봇은 보여 주기만 하고 숫자는 고치지 않습니다. 고칠 때는 전조 재고나 발주서 화면에서 해 주세요.' };
  let w = when(q, now); if (w?.bad) return { text: '없는 날짜입니다. 날짜를 다시 확인해 주세요.' };
  let r = w ? q.replace(w.text, ' ') : q; let w2 = when(r, now); if (w && w2?.day && w2.to < w.from && /요일/.test(w2.text) && /부터/.test(r)) { const [yy, mm, dd] = w2.to.split('-').map(Number), d = iso(new Date(yy, mm - 1, dd + 7)); w2 = { ...w2, from: d, to: d, label: show(d) } }
  if (w2 && !w2.bad) r = r.replace(w2.text, ' ');
  // 월요일부터 수요일까지 / 화요일까지 / 화요일부터
  if (w && w2 && !w2.bad && /부터/.test(r) && w2.to >= w.from) w = { ...w, to: w2.to, day: false, label: `${w.label}부터 ${w2.label}까지` };
  else if (w && !w2 && /까지/.test(r) && w.to >= today) w = { ...w, from: today, day: w.to === today, label: `${w.label}까지` };
  else if (w && !w2 && /부터/.test(r) && !/뭐부터|무엇부터/.test(r)) w = { ...w, to: '9999-12-31', day: false, label: `${w.label}부터` };
  r = r.replace(/(?<!뭐|무엇)부터|까지/g, ' ');
  const it = item(r, D), bare = (it?.text || []).reduce((s, t) => s.replace(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' '), r);
  const rest = bare.replace(/그럼|그러면|혹시|전조|카바|[은는이가도요의?!.,\s]/g, '');
  // 이어 묻기: 형명이나 날짜만 바꿔 물으면 앞 질문에 넣어 다시 읽는다
  const sort = /확정/.test(q) !== /임시|계획/.test(q) ? (/확정/.test(q) ? '확정' : '임시') : '';
  if (ctx.last && (!rest ? it || w || /전조|카바/.test(q) : sort && !rest.replace(/확정|임시|계획|발주|서|만/g, ''))  && !(w && sort)) {
    const l = ctx.last, k = q.match(/전조|카바/); let b = l.bare; if (k) b = b.replace(/전조|카바/g, '') + ' ' + k[0]; if (sort) b = b.replace(/확정|임시|계획/g, '') + ` ${sort} 발주`;
    return reply(`${w ? w.text : l.when} ${it ? it.text.join(' ') : l.item} ${b}`, D, now, { last: null, keep: ctx });
  }
  const save = { when: w ? w.text + (w2?.text ? ' ' + w2.text : '') : '', item: it ? it.text.join(' ') : '', bare }; (ctx.keep || ctx).last = save;
  const name = it ? it.asked : '', mine = r => !it || it.order(r), S = it ? it.hits : D.stock, kind = /카바/.test(q) ? '카바' : /전조/.test(q) ? '전조' : '';
  const lastPlan = [...D.firm, ...D.plan].reduce((m, r) => r.date > m ? r.date : m, today), end = w && w.to < '9999' ? w.to : lastPlan;
  const known = !it || it.hits.length || it.models.size, unknown = { text: `'${name}'에 맞는 형명을 찾지 못했습니다. 형명을 다시 확인해 주세요.` };
  const isMold = needMold(q) && D.molds, qty = [...bare.matchAll(QTY)].map(m => num(m[1]));

  if (isMold) {
    const live = D.molds.filter(m => !m.scrap), away = new Set(D.repairs.filter(r => /본체/.test(r.part) || !r.part).map(r => r.m)), title = m => m.makes.join(' + ') || m.name;
    const hit = D.molds.filter(m => (!it || it.mold(m)) && (!/카바|전조|기타/.test(q) || m.kind === q.match(/카바|전조|기타/)[0]));
    // 수리 나가면 못 만드는 종류와, 그 종류의 재고로 버틸 수 있는지
    if (/(가면|나가면|보내면|나면|없으면|빠지면|맡기면|문제|지장|괜찮|돼|되나)/.test(q) && /수리|고장|없으면|빠지면/.test(q) && it) {
      const go = hit.filter(m => !m.scrap && !away.has(m.id) && m.kind === '전조'); if (!go.length) return { text: `${name} 전조 금형 가운데 수리 보낼 수 있는 것을 찾지 못했습니다.`, src: msrc };
      const rows = []; let bad = 0;
      for (const m of go) {
        const no = m.makes.filter(t => !live.some(o => o.id !== m.id && !away.has(o.id) && o.makes.includes(t)));
        if (!no.length) { rows.push([`${title(m)} (${m.id})`, '다른 금형으로 가능']); continue }
        for (const t of no) {
          const [g, h] = t.toUpperCase().split('-'), ss = D.stock.filter(s => (s.group === g || s.group.replace(/^[A-Z]+/, '') === g) && (!h || !s.h || s.h === h));
          if (!ss.length) { rows.push([`${t} (${m.id})`, '재고를 찾지 못함']); continue }
          for (const s of ss) { const x = run(D, s, today, end); if (x.v < 0) bad++; rows.push([`${s.label} (${m.id})`, x.v < 0 ? `${c(-x.v)} 부족${x.first ? `, ${show(x.first)}부터` : ''}` : `재고로 가능, ${c(x.v)} 남음`, x.v < 0]) }
        }
      }
      return { text: bad ? `${name} 금형이 수리를 나가면 문제가 됩니다. ${show(end)}까지 모자라는 전조가 ${bad}가지 있습니다.` : `${name} 금형이 수리를 나가도 ${show(end)}까지는 문제없습니다.`, ...cut(rows.sort((a, b) => !!b[2] - !!a[2])), note: hit.some(m => away.has(m.id)) ? '이미 수리 나간 금형은 못 쓰는 것으로 계산했습니다.' : '', src: `그동안 새로 만들지 못한다고 보고 계산했습니다. ${src}` };
    }
    if (/못\s*만드/.test(q)) {
      const no = uniq(live.filter(m => away.has(m.id)).flatMap(m => m.makes)).filter(t => !live.some(o => !away.has(o.id) && o.makes.includes(t)));
      return { text: no.length ? `금형이 수리 나가서 지금 못 만드는 전조는 ${no.length}가지입니다.` : '금형 때문에 못 만드는 전조가 없습니다.', ...cut(no.map(t => [t, '', true])), src: msrc };
    }
    if (/(제일|가장|많이|순서)/.test(q) && /찍|타발|shot|샷/i.test(q)) {
      const a = hit.filter(m => !m.scrap && m.shot).sort((x, y) => y.shot - x.shot), none = hit.filter(m => !m.scrap).length - a.length;
      return { text: a.length ? `제일 많이 찍은 금형은 ${title(a[0])} (${a[0].id})이고, ${a[0].shot.toLocaleString()}번입니다.` : 'Shot 수가 적힌 금형이 없습니다.', ...cut(a.map(m => [`${title(m)} (${m.id})`, m.shot.toLocaleString() + '번', m.limit && m.shot >= m.limit]), '개'), note: none ? `Shot 수를 모르는 금형 ${none}개는 뺐습니다.` : '', src: msrc };
    }
    if (/타발|shot|샷/i.test(q)) {
      const a = hit.filter(m => !m.scrap), over = a.filter(m => m.shot && m.limit && m.shot >= m.limit), l = it ? a : over;
      return { text: it ? `${name} 금형의 Shot 수입니다.` : over.length ? `기준 타발수를 넘은 금형은 ${over.length}개입니다.` : '기준 타발수를 넘은 금형이 없습니다. Shot 수를 적지 않은 금형은 알 수 없습니다.', ...cut(l.map(m => [`${title(m)} (${m.id})`, `${m.shot ? m.shot.toLocaleString() : '모름'} / ${m.limit ? m.limit.toLocaleString() : '모름'}`, over.includes(m)]), '개'), src: `${msrc}. 찍은 수 / 기준 타발수` };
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
      return { text: a.length ? `수리 나간 ${name ? name + ' ' : ''}금형은 ${a.length}건입니다.` : `${name ? name + ' ' : ''}수리 나간 금형이 없습니다.`, ...cut(a.map(r => { const m = ids.get(r.m), late = r.due && r.due < today; return [`${title(m)} (${m.id})`, r.due ? `${show(r.due)} ${late ? '예정, 지남' : '돌아올 예정'}` : '돌아올 날 모름', late] }), '건'), src: msrc };
    }
    const old = /폐기/.test(q), a = hit.filter(m => m.scrap === old), gone = old ? 0 : hit.length - a.length, more = /톤|업체|제작|연도/.test(q);
    // 못 알아들은 조건이 있으면 목록을 쏟아 내지 않고 모른다고 한다
    if (/제일|가장|왜|언제|누가|어디|얼마|평균|비싼|무거운|(?:^|\s)(?:큰|작은)|빠른|느린|보다/.test(q)) return { text: '금형에 대한 그 질문은 아직 모르겠습니다. 이렇게는 답할 수 있습니다.', asks: [['제일 오래된 금형', '제일 오래된 금형은 뭐야?'], ['10년 넘은 금형', '10년 넘은 금형 뭐야?'], ['제일 많이 찍은 금형', '제일 많이 찍은 금형은 뭐야?'], ['수리 나간 금형', '수리 나간 금형 뭐야?']] };
    if (!it && /몇\s*개/.test(q)) return { text: `${old ? '폐기한 ' : ''}금형은 모두 ${a.length}개입니다.`, rows: group(a, m => m.kind).map(([k, x]) => [k, c(x.length)]), more: gone ? `폐기한 금형 ${gone}개는 뺐습니다.` : '', src: msrc };
    // 목록은 줄이지 않고 전부 보여 준다
    return { text: a.length ? `${name ? name + ' ' : ''}${old ? '폐기한 ' : ''}금형은 ${a.length}개입니다.` : `${name ? name + ' ' : ''}${old ? '폐기한 ' : ''}금형을 찾지 못했습니다.`, rows: a.map(m => { const t = title(m), o = D.repairs.some(r => r.m === m.id); return [t.includes(m.kind) ? t : `${t} ${m.kind}`, more ? [m.ton && (/mm$/.test(m.ton) ? m.ton : m.ton + '톤'), m.maker, m.year && m.year + '년'].filter(Boolean).join(', ') || '모름' : m.id + (o ? ' (수리 나감)' : ''), o && !more] }), more: gone ? `폐기한 금형 ${gone}개는 뺐습니다.` : '', src: msrc };
  }
  if (!known) return unknown;

  // 기간 견주기
  const past = (a, b) => orders(D, a, b).filter(r => r.kind === '전조' && mine(r));
  if (/보다/.test(bare) && (w || /많|적|늘|줄|비교/.test(q)) && !qty.length) {
    let a = w, b = w2; const mon = x => ({ ...when(`${x.getFullYear()}년 ${x.getMonth() + 1}월`, now) });
    if (!b || b.bad) { a = w && /주/.test(w.text) ? when('이번 주', now) : mon(now); b = w || mon(plus(new Date(now.getFullYear(), now.getMonth(), 1), -1)) }
    if (a.from < b.from) [a, b] = [a, b]; const [n, o] = a.from > b.from ? [a, b] : [b, a], A = past(n.from, n.to), B = past(o.from, o.to);
    if (!A.length || !B.length) return { text: `${!A.length ? n.label : o.label} 형명별 자료가 없어서 견줄 수 없습니다.`, src: osrc };
    const diff = uniq([...A, ...B].map(r => r.model)).map(m => [m, sum(A.filter(r => r.model === m)) - sum(B.filter(r => r.model === m))]), less = /적|줄/.test(q), l = diff.filter(x => less ? x[1] < 0 : x[1] > 0).sort((x, y) => less ? x[1] - y[1] : y[1] - x[1]);
    return { text: `전조 합계는 ${o.label} ${c(sum(B))}, ${n.label} ${c(sum(A))}입니다. ${o.label}보다 ${n.label}에 ${less ? '적은' : '많은'} 형명은 ${l.length}가지입니다.`, ...cut(l.map(x => [x[0], `${c(Math.abs(x[1]))} ${less ? '적음' : '많음'}`])), src: `${osrc}${n.to >= today ? '. 아직 안 나간 계획도 들어 있습니다' : ''}` };
  }
  if (/제일|가장|순서/.test(q) && /재고|남/.test(q)) {
    const few = /적|없/.test(q), l = [...S].sort((x, y) => (left(x) - left(y)) * (few ? 1 : -1));
    if (l.length) return { text: `제일 ${few ? '적게' : '많이'} 남은 ${name ? name + ' ' : ''}전조는 ${l[0].label}이고, ${val(left(l[0]))}입니다.`.replace('부족입니다', '부족합니다').replace('남음입니다', '남았습니다'), ...cut(l.map(s => [s.label, val(left(s)), left(s) < 0])), src };
  }
  if (/(제일|가장|많이\s*나간|많이\s*나가|순위|순서)/.test(q) && !/부족|모자|만들/.test(q)) {
    const from = w ? w.from : now.getFullYear() + '-01-01', to = w ? w.to : today, a = past(from, to), l = group(a, r => r.model).map(([m, x]) => [m, sum(x)]).sort((x, y) => /적게/.test(q) ? x[1] - y[1] : y[1] - x[1]);
    return { text: l.length ? `${w ? w.label + '에' : '올해'} ${/적게/.test(q) ? '적게' : '많이'} 나가는 전조 순서입니다. 모두 ${c(sum(a))}입니다.` : `${w ? w.label : '올해'} 자료가 없습니다.`, ...cut(l.map(([m, v]) => [m, c(v)])), src: osrc };
  }
  // 몇 개 더 나가면 / 몇 개 있으면 되는지
  if (it && qty.length && !sort && /나가면|빠지면|발주|주문|가능|돼|되나|될까|충분/.test(bare)) {
    if (!S.length) return { text: `${name}의 전조 재고를 찾지 못했습니다.`, src };
    const l = S.map(s => [s.label, run(D, s, today, end, qty[0]).v]);
    return { text: S.length === 1 ? l[0][1] < 0 ? `${c(qty[0])}가 더 나가면 ${c(-l[0][1])} 모자랍니다.` : `${c(qty[0])}가 더 나가도 ${c(l[0][1])} 남습니다.` : `각각 ${c(qty[0])}씩 더 나갈 때입니다.`, ...cut(l.map(([a, v]) => [a, val(v), v < 0])), src: `${show(end)}까지의 확정과 임시 발주를 뺀 값. ${src}` };
  }
  const plan = /계획|임시|조립/.test(q), short = /부족|모자|떨어진|적게\s*남|적은|밑|아래|미만|이하/.test(q), low = short && qty.length ? qty[0] + (/이하/.test(q) ? 1 : 0) : LOW;
  if (end < today && (short || /만들/.test(q))) return { text: '지난 날짜로는 계산할 수 없습니다.' };
  const lost = sum(orders(D, today, end).filter(r => r.kind === '전조' && !D.stock.some(s => s.codes.includes(r.code)))), warn = lost && !it ? `금형을 모르는 발주 ${c(lost)}는 빼고 계산했습니다. ` : '';
  // 무엇부터, 얼마나 만들지 / 언제 떨어지는지
  if (/만들|생산해|찍어야|언제.*(떨어|바닥|모자|부족)|며칠|버티|버텨/.test(q)) {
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
    return { text: !l.length ? `${pre}남은수량이 ${c(low)}보다 적은 ${name ? name + ' ' : ''}전조가 없습니다.` : `${pre}남은수량이 ${c(low)}보다 적은 전조는 ${l.length}가지입니다.${minus ? ` 그중 ${minus}가지는 모자랍니다.` : ''}`, ...cut(l.map(([a, v]) => [a, val(v), v < 0])), src: (far ? warn : '') + src };
  }
  if (/코드/.test(q) && it) {
    const l = D.codes.flatMap(([j, n, h, ms]) => ms.filter(m => it.models.has(m[0])).map(m => [m[0], [j, m[1]].filter(Boolean).join(', ')]));
    return { text: l.length ? `${name} 코드입니다. 전조, 카바 순서입니다.` : `${name} 코드를 찾지 못했습니다.`, ...cut(l), src: '코드표' };
  }
  if (w || plan || /나가|나갈|나갔|발주|언제|출고|확정/.test(q)) {
    const from = w ? w.from : today, to = w ? w.to : '9999-12-31', inr = r => r.date >= from && r.date <= to, byDate = (x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0;
    // 확정만, 임시만 물으면 그 발주서만 본다. 임시만 볼 때는 확정이 나온 날의 임시도 보여 준다
    const pool = sort === '확정' ? D.firm.filter(inr).sort(byDate) : sort === '임시' ? D.plan.filter(inr).map(r => ({ ...r, t: '임시' })).sort(byDate) : orders(D, from, to);
    const a = pool.filter(r => mine(r) && (!kind || r.kind === kind)), lab = `${w ? w.label : '오늘부터'}${sort ? ` ${sort}` : ''}`, yr = w && !w.day && D.years[w.from.slice(0, 4)];
    if (!a.length) { const v = yr && !it ? w.from.slice(0, 7) === w.to.slice(0, 7) ? num(yr[+w.from.slice(5, 7) - 1]) : yr.reduce((x, y) => x + num(y), 0) : 0; const other = sort && orders(D, from, to).filter(r => mine(r) && r.t !== sort).length; if (other) return { text: `${lab} ${name ? name + ' ' : ''}발주는 없습니다. ${sort === '임시' ? '확정만 있습니다' : to < today ? '지난 날은 나간 기록만 있습니다' : '아직 임시만 있습니다'}.`, asks: [[sort === '임시' ? '확정 보기' : to < today ? '나간 기록 보기' : '임시 보기', `${w ? w.text : ''} ${it ? it.text.join(' ') : ''} ${sort === '확정' ? '임시' : '확정'} 발주`]], src: osrc }; return v ? { text: `${w.label} 전조는 모두 ${c(v)}입니다. 형명별 자료는 없습니다.`, src: '월별 합계' } : { text: `${lab} ${name ? name + ' ' : ''}발주가 없습니다.`, src: osrc } }
    // 확정이야 임시야?
    if (/확정/.test(q) && /임시|계획/.test(q) || /확정\s*(이|인|됐|된|났|나왔|맞)/.test(q)) {
      const f = a.filter(r => r.t === '확정'), p = a.filter(r => r.t === '임시'), ds = group(a, r => r.date);
      return { text: `${w ? w.label : '오늘부터'} ${name ? name + ' ' : ''}발주는 ${!p.length ? '모두 확정입니다' : !f.length ? '아직 임시입니다. 확정 발주서는 없습니다' : '확정과 임시가 섞여 있습니다'}.`, ...cut(ds.map(([d, x]) => [show(d), `${x[0].t}, ${pair(x)}`]), '일'), src: osrc };
    }
    // 되묻기: 확정과 임시를 나눠 보기, 요일만 적었을 때 다른 주 보기
    const asks = [], it1 = it ? it.text.join(' ') + ' ' : '', k1 = kind ? kind + ' ' : '';
    if (w && !/부터|까지/.test(q)) {
      const wd = w.text.match(/^\s*([월화수목금토일]요일)$/);
      if (wd) for (const p of ['지난주', '이번 주', '다음 주']) { const x = when(`${p} ${wd[1]}`, now); if (x.from !== w.from) asks.push([`${p} ${wd[1]}`, `${p} ${wd[1]} ${it1}${k1}${sort ? sort + ' ' : ''}발주`]) }
      if (!sort && D.firm.some(r => inr(r) && mine(r)) && D.plan.some(r => inr(r) && mine(r))) for (const s of ['확정', '임시']) asks.push([`${s}만`, `${w.text} ${it1}${k1}${s} 발주`]);
    }
    const t = ['확정', '임시'].map(k => [k, a.filter(r => r.t === k)]).filter(x => x[1].length).map(([k, x]) => `${(to < today && k === '임시') || sort ? '' : k + ' '}${['전조', '카바'].map(z => [z, sum(x.filter(r => r.kind === z))]).filter(z => z[1]).map(z => `${z[0]} ${c(z[1])}`).join(', ')}`).join(' / ');
    const byDay = it && !w?.day, tag = x => !sort && x.every(r => r.t === '임시') && to >= today ? ' (임시)' : '';
    const l = byDay ? group(a, r => r.date + '|' + r.model).map(([k, x]) => [`${show(k.slice(0, 10))} ${x[0].model}`, pair(x) + tag(x)]) : group(a, r => r.model).sort((x, y) => sum(y[1]) - sum(x[1])).map(([m, x]) => [m, pair(x) + tag(x)]);
    return { text: `${lab} ${name ? name + ' ' : ''}발주는 ${t}입니다.`, ...(w?.day ? { rows: l } : cut(l, byDay ? '줄' : '가지')), asks, src: sort === '확정' ? '확정 발주서' : sort === '임시' ? `임시 발주서${D.asof ? `, 조립계획서 ${show(D.asof)} 배포` : ''}` : osrc };
  }
  if (/재고|남|몇\s*개|수량|얼마|있어|있나/.test(q)) {
    if (kind === '카바') return { text: '카바는 재고 자료가 없습니다. 카바는 나갈 날짜와 수량만 알 수 있습니다.' };
    if (!it) return /전체|전부|모두|총/.test(q) ? { text: `전조는 ${S.length}가지, 남은수량은 모두 ${c(S.reduce((x, s) => x + left(s), 0))}입니다.`, src } : { text: '어떤 전조인지 형명을 같이 적어 주세요. 예: 280 전조 몇 개 남았어?' };
    if (!S.length) return { text: `${name}의 전조 재고를 찾지 못했습니다.`, src };
    if (S.length === 1) { const s = S[0], v = left(s); return { text: `${it.byModel ? `${name}에 쓰는 ` : ''}${s.label} 전조는 ${v < 0 ? c(-v) + ' 부족합니다' : c(v) + ' 남았습니다'}.`, rows: [['총수량', c(s.total)], ['나가는 수량', c(s.out)], ['남은수량', c(v), v < 0]], src } }
    return { text: `${name} 전조는 ${S.length}가지입니다. 남은수량입니다.`, ...cut(S.map(s => [s.label, val(left(s)), left(s) < 0])), src };
  }
  (ctx.keep || ctx).last = ctx.keep ? ctx.keep.last : null;
  if (it) { const n = it.text.join(' '); return { text: `${name}의 무엇이 궁금하세요?`, asks: [[`남은 재고`, `${n} 전조 몇 개 남았어?`], ['나갈 날짜', `${n} 언제 나가?`], ['금형', `${n} 금형은 뭐가 있어?`]] } }
  return { text: '그 질문은 아직 모르겠습니다. 이렇게 물어봐 주세요.', help: true };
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
#x{border:1.5px solid #6E9CCB;background:none;color:#fff;border-radius:6px;min-height:44px;padding:0 14px;font-weight:600}
#log{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:12px;overscroll-behavior:contain}
.me{align-self:flex-end;max-width:85%;background:#0F2F54;color:#fff;border-radius:10px;padding:8px 12px}
.a{align-self:stretch;background:#EEF2F6;border-radius:10px;padding:10px 14px}.a p{margin:0}.a .t{font-weight:600}
.k{margin-top:10px}dl{margin:8px 0 0}dl div{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid #CBD5DF}dd{margin:0;font-weight:700;text-align:right;flex:none;max-width:60%}.l dd{color:#B3131B}
.s{font-size:14px;color:#51606F;margin-top:8px!important}
#ex,.k{display:flex;flex-wrap:wrap;gap:8px}#ex button,.k button{border:1.5px solid #0F2F54;background:#fff;color:#0F2F54;border-radius:6px;min-height:44px;padding:6px 12px;text-align:left}
nav{display:flex;border-bottom:1px solid #D5DDE5}nav button{flex:1;min-height:44px;border:0;border-bottom:3px solid transparent;background:none;color:#51606F;font-weight:600}nav button[aria-selected=true]{color:#0F2F54;border-color:#0F2F54}nav button:focus-visible{outline-offset:-3px}
#j{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:12px;overscroll-behavior:contain}#j .a p+p{margin-top:4px}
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
  const t = [a.text, ...(a.rows || []).map(x => `${x[0]}: ${x[1]}`), a.more, a.note].filter(Boolean).join('\n').slice(0, 1000);
  try { fetch(LOG, { method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, body: JSON.stringify({ q, a: t, ok }) }).catch(() => {}) } catch {}
}
// 농담 탭. 새 농담은 맨 위에 한 줄 더한다: ['날짜', '물음', '답']
const JOKES = [
  ['2026-12-31', '지게차 배터리가 회식에 안 온 이유는?', '이미 방전돼서요.'],
];
const ASKS = ['부족한 거 뭐야?', '뭐부터 만들어야 해?', '이번 주 뭐 나가?', '280 금형은 뭐가 있어?', '280 금형 수리 가면 문제 있어?', '지난달보다 많이 나가는 건?'];
function mount(asks = ASKS) {
  const host = document.createElement('div'), r = host.attachShadow({ mode: 'open' });
  r.innerHTML = `<style>${CSS}</style><div class="w"><button id="bot" aria-label="챗봇 열기" aria-expanded="false">${BOT}<span>챗봇</span></button><section id="p" role="dialog" aria-label="챗봇" hidden><header>${BOT}<h2>챗봇</h2><button id="x">닫기</button></header><nav role="tablist"><button id="t1" role="tab" aria-selected="true" aria-controls="log">질문</button><button id="t2" role="tab" aria-selected="false" aria-controls="j">농담</button></nav><div id="log" role="log"></div><div id="j" role="tabpanel" aria-labelledby="t2" tabindex="0" hidden></div><form><input aria-label="질문" placeholder="예: 280 전조 몇 개 남았어?" autocomplete="off" maxlength="200" enterkeyhint="send"><button>보내기</button></form></section></div>`;
  document.body.append(host);
  const $ = s => r.querySelector(s), log = $('#log'), box = $('input');
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e };
  const ex = el('div'); ex.id = 'ex';
  for (const q of asks) { const b = el('button', '', q); b.type = 'button'; b.onclick = () => ask(q); ex.append(b) }
  const say = a => { const d = el('div', 'a'); d.append(el('p', 't', a.text));
    if (a.rows?.length) { const l = el('dl'); for (const [k, v, late] of a.rows) { const g = el('div', late ? 'l' : ''); g.append(el('dt', '', k), el('dd', '', v)); l.append(g) } d.append(l) }
    if (a.asks?.length) { const k = el('div', 'k'); for (const [t, x] of a.asks) { const b = el('button', '', t); b.type = 'button'; b.onclick = () => ask(x); k.append(b) } d.append(k) }
    for (const x of [a.more, a.note]) if (x) d.append(el('p', 's', x)); if (a.src) d.append(el('p', 's', a.src)); log.append(d); return d };
  let busy = false, M, Mt = 0; const ctx = { last: null };
  async function ask(q) {
    q = q.trim(); if (!q || busy) return; busy = true; box.value = '';
    ex.remove(); const me = el('div', 'me', q); log.append(me); const wait = say({ text: '찾는 중입니다.' }); log.scrollTop = log.scrollHeight;
    let a, bad = false; try {
      const { D, L } = __bot.data();
      if (L.s !== 'live') a = { text: L.s === 'wait' ? '재고와 발주서를 아직 불러오는 중입니다. 잠시 뒤에 다시 물어봐 주세요.' : '지금은 새 숫자를 받지 못하고 있습니다. 인터넷을 확인하고 새로 불러온 뒤에 물어봐 주세요.' };
      else { if (needMold(q) || (ctx.last && needMold(ctx.last.bare))) if (Date.now() - Mt > 60000) { M = await __bot.mold(); if (!M?.ok) throw 0; Mt = Date.now() } a = reply(q, shape(D, L, M), new Date, ctx) }
    } catch { bad = true; a = { text: '자료를 불러오지 못했습니다. 잠시 뒤에 다시 물어봐 주세요.' } }
    wait.remove(); say(a); note(q, a, !bad && !a.help && !/모르겠습니다/.test(a.text)); if (a.help) log.append(ex);
    log.scrollTop = me.offsetTop - log.offsetTop - 12; busy = false;
  }
  for (const [d, x, y] of JOKES) { const c = el('div', 'a'); c.append(el('p', 's', `${+d.slice(5, 7)}월 ${+d.slice(8)}일`), el('p', 't', x), el('p', '', y)); $('#j').append(c) }
  const tab = j => { $('#log').hidden = $('form').hidden = j; $('#j').hidden = !j; $('#t1').setAttribute('aria-selected', !j); $('#t2').setAttribute('aria-selected', j) };
  $('#t1').onclick = () => tab(false); $('#t2').onclick = () => tab(true);
  const toggle = on => { $('#p').hidden = !on; $('#bot').hidden = on; $('#bot').setAttribute('aria-expanded', on); if (!on) $('#bot').focus(); else if (matchMedia('(hover:hover)').matches) box.focus(); else $('#x').focus() };
  $('#bot').onclick = () => toggle(true); $('#x').onclick = () => toggle(false);
  $('#p').onkeydown = e => { if (e.key === 'Escape') toggle(false) };
  $('form').onsubmit = e => { e.preventDefault(); ask(box.value) };
  say({ text: '재고, 발주서, 조립계획, 금형을 물어보세요.' }); log.append(ex);
}
globalThis.Chatbot = { mount, shape, reply };
})();
