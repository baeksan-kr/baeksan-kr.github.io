// 챗봇: 화면 왼쪽 아래에 떠 있는 로봇. 정해진 종류의 질문에 자료의 숫자로만 답하고, 아무것도 고치지 않는다.
// 쓰는 법: Chatbot.mount(async () => 자료)
// 자료 = {asof:'읽은 시각', demo:가짜 자료인지,
//   stock:[{name,code,total,out}], out은 확정 발주서로 나가는 수량
//   firm/plan:[{date:'yyyy-mm-dd',name,kind:'전조'|'카바',qty}], molds:[{id,name,kind:'전조'|'카바'|'기타',makes:[형명],scrap}],
//   repairs:[{id:금형 번호,name,out,due}] 지금 나가 있는 것만}
(() => {
const LOW = 300, MAXROW = 8;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x };
const show = s => { const d = new Date(s + 'T00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})` };
const n = v => v.toLocaleString('ko-KR') + '개';
const left = s => s.total - s.out;
const add = (rows, key = 'qty') => rows.reduce((a, r) => a + r[key], 0);

// 질문에서 날짜를 찾는다. {from,to,label,rest:날짜를 뺀 글}, 없는 날짜면 {bad:true}
function when(q, now) {
  const cut = (re, from, to, label) => ({ from: iso(from), to: iso(to), label, rest: q.replace(re, ' ') });
  let m = q.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일|(?<![\d-])(\d{1,2})\/(\d{1,2})(?!\d)/);
  if (m) {
    const mo = +(m[1] || m[3]), da = +(m[2] || m[4]);
    const c = [-1, 0, 1].map(y => new Date(now.getFullYear() + y, mo - 1, da)).filter(d => d.getMonth() === mo - 1 && d.getDate() === da);
    if (!c.length) return { bad: true };
    const d = c.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
    return cut(m[0], d, d, show(iso(d)));
  }
  for (const [re, k] of [[/모레/, 2], [/내일/, 1], [/오늘/, 0]]) if (re.test(q)) { const d = plus(now, k); return cut(re, d, d, show(iso(d))) }
  m = q.match(/(이번|다음)\s*주/);
  if (m) { const mon = plus(now, -((now.getDay() + 6) % 7) + (m[1] === '다음' ? 7 : 0)); return cut(m[0], mon, plus(mon, 6), m[1] + ' 주') }
  return null;
}
// 질문에서 형명을 찾는다. 280처럼 숫자만 적어도 된다. {asked:적은 글, hits:맞는 재고, is:형명이 맞는지}
function items(q, D) {
  const t = q.toUpperCase().match(/MCV\d{5}|[A-Z]*\d{2,4}(?:-\d{2,4})?/g) || [];
  if (!t.length) return null;
  const is = v => t.some(x => { const a = v.toUpperCase(), h = a.split('-')[0]; return a === x || h === x || h.replace(/^[A-Z]+|[A-Z]+$/g, '') === x });
  return { asked: t.join(', '), hits: D.stock.filter(s => t.includes(s.code) || is(s.name)), is };
}
const list = (rows, more = '개 더 있습니다.') => ({ rows: rows.slice(0, MAXROW), more: rows.length > MAXROW ? `${rows.length - MAXROW}${more}` : '' });

function answer(q, D, now = new Date()) {
  const stockSrc = `전조 재고판, ${D.asof} 기준`;
  if (/고쳐|바꿔|더해|빼\s*줘|입력|추가|지워|저장/.test(q)) return { text: '챗봇은 보여 주기만 하고 숫자는 고치지 않습니다. 고칠 때는 전조 재고나 발주서 화면에서 해 주세요.' };
  const w = when(q, now);
  if (w?.bad) return { text: '없는 날짜입니다. 날짜를 다시 확인해 주세요.' };
  let rest = w ? w.rest : q, low = LOW;
  const lm = rest.match(/(\d+)\s*개\s*(밑|아래|미만|이하|보다|도\s*안)/);
  if (lm) { low = +lm[1] + (lm[2] === '이하' ? 1 : 0); rest = rest.replace(lm[0], ' ') }
  rest = rest.replace(/\d+\s*(개|월|일)/g, ' ');
  const it = items(rest, D), only = r => !it || it.hits.some(h => h.name === r.name);
  // 금형 목록: 수리 이야기가 없으면 맞는 금형을 줄이지 않고 전부 보여 준다
  const mine = m => !it || m.makes.some(it.is) || (m.name.toUpperCase().match(/[A-Z0-9-]+/g) || []).some(it.is) || it.hits.some(h => m.makes.includes(h.name));
  if (/금형/.test(q) && !/수리|돌아/.test(q)) {
    const kind = (q.match(/전조|카바|기타/) || [''])[0], old = /폐기/.test(q);
    const all = D.molds.filter(m => mine(m) && (!kind || m.kind === kind)), a = all.filter(m => !!m.scrap === old), gone = all.length - a.length;
    const what = [it?.asked, kind, old && '폐기한'].filter(Boolean).join(' '), src = `금형 정보, ${D.asof} 기준`;
    const tail = !old && gone ? `폐기한 금형 ${gone}개는 뺐습니다.` : '';
    if (!a.length) return { text: `${what ? what + ' ' : ''}금형을 찾지 못했습니다.`, more: tail, src };
    return { text: `${what ? what + ' ' : ''}금형은 ${a.length}개입니다.`, rows: a.map(m => { const out = D.repairs.some(r => r.id === m.id); const nm = m.makes.join(' + ') || m.name; return [nm.includes(m.kind) ? nm : `${nm} ${m.kind}`, m.id + (out ? ' (수리 나감)' : ''), out] }), more: tail, src };
  }
  if (it && !it.hits.length && !/수리/.test(q)) return { text: `'${it.asked}'에 맞는 전조를 찾지 못했습니다. 형명을 다시 확인해 주세요.` };
  const short = lm || /부족|모자|떨어|적게|적은/.test(q);

  if (/수리|금형/.test(q)) {
    const byId = new Map(D.molds.map(m => [m.id, m]));
    const r = D.repairs.filter(r => mine(byId.get(r.id) || { name: r.name, makes: [] }));
    if (!r.length) return { text: it ? `${it.asked} 금형은 수리 나가 있지 않습니다.` : '수리 나간 금형이 없습니다.', src: `금형 정보, ${D.asof} 기준` };
    const l = list(r.map(r => { const late = r.due && r.due < iso(now); return [r.name, r.due ? `${show(r.due)} ${late ? '예정, 지남' : '돌아올 예정'}` : '돌아올 날 모름', late] }));
    return { text: `수리 나간 금형은 ${r.length}개입니다.`, ...l, src: `금형 정보, ${D.asof} 기준` };
  }
  // 재고와 조립계획을 견준다. 확정 발주서가 있는 날은 나가는 수량에 이미 들어 있어서 계획을 또 빼지 않는다
  if (short && (w || /계획|임시|조립/.test(q))) {
    const days = new Set(D.firm.map(r => r.date)), end = w ? w.to : D.plan.map(r => r.date).sort().pop(), today = iso(now);
    if (!end || end < today) return { text: '지난 날짜나 계획이 없는 날은 계산할 수 없습니다.' };
    const p = D.plan.filter(r => r.kind === '전조' && r.date >= today && r.date <= end && !days.has(r.date));
    const a = D.stock.filter(only).map(s => ({ s, v: left(s) - add(p.filter(r => r.name === s.name)) })).filter(x => x.v < low).sort((a, b) => a.v - b.v);
    const minus = a.filter(x => x.v < 0).length;
    return { text: !a.length ? `${show(end)}까지 계획대로 나가도 ${n(low)}보다 적어지는 전조가 없습니다.` : minus ? `${show(end)}까지 계획대로 나가면 모자라는 전조가 ${minus}가지 있습니다.` : `${show(end)}까지 모자라는 전조는 없지만, ${n(low)}보다 적게 남는 것이 있습니다.`,
      ...list(a.map(({ s, v }) => [s.name, v < 0 ? `${n(-v)} 부족` : `${n(v)} 남음`, v < 0]), '가지 더 있습니다.'), src: `남은수량에서 조립계획을 뺀 값. ${stockSrc}` };
  }
  if (short) {
    const a = D.stock.filter(only).filter(s => left(s) < low).sort((a, b) => left(a) - left(b));
    return { text: a.length ? `남은수량이 ${n(low)}보다 적은 전조는 ${a.length}가지입니다.` : `남은수량이 ${n(low)}보다 적은 전조가 없습니다.`,
      ...list(a.map(s => [s.name, left(s) < 0 ? `${n(-left(s))} 부족` : `${n(left(s))} 남음`, left(s) < 0]), '가지 더 있습니다.'), src: stockSrc };
  }
  if (w || /나가|나갈|발주|계획|언제/.test(q)) {
    const from = w ? w.from : iso(now), kind = /카바/.test(q) ? '카바' : /전조/.test(q) ? '전조' : '';
    const pick = a => a.filter(r => r.date >= from && (!w || r.date <= w.to) && (!kind || r.kind === kind) && only(r));
    const f = pick(D.firm), days = new Set(D.firm.map(r => r.date)), p = pick(D.plan).filter(r => !days.has(r.date));
    const label = w ? w.label : '오늘부터', what = it ? it.hits.map(h => h.name).join(', ') + ' ' : '';
    if (!f.length && !p.length) return { text: `${label} ${what}나갈 것이 없습니다.`, src: '확정 발주서와 임시 발주서' };
    const one = w && w.from === w.to, row = (r, t) => [`${one ? '' : show(r.date) + ' '}${r.name} ${r.kind}`, n(r.qty) + (t ? ' (임시)' : '')];
    const all = [...f.map(r => [r, 0]), ...p.map(r => [r, 1])].sort((a, b) => a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : 0);
    return { text: `${label} ${what}나갈 것은 ${[['확정', f], ['임시', p]].filter(([, a]) => a.length).map(([t, a]) => t + ' ' + ['전조', '카바'].map(k => [k, add(a.filter(r => r.kind === k))]).filter(x => x[1]).map(([k, v]) => `${k} ${n(v)}`).join(', ')).join(', ')}입니다.`, ...list(all.map(([r, t]) => row(r, t)), '줄 더 있습니다.'), src: '확정 발주서와 임시 발주서' };
  }
  if (it) {
    if (it.hits.length === 1) { const s = it.hits[0]; return { text: left(s) < 0 ? `${s.name} 전조는 ${n(-left(s))} 부족합니다.` : `${s.name} 전조는 ${n(left(s))} 남았습니다.`, rows: [['총수량', n(s.total)], ['나가는 수량', n(s.out)], ['남은수량', left(s).toLocaleString('ko-KR') + '개', left(s) < 0]], src: stockSrc } }
    return { text: `${it.asked} 전조는 ${it.hits.length}가지입니다. 남은수량입니다.`, ...list(it.hits.map(s => [s.name, left(s) < 0 ? `${n(-left(s))} 부족` : n(left(s)), left(s) < 0]), '가지 더 있습니다.'), src: stockSrc };
  }
  if (/재고|남은|남았/.test(q)) return { text: '어떤 전조인지 형명을 같이 적어 주세요. 예: 280 전조 몇 개 남았어?' };
  return { text: '그 질문은 아직 모르겠습니다. 재고, 부족한 것, 나갈 것, 금형을 물어봐 주세요.', help: true };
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
dl{margin:8px 0 0}dl div{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid #CBD5DF}dd{margin:0;font-weight:700;text-align:right;flex:none;max-width:60%}.l dd{color:#B3131B}
.s{font-size:14px;color:#51606F;margin-top:8px!important}
#ex{display:flex;flex-wrap:wrap;gap:8px}#ex button{border:1.5px solid #0F2F54;background:#fff;color:#0F2F54;border-radius:6px;min-height:44px;padding:6px 12px;text-align:left}
form{display:flex;gap:8px;padding:10px;border-top:1px solid #D5DDE5}input{flex:1;min-height:48px;border:1.5px solid #7C8A99;border-radius:6px;padding:0 12px;background:#fff}input::placeholder{color:#51606F}
form button{border:0;border-radius:6px;background:#0F2F54;color:#fff;font-weight:700;padding:0 16px}
@media(max-width:480px){.w{left:12px}#bot{width:72px}#bot svg{width:60px}#bot span{font-size:14px;padding:6px 10px}#p{width:calc(100vw - 24px)}}`;

function mount(get, asks) {
  const host = document.createElement('div'), r = host.attachShadow({ mode: 'open' });
  r.innerHTML = `<style>${CSS}</style><div class="w"><button id="bot" aria-label="챗봇 열기" aria-expanded="false">${BOT}<span>챗봇</span></button><section id="p" role="dialog" aria-label="챗봇" hidden><header>${BOT}<h2>챗봇</h2><button id="x">닫기</button></header><div id="log" role="log"></div><form><input aria-label="질문" placeholder="예: 280 전조 몇 개 남았어?" autocomplete="off" maxlength="200" enterkeyhint="send"><button>보내기</button></form></section></div>`;
  document.body.append(host);
  const $ = s => r.querySelector(s), log = $('#log'), box = $('input');
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e };
  const ex = el('div'); ex.id = 'ex';
  for (const q of asks) { const b = el('button', '', q); b.type = 'button'; b.onclick = () => ask(q); ex.append(b) }
  const say = a => { const d = el('div', 'a'); d.append(el('p', 't', a.text));
    if (a.rows?.length) { const l = el('dl'); for (const [k, v, late] of a.rows) { const g = el('div', late ? 'l' : ''); g.append(el('dt', '', k), el('dd', '', v)); l.append(g) } d.append(l) }
    if (a.more) d.append(el('p', 's', a.more)); if (a.src) d.append(el('p', 's', a.src)); log.append(d); return d };
  let busy = false;
  async function ask(q) {
    q = q.trim(); if (!q || busy) return; busy = true; box.value = '';
    ex.remove(); const me = el('div', 'me', q); log.append(me); const wait = say({ text: '찾는 중입니다.' }); log.scrollTop = log.scrollHeight;
    let a; try { const D = await get(); a = answer(q, D); if (D.demo && a.src) a.src = '가짜 숫자입니다. ' + a.src } catch { a = { text: '자료를 불러오지 못했습니다. 잠시 뒤에 다시 물어봐 주세요.' } }
    wait.remove(); say(a); if (a.help) log.append(ex);
    log.scrollTop = me.offsetTop - log.offsetTop - 12; busy = false;
  }
  const toggle = on => { $('#p').hidden = !on; $('#bot').hidden = on; $('#bot').setAttribute('aria-expanded', on); if (!on) $('#bot').focus(); else if (matchMedia('(hover:hover)').matches) box.focus(); else $('#x').focus() };
  $('#bot').onclick = () => toggle(true); $('#x').onclick = () => toggle(false);
  $('#p').onkeydown = e => { if (e.key === 'Escape') toggle(false) };
  $('form').onsubmit = e => { e.preventDefault(); ask(box.value) };
  say({ text: '재고, 발주서, 조립계획, 금형을 물어보세요.' }); log.append(ex);
}
globalThis.Chatbot = { mount, answer };
})();
