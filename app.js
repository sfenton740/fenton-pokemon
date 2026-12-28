/* Fenton Family Pokémon Cards - static single-page app. Data comes from data.json (built by build_data.py). */
(() => {
'use strict';
let D = null;
const $app = document.getElementById('app'), $modal = document.getElementById('modal');
const $title = document.getElementById('title'), $back = document.getElementById('back');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => v == null ? '—' : '$' + Number(v).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const money0 = v => v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US');
const pct = v => v == null ? '' : (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
const TR = {up: '➕', down: '➖', same: '⏸️', new: '🆕'};
const TRW = {up: 'Going up', down: 'Going down', same: 'About the same', new: 'New card'};
const VERD = {gem: '💎 Worth it', maybe: '🤔 Maybe', no: '❌ Not worth it'};

/* Lazy chunks: price history, master binder layouts, and Game Time code load only when needed. */
let PH = null, phPromise = null;
const masterCache = Object.create(null);
const masterPromises = Object.create(null);
let gamesPromise = null;
const GAME_ROUTES = new Set(['games', 'music', 'trainer', 'collection', 'leaderboard', 'tcg', 'trivia', 'math', 'memory', 'who']);
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src; el.async = false;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('Could not load ' + src));
    document.body.appendChild(el);
  });
}
function loadStyle(href) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`link[data-lazy="${href}"]`)) return resolve();
    const el = document.createElement('link');
    el.rel = 'stylesheet'; el.href = href; el.dataset.lazy = href;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('Could not load ' + href));
    document.head.appendChild(el);
  });
}
function loadGames() {
  if (window.FentonGames && window.FentonTCG && window.FentonTrivia && window.FentonMath) return Promise.resolve();
  if (!gamesPromise) {
    gamesPromise = Promise.all([loadStyle('games.css'), loadStyle('math.css')])
      .then(() => loadScript('games.js'))
      .then(() => Promise.all(['tcg.js', 'trivia.js', 'math.js'].map(loadScript)))
      .catch(err => { gamesPromise = null; throw err; });
  }
  return gamesPromise;
}

let analyticsPromise = null;
function loadAnalytics() {
  if (window.FentonAnalytics) return Promise.resolve(window.FentonAnalytics);
  if (!analyticsPromise) {
    analyticsPromise = loadStyle('analytics.css').then(() => loadScript('analytics.js')).then(() => window.FentonAnalytics)
      .catch(err => { analyticsPromise = null; throw err; });
  }
  return analyticsPromise;
}

function loadPriceHistory() {
  if (PH) return Promise.resolve(PH);
  if (!phPromise) {
    phPromise = fetch('price_history.json', {cache: 'no-cache'}).then(r => {
      if (!r.ok) throw new Error('price history');
      return r.json();
    }).then(j => { PH = j; return PH; }).catch(err => { phPromise = null; throw err; });
  }
  return phPromise;
}
function expandMaster(M) {
  if (!M || !M.compact) return M;
  const img200 = pid => `https://tcgplayer-cdn.tcgplayer.com/product/${pid}_200w.jpg`;
  const img400 = pid => `https://tcgplayer-cdn.tcgplayer.com/product/${pid}_400w.jpg`;
  const prod = pid => `https://www.tcgplayer.com/product/${pid}`;
  for (const pg of M.pages || []) {
    for (const s of pg) {
      if (!s || !s.pid) continue;
      if (!s.img) s.img = img200(s.pid);
      if (!s.big) s.big = img400(s.pid);
      if (!s.url) s.url = prod(s.pid);
    }
  }
  for (const o of M.owned || []) {
    if (o && o.pid && !o.img) o.img = img200(o.pid);
  }
  return M;
}
function masterSummary(slug) {
  return (D.masters || []).find(m => m && (m.slug === slug || m.guide === slug || m.key === slug)) || null;
}
function loadMaster(slug) {
  const sum = masterSummary(slug);
  if (!sum) return Promise.resolve(null);
  if (masterCache[sum.key]) return Promise.resolve(masterCache[sum.key]);
  if (!masterPromises[sum.key]) {
    masterPromises[sum.key] = fetch(sum.file, {cache: 'no-cache'}).then(r => {
      if (!r.ok) throw new Error(sum.file);
      return r.json();
    }).then(M => { masterCache[sum.key] = expandMaster(M); return masterCache[sum.key]; })
      .catch(err => { masterPromises[sum.key] = null; throw err; });
  }
  return masterPromises[sum.key];
}

const card = id => D.cards[id];
const fmtDate = s => { if (!s) return ''; const d = new Date(s + 'T12:00:00'); return d.toLocaleDateString('en-US', {month: 'short', day: 'numeric'}); };
const IMG = (c, cls = '') => c && c.img
  ? `<img class="${cls}" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(c.img)}" alt="${esc(c.name)}" onerror="this.outerHTML='<div class=&quot;noimg ${cls}&quot;>🃏</div>'">`
  : `<div class="noimg ${cls}">🃏</div>`;

function cell(id, opt = {}) {
  if (!id) return `<div class="cell empty" aria-hidden="true"></div>`;
  const c = card(id); if (!c) return `<div class="cell empty"></div>`;
  const miss = opt.have === false || (opt.have == null && c.qty === 0);
  const n = opt.count;   // copies in this spot (grouped views like 30th Bulk)
  const badge = miss ? `<span class="badge need" title="We need this one">?</span>` : (n ? '' : (opt.showQty && c.qty > 1 ? `<span class="badge">×${c.qty}</span>` : ''));
  const tr = opt.trend && !miss && c.trend !== 'same' && c.trend !== 'new' ? `<span class="tr">${TR[c.trend]}</span>` : '';
  const pic = n ? `<div class="picwrap">${IMG(c)}${n > 1 ? `<span class="count" aria-label="${n} copies">×${n}</span>` : ''}</div>` : IMG(c);
  const tot = n ? `<div class="tot">${n > 1 ? `all ${n}: ${money(c.price * n)}` : 'just 1'}</div>` : '';
  return `<button class="cell${miss ? ' miss' : ''}${n ? ' grouped' : ''}" data-card="${esc(id)}" aria-label="${esc(c.name)}${n > 1 ? `, ${n} copies` : ''}">${badge}${tr}${pic}
    <div class="cap">${esc(c.name)}</div><div class="pr">${opt.price === false ? '' : money(c.price)}${n > 1 ? '<span class="ea"> each</span>' : ''}</div>${tot}</button>`;
}
function row(id, right, extra = '', rank = '') {
  const c = card(id);
  return `<button class="row" data-card="${esc(id)}">${rank ? `<span class="rank">${rank}</span>` : ''}${IMG(c)}
    <div class="mid"><div class="nm">${esc(c.name)}</div><div class="sm">${esc(c.set)} · #${esc(c.num)}</div>${extra}</div>
    <div class="rt">${right}</div></button>`;
}

function updateBottomNav(route) {
  const nav = document.getElementById('bottomNav');
  if (!nav) return;
  const cards = new Set(['cards','binder','sets','set','wish','guides','guide','opened','prismatic','delta-reign','pitch-black','ascended-heroes','30th-celebration','compare']);
  const value = new Set(['value','movers','grading','top']);
  const games = new Set(['games','music','trainer','collection','leaderboard','tcg','trivia','math']);
  let tab = 'home';
  if (!route) tab = 'home';
  else if (route === 'search') tab = 'search';
  else if (games.has(route)) tab = 'games';
  else if (value.has(route)) tab = 'value';
  else if (cards.has(route) || masterSummary(route)) tab = 'cards';
  else if (route === 'card') tab = 'search';
  nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
}
function speakText(text) {
  if (!('speechSynthesis' in window) || !text) return false;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    speechSynthesis.speak(u);
    return true;
  } catch (e) { return false; }
}
function ownedLine(c) {
  if (!c.qty) return 'We are still looking for this one!';
  const copies = c.qty === 1 ? '1 copy' : `${c.qty} copies`;
  const where = (c.where && c.where[0]) ? ` in ${c.where[0].replace(/ · /g, ', ')}` : '';
  return `We have ${copies}${where}!`;
}
function pictureFor(name) {
  const list = Object.values(D.cards).filter(c => c.name === name || c.name.startsWith(name + ' '));
  const owned = list.filter(c => c.qty > 0 && c.img);
  const pick = (owned[0] || list.find(c => c.img) || {});
  return pick.img || '';
}
const FILTER_KEY = 'fentonSearchFilters';
function loadFilters() {
  try { return JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function saveFilters(f) { try { localStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch (e) {} }
function activeFilterCount(f) {
  return ['set','rarity','binder','dupes','wish'].filter(k => f && f[k]).length;
}
function cardBinderNames(c) {
  return (c.where || []).map(w => String(w).split(' · ')[0]);
}

function setTitle(t, back = true) { $title.textContent = t; $back.hidden = !back; document.title = t + ' · Our Pokémon'; }

/* ---------- pages ---------- */
function home() {
  setTitle('Our Pokémon', false);
  const t = D.totals, ms = masterStats(), pts1m = sliceHist(D.history, 30), TR = window.Trainer;
  const pics = ['me55-23', 'me55-9', 'me55-116', 'me55-63'].map(id => `<img src="games/art/${id}.jpg" alt="" draggable="false" loading="lazy" decoding="async">`).join('');
  $app.innerHTML = `
  <div class="h-top">
    <a class="h-val" href="#/value"><span class="lbl">💰 Our cards are worth</span><span class="big">${money(t.value)}</span><span id="homeChg">${chgHtml(pts1m, true)}</span></a>
    ${ms ? `<a class="h-master" href="#/sets"><span class="mtop"><span>⭐ 30th Master Set</span><b>${ms.pc}%</b></span>
      <span class="bar big"><span style="width:${Math.max(2, ms.pc)}%"></span></span><span class="msub">${ms.have} of ${ms.size}${ms.have >= ms.size ? ' · 🎉 complete!' : ` · ${ms.size - ms.have} to go`}</span></a>` : ''}
  </div>
  ${TR ? TR.homeHTML() : ''}
  <div class="home-kpis" aria-label="Collection snapshot">
    <a href="#/value"><span>🕙 30-day change</span><b>${(t.value - t.value_30d) >= 0 ? '+' : '−'}${money(Math.abs(t.value - t.value_30d))}</b></a>
    <a href="#/30th-celebration/1"><span>⭐ 30th Master Set</span><b>${ms ? `${ms.have}/${ms.size}` : ''}</b></a>
    <a href="#/binder/1/1"><span>👯 Extras</span><b>${money(t.extras_value)}</b></a>
    <a href="#/wish"><span>🛒 Wishlist left</span><b>${t.wish_count} · ${money(t.wish_cost)}</b></a>
  </div>
  <div class="h-tiles">
    <a class="h-tile games" href="#/games"><span class="h-ico">🎮</span><span class="h-txt"><b>Games</b><span>Memory · Who's That · Card School · Trivia · Math</span></span><span class="h-pics" aria-hidden="true">${pics}</span></a>
    <a class="h-tile cards" href="#/cards"><span class="h-ico">📒</span><span class="h-txt"><b>Our Cards</b><span>${t.cards} cards · binders</span></span></a>
    <a class="h-tile value" href="#/value"><span class="h-ico">📈</span><span class="h-txt"><b>Value</b><span>chart · up &amp; down</span></span></a>
    <a class="h-tile music" href="#/music"><span class="h-ico">🎵</span><span class="h-txt"><b>Music</b><span>songs · talking</span></span></a>
    <a class="h-tile board" href="#/leaderboard"><span class="h-ico">🏆</span><span class="h-txt"><b>Leaderboard</b><span>levels · badges</span></span></a>
  </div>
  <p class="foot">Prices: ${esc(D.prices_note)}, ${esc(fmtDate(D.prices_asof))}.</p>`;
}
function masterStats() {
  const parts = ['30th Celebration', 'Classic Collection'].map(n => D.sets.find(s => s.name === n)).filter(Boolean);
  if (!parts.length) return null;
  const have = parts.reduce((a, s) => a + s.have, 0), size = parts.reduce((a, s) => a + s.size, 0);
  return {have, size, pc: Math.round(100 * have / size)};
}
function cardsPage() {
  setTitle('📒 Our Cards');
  const t = D.totals, mi = D.sets.findIndex(s => s.name === '30th Celebration'), main = D.sets[mi], cc = D.sets.find(s => s.name === 'Classic Collection');
  const cls = ['red', 'blue', 'yellow', 'green'];
  const masters = allMasters();
  const tileCls = ['yellow', 'blue', 'red', 'green'];
  const masterTiles = masters.map((m, i) => `<a class="tile ${tileCls[i % 4]}" href="#/${esc(m.slug)}/1"><span class="em">${m.emoji || '📒'}</span>${esc(m.name)}<span class="sub">Master set · ${m.have} of ${m.total} · see where each card goes</span></a>`).join('');
  $app.innerHTML = `${masters.length ? `<h2>🌈 Official master binders</h2><div class="tiles big">${masterTiles}</div>` : ''}
  <h2>📚 Binders</h2>
  <div class="tiles big">${D.binders.map((b, i) => `<a class="tile ${cls[i % 4]}" href="#/binder/${i}/1"><span class="em">${b.emoji}</span>${esc(b.name.replace(' (new pulls)', ''))}<span class="sub">${b.cards} cards</span></a>`).join('')}</div>
  ${mi >= 0 ? `<h2>✅ 30th Celebration</h2><div class="tiles">
    <a class="tile green" href="#/set/${mi}/have"><span class="em">✅</span>We have<span class="sub">${main.have} cards</span></a>
    <a class="tile" href="#/set/${mi}/need"><span class="em">❔</span>We need<span class="sub">${main.size - main.have} to find</span></a></div>` : ''}
  <h2>🔎 More</h2><div class="tiles">
    <a class="tile green" href="#/guides"><span class="em">📖</span>Set Guides<span class="sub">what to look for</span></a>
    <a class="tile" href="#/sets"><span class="em">✅</span>Checklists<span class="sub">${main ? `${main.have}/${main.size}` : ''}${cc ? ` · ${cc.have}/${cc.size}` : ''}</span></a>
    <a class="tile yellow" href="#/wish"><span class="em">🛒</span>Wishlist<span class="sub">${t.wish_count} to find</span></a>
    <a class="tile blue" href="#/search"><span class="em">🔍</span>Find a card<span class="sub">search by name</span></a>
    <a class="tile red" href="#/opened"><span class="em">📦</span>Opened<span class="sub">${t.packs} packs</span></a></div>`;
  $app.insertAdjacentHTML('afterbegin', `<div class="chip-row" aria-label="Quick filters">
    <a class="chip" href="#/search" data-go="set">Set</a><a class="chip" href="#/search" data-go="rarity">Rarity</a><a class="chip" href="#/search" data-go="binder">Binder</a>
    <a class="chip" href="#/search" data-go="dupes">Duplicates</a><a class="chip" href="#/search" data-go="wish">Wishlist</a></div>`);
  $app.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', () => {
    const f = loadFilters();
    const go = a.dataset.go;
    if (go === 'dupes' || go === 'wish') f[go] = true;
    else f.open = go;
    saveFilters(f);
  }));
  loadAnalytics().then(A => A && A.mountBinders(D)).catch(() => {});
}
function musicPage() {
  setTitle('🎵 Music');
  const K = window.FentonGames && window.FentonGames.kit; if (!K) return home();
  $app.innerHTML = `<div class="fg-page"><h2>🎵 Music</h2>${K.musicHTML()}<h2>💬 Talking</h2>${K.talkHTML()}</div>`;
  K.bindMusic($app); K.bindTalk($app);
}

function masterBox() {
  // 30th Master Set = main 30th Celebration + Classic Collection, computed from the set lists
  const parts = ['30th Celebration', 'Classic Collection'].map(n => D.sets.findIndex(s => s.name === n)).filter(i => i >= 0)
    .map(i => ({i, s: D.sets[i], short: D.sets[i].name === '30th Celebration' ? 'Main set' : 'Classic Collection'}));
  if (!parts.length) return '';
  const have = parts.reduce((a, p) => a + p.s.have, 0), size = parts.reduce((a, p) => a + p.s.size, 0);
  const cost = parts.reduce((a, p) => a + (p.s.to_finish || 0), 0), pc = Math.round(100 * have / size);
  const bar = (h, n) => `<div class="bar"><div style="width:${Math.max(2, Math.round(100 * h / n))}%"></div></div>`;
  return `<a class="box master" href="#/sets">
    <div class="mtop"><span>⭐ 30th Master Set</span><span>${have}/${size}</span></div>
    <div class="bar big">${''}<div style="width:${Math.max(2, pc)}%"></div><span>${pc}%</span></div>
    <div class="msub">${have >= size ? '🎉 We did it! Master Set complete!' : `Only ${size - have} to go! · about ${money0(cost)} to finish`}</div>
    ${parts.map(p => `<div class="mpart"><div class="mrow"><span>${p.short}</span><span>${p.s.have}/${p.s.size} · ${Math.round(100 * p.s.have / p.s.size)}%</span></div>${bar(p.s.have, p.s.size)}</div>`).join('')}
  </a>`;
}

/* ---------- stock ticker charts ---------- */
const RANGES = [
  {id: '1M', days: 30, label: '1M'},
  {id: '6M', days: 182, label: '6M'},
  {id: 'LT', days: 99999, label: 'Lifetime'}
];
function sliceHist(hist, days) {
  if (!hist || hist.length < 2) return hist || [];
  if (days >= 99999) return hist;
  const end = hist[hist.length - 1][0];
  const cut = new Date(end + 'T12:00:00'); cut.setDate(cut.getDate() - days);
  const cutIso = cut.toISOString().slice(0, 10);
  let pts = hist.filter(h => h[0] >= cutIso);
  if (pts.length < 2) pts = hist.slice(-2);
  return pts;
}
function cardHist(id) {
  const src = PH || D;
  const arr = (src.ph && src.ph[id]) || [], dates = (src.dates && src.dates.length ? src.dates : D.dates) || [];
  const out = [];
  for (let i = 0; i < dates.length; i++) if (arr[i] != null) out.push([dates[i], arr[i]]);
  return out;
}
function chgHtml(pts, big) {
  if (!pts || pts.length < 2) return '';
  const a = pts[0][1], b = pts[pts.length - 1][1], ch = b - a, p = a ? ch / a : 0;
  const up = ch > 0, down = ch < 0, cls = up ? 'up' : down ? 'down' : 'flat';
  const arrow = up ? '▲' : down ? '▼' : '●';
  const sign = up ? '+' : down ? '−' : '';
  return `<div class="ticker-chg ${cls}" ${big ? '' : ''}>${arrow} ${sign}${money(Math.abs(ch))} (${sign}${Math.abs(Math.round(p * 1000) / 10)}%)</div>`;
}
function tickerSvg(pts, opts = {}) {
  if (!pts || pts.length < 2) return '<div class="muted" style="text-align:center;padding:20px;font-weight:800">Not enough history yet</div>';
  const W = opts.w || 360, H = opts.h || 160, P = opts.pad || 12, bot = 22;
  const vals = pts.map(h => h[1]), mn = Math.min(...vals), mx = Math.max(...vals), rg = (mx - mn) || 1;
  const up = vals[vals.length - 1] >= vals[0];
  const col = up ? '#22c55e' : '#ef4444';
  const fill = up ? 'rgba(34,197,94,.28)' : 'rgba(239,68,68,.28)';
  const x = i => P + i * (W - 2 * P) / Math.max(1, pts.length - 1);
  const y = v => P + (H - 2 * P) * (1 - (v - mn) / rg);
  const line = pts.map((h, i) => `${x(i).toFixed(1)},${y(h[1]).toFixed(1)}`).join(' ');
  const area = `${P},${H - P} ${line} ${W - P},${H - P}`;
  const lastX = x(pts.length - 1), lastY = y(vals[vals.length - 1]);
  // hit circles (invisible) + vertical guide + tip handled by JS
  const hits = pts.map((h, i) => `<circle class="hit" data-i="${i}" cx="${x(i).toFixed(1)}" cy="${y(h[1]).toFixed(1)}" r="14" fill="transparent"/>`).join('');
  return `<svg class="ticker-svg" viewBox="0 0 ${W} ${H + bot}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Price chart">
    <defs><linearGradient id="tg${opts.gid || 'g'}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${col}" stop-opacity=".45"/><stop offset="100%" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <polygon points="${area}" fill="url(#tg${opts.gid || 'g'})"/>
    <polyline points="${line}" fill="none" stroke="${col}" stroke-width="${opts.thick || 3.5}" stroke-linejoin="round" stroke-linecap="round"/>
    <line class="guide" x1="${lastX}" y1="${P}" x2="${lastX}" y2="${H - P}" stroke="${col}" stroke-width="1.5" stroke-dasharray="3 3" opacity=".5"/>
    <circle class="dot" cx="${lastX}" cy="${lastY}" r="6" fill="${col}" stroke="#fff" stroke-width="2.5"/>
    <text x="${P}" y="${H + 16}" font-size="12" font-weight="800" fill="#9ab">${fmtDate(pts[0][0])}</text>
    <text x="${W - P}" y="${H + 16}" font-size="12" font-weight="800" fill="#9ab" text-anchor="end">${fmtDate(pts[pts.length - 1][0])}</text>
    <text x="${P + 2}" y="${P + 12}" font-size="11" font-weight="800" fill="#9ab">${opts.money0 === false ? money(mx) : money0(mx)}</text>
    <text x="${P + 2}" y="${H - P - 4}" font-size="11" font-weight="800" fill="#9ab">${opts.money0 === false ? money(mn) : money0(mn)}</text>
    ${hits}</svg>`;
}
function bindTicker(root, getPts, opts = {}) {
  if (!root) return;
  const svg = root.querySelector('.ticker-svg');
  const tip = root.querySelector('.ticker-tip');
  const guide = svg && svg.querySelector('.guide');
  const dot = svg && svg.querySelector('.dot');
  if (!svg || !tip) return;
  const pts = getPts();
  const W = opts.w || 360, H = opts.h || 160, P = opts.pad || 12;
  const vals = pts.map(h => h[1]), mn = Math.min(...vals), mx = Math.max(...vals), rg = (mx - mn) || 1;
  const xAt = i => P + i * (W - 2 * P) / Math.max(1, pts.length - 1);
  const yAt = v => P + (H - 2 * P) * (1 - (v - mn) / rg);
  const show = i => {
    if (i < 0 || i >= pts.length) return;
    const [d, v] = pts[i], xx = xAt(i), yy = yAt(v);
    if (guide) { guide.setAttribute('x1', xx); guide.setAttribute('x2', xx); guide.setAttribute('opacity', '1'); }
    if (dot) { dot.setAttribute('cx', xx); dot.setAttribute('cy', yy); }
    tip.hidden = false;
    tip.textContent = `${fmtDate(d)} · ${money(v)}`;
  };
  const pick = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    // map through viewBox padding
    const vx = t * W;
    let best = 0, bd = 1e9;
    for (let i = 0; i < pts.length; i++) { const dx = Math.abs(xAt(i) - vx); if (dx < bd) { bd = dx; best = i; } }
    show(best);
  };
  const on = (e) => { e.preventDefault(); const t = e.touches ? e.touches[0] : e; pick(t.clientX); };
  const off = () => { tip.hidden = true; };
  svg.addEventListener('pointerdown', on);
  svg.addEventListener('pointermove', e => { if (e.buttons || e.pressure) on(e); });
  svg.addEventListener('pointerup', off);
  svg.addEventListener('pointerleave', off);
  svg.addEventListener('touchstart', on, {passive: false});
  svg.addEventListener('touchmove', on, {passive: false});
  svg.addEventListener('touchend', off);
}
function rangeButtons(active) {
  return `<div class="range">${RANGES.map(r => `<button type="button" data-range="${r.id}" class="${r.id === active ? 'on' : ''}">${r.label}</button>`).join('')}</div>`;
}
function moversStrip() {
  const own = Object.values(D.cards).filter(c => c.qty > 0 && c.pct != null);
  const m = moveMode();
  const up = sortMovers(own.filter(c => c.trend === 'up'), 'up', m).slice(0, 4);
  const down = sortMovers(own.filter(c => c.trend === 'down'), 'down', m).slice(0, 4);
  const items = [];
  up.forEach(c => items.push(`<span class="up">${esc(c.name)} ▲ ${Math.round(c.pct * 100)}%</span>`));
  down.forEach(c => items.push(`<span class="down">${esc(c.name)} ▼ ${Math.abs(Math.round(c.pct * 100))}%</span>`));
  if (!items.length) return '';
  const track = items.join(' <span aria-hidden="true">·</span> ');
  // duplicate for a seamless loop; animation duration scales with how many names we have
  const sec = Math.max(28, items.length * 6);
  return `<div class="ticker-strip" aria-label="Biggest movers"><div class="track" style="animation-duration:${sec}s">${track} <span aria-hidden="true">·</span> ${track}</div></div>`;
}
function mountHomeTicker(defaultRange) {
  let range = defaultRange || '1M';
  const render = () => {
    const r = RANGES.find(x => x.id === range) || RANGES[0];
    const pts = sliceHist(D.history, r.days);
    const box = document.getElementById('homeTicker');
    if (!box) return;
    const chgEl = document.getElementById('homeChg');
    if (chgEl) chgEl.innerHTML = chgHtml(pts, true);
    box.innerHTML = `<div class="ticker-tip" hidden></div>${tickerSvg(pts, {gid: 'home', h: 150, w: 360})}`;
    bindTicker(box, () => pts, {h: 150, w: 360});
    document.querySelectorAll('#homeRanges [data-range]').forEach(b => {
      b.classList.toggle('on', b.dataset.range === range);
      b.onclick = () => { range = b.dataset.range; render(); };
    });
  };
  render();
}
function mountCardTicker(id) {
  let range = '1M';
  const hist = cardHist(id);
  const render = () => {
    const r = RANGES.find(x => x.id === range) || RANGES[0];
    const pts = sliceHist(hist, r.days);
    const box = document.getElementById('cardTicker');
    if (!box) return;
    const chgEl = document.getElementById('cardChg');
    if (chgEl) chgEl.innerHTML = pts.length >= 2 ? chgHtml(pts) : '<div class="muted" style="font-weight:800">No price history yet</div>';
    box.innerHTML = `<div class="ticker-tip" hidden></div>${tickerSvg(pts, {gid: 'card', h: 110, w: 320, thick: 3, money0: false})}`;
    if (pts.length >= 2) bindTicker(box, () => pts, {h: 110, w: 320});
    document.querySelectorAll('#cardRanges [data-range]').forEach(b => {
      b.classList.toggle('on', b.dataset.range === range);
      b.onclick = () => { range = b.dataset.range; render(); };
    });
  };
  render();
}


function value() {
  setTitle('💰 Our Value');
  const t = D.totals, ch = t.value - t.value_30d, p = t.value_30d ? ch / t.value_30d : 0;
  const sets = D.sets.map(s => `<div class="row" style="cursor:default"><div class="mid"><div class="nm">${esc(s.name)}</div>
    <div class="sm">${s.checklist ? `${s.have} of ${s.size}` : `${s.have} different`}</div></div><div class="rt">${money(s.value)}</div></div>`).join('');
  const bins = D.binders.map((b, i) => `<a class="row" href="#/binder/${i}/1"><span class="rank">${b.emoji}</span><div class="mid"><div class="nm">${esc(b.name)}</div>
    <div class="sm">${b.cards} cards</div></div><div class="rt">${money(b.value)}</div></a>`).join('');
  $app.innerHTML = `
  <div class="hero"><div class="lbl">💰 Worth today</div><div class="big">${money(t.value)}</div>
    <div class="lbl">🕙 ${t.base_date ? fmtDate(t.base_date) : '30 days ago'}: ${money(t.value_30d)}</div>
    <div class="lbl ${''}" style="margin-top:4px">${ch >= 0 ? '⬆️' : '⬇️'} ${ch >= 0 ? '+' : '−'}${money(Math.abs(ch))} (${pct(p)})</div>
    <div class="pills"><span class="pill up">➕ ${t.up} up</span><span class="pill down">➖ ${t.down} down</span><span class="pill same">⏸️ ${t.same} same</span></div></div>
  ${masterBox()}
  <h2>📈 Value over time</h2>
  <div id="valChg" style="text-align:center;margin-bottom:6px"></div>
  <div class="ticker-wrap solo" id="valTicker"><div class="ticker-tip" hidden></div></div>
  <div id="valRanges">${rangeButtons('1M')}</div>
  <div class="note">➕ up · ➖ down · ⏸️ about the same (within ${Math.round(D.settings.trend_pct * 100)}% or less than ${money(D.settings.trend_min)}) over ${D.settings.window} days.
   New sets usually drop after release, then settle. We're keeping our cards, so this is just for fun!</div>
  ${moversStrip()}
  <div class="tiles">
    <a class="tile" href="#/movers"><span class="em">📈</span>Up &amp; Down<span class="sub">last ${D.settings.window} days</span></a>
    <a class="tile" href="#/top"><span class="em">🏆</span>Top Cards<span class="sub">most valuable</span></a>
    <a class="tile blue" href="#/grading"><span class="em">💎</span>Grading<span class="sub">PSA 10 check</span></a></div>
  <h2>📒 Binders</h2><div class="list">${bins}</div>
  <h2>📚 Sets</h2><div class="list">${sets}</div>
  <div class="tiles"><div class="tile" style="cursor:default"><span class="em">🃏</span>${t.cards}<span class="sub">cards</span></div>
   <div class="tile" style="cursor:default"><span class="em">👯</span>${money(t.extras_value)}<span class="sub">extra copies</span></div></div>`;
  (function(){ let range='1M'; const render=()=>{ const r=RANGES.find(x=>x.id===range)||RANGES[0]; const pts=sliceHist(D.history,r.days);
    const box=document.getElementById('valTicker'), chg=document.getElementById('valChg');
    if(chg) chg.innerHTML=chgHtml(pts); if(!box) return;
    box.innerHTML=`<div class="ticker-tip" hidden></div>${tickerSvg(pts,{gid:'val',h:150,w:360})}`;
    bindTicker(box,()=>pts,{h:150,w:360});
    document.querySelectorAll('#valRanges [data-range]').forEach(b=>{ b.classList.toggle('on',b.dataset.range===range); b.onclick=()=>{range=b.dataset.range;render();}; });
  }; render(); })();
  loadAnalytics().then(A => A && A.mountValue(D)).catch(() => {});
}


function preSectionOf(M, page) {
  return (M.sections || []).find(s => page >= s.start_page && page <= s.end_page) || null;
}
function allMasters() {
  return (D.masters || []).map(m => masterCache[m.key] || m).filter(Boolean);
}
function masterBySlug(slug) {
  return allMasters().find(m => m && (m.slug === slug || m.guide === slug)) || null;
}
function preCell(s, slug) {
  if (!s) return `<div class="cell empty pre-empty"><div class="pre-skip">Leave empty</div></div>`;
  const miss = !s.have;
  const alt = `${s.name}, ${s.variant_label}, #${s.num}, page ${s.page}, pocket ${s.pocket}`;
  const src = s.big || s.img;
  const pic = src
    ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(src)}" alt="${esc(alt)}" onerror="this.outerHTML='<div class=&quot;noimg&quot;>🃏</div>'">`
    : `<div class="noimg">🃏</div>`;
  const check = s.have ? `<span class="pre-ok" aria-hidden="true">✅</span>` : '';
  const extra = s.extras ? `<div class="pre-place">plus ${s.extras} extra${s.extras === 1 ? '' : 's'}</div>` : '';
  return `<button class="cell pre-cell${miss ? ' miss' : ' have'}" data-master="${esc(slug)}" data-pre="${s.page}-${s.pocket}" aria-label="${esc(alt)}${s.have ? ', we have this' : ', we still need this'}${s.extras ? `, plus ${s.extras} extras` : ''}">
    <div class="pre-pic">${pic}${check}</div>
    <div class="cap">${esc(s.name)}</div>
    <div class="pre-num">#${esc(s.num)}</div>
    <div class="pre-var ${esc(s.variant)}">${esc(s.variant_label)}</div>
    <div class="pre-place"><span>Page ${s.page}</span><span>Pocket ${s.pocket}</span></div>
    ${extra}
  </button>`;
}
function masterBinder(M, page) {
  if (!M) return cardsPage();
  const slug = M.slug;
  setTitle((M.name || 'Master') + ' Binder');
  const n = M.pages.length; page = Math.min(Math.max(1, page || 1), Math.max(1, n));
  const slots = M.pages[page - 1] || Array(9).fill(null);
  const sec = preSectionOf(M, page);
  const secs = M.sections || [];
  const href = pg => `#/${slug}/${pg}`;
  const dotFor = (i) => {
    const p = M.pages[i];
    const filled = p.filter(Boolean);
    const full = filled.length && filled.every(s => s.have);
    const some = filled.some(s => s.have);
    return `<a href="${href(i + 1)}" class="${i + 1 === page ? 'on' : ''} ${full ? 'full' : some ? 'some' : ''}">${i + 1}</a>`;
  };
  const nav = secs.length
    ? secs.map(s => `<div class="pre-nav-sec">
        <a class="pre-nav-lbl ${esc(s.id)}" href="${href(s.start_page)}">${esc(s.label)} · ${s.have}/${s.size}</a>
        <div class="dots">${Array.from({length: s.end_page - s.start_page + 1}, (_, k) => dotFor(s.start_page - 1 + k)).join('')}</div>
      </div>`).join('')
    : `<div class="dots">${M.pages.map((_, i) => dotFor(i)).join('')}</div>`;
  const haveP = slots.filter(s => s && s.have).length, missP = slots.filter(s => s && !s.have).length;
  const vhtml = (secs.length ? secs : []).map(s => `<a class="pre-v ${esc(s.id)}" href="${href(s.start_page)}"><b>${s.have}/${s.size}</b><span>${esc(s.label)}</span></a>`).join('');
  const pc = M.total ? Math.round(100 * M.have / M.total) : 0;
  const ownedList = (M.owned || []).map(o => `<a class="row" href="${href(o.page)}">${o.img ? `<img src="${esc(o.img)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : `<div class="noimg">🃏</div>`}
    <div class="mid"><div class="nm">${esc(o.name)}</div><div class="sm">${esc(o.variant_label)} · #${esc(o.num)}${o.extras ? ` · plus ${o.extras} extra${o.extras === 1 ? '' : 's'}` : ''}</div></div>
    <div class="rt">Page ${o.page}<div class="sm">Pocket ${o.pocket}</div></div></a>`).join('');
  const secBanner = sec ? `<div class="pre-sec ${esc(sec.id)}"><span class="pre-sec-name">${esc(sec.label)}</span><span class="pre-sec-range">Pages ${sec.start_page}–${sec.end_page} · ${sec.have} of ${sec.size}</span></div>` : '';
  const moreSecs = secs.filter(s => s.id !== 'main').map(s => s.label);
  const introTail = moreSecs.length
    ? `Main cards come first, in number order. ${esc(moreSecs.join(', '))} ${moreSecs.length === 1 ? 'is' : 'are'} at the back.`
    : 'Cards come in number order.';
  const startLine = pc >= 100
    ? 'We finished this official master binder! Bright pictures with a check are cards we have.'
    : pc >= 90
    ? 'We are so close to finishing this official master binder. Bright pictures with a check are cards we already have. Grey pictures are still to find.'
    : pc >= 30
    ? 'We are filling this official master binder. Bright pictures with a check are cards we already have. Grey pictures are still to find.'
    : 'We are just starting this master binder. Bright pictures with a check are cards we already have. Grey pictures are still to find.';
  const guideHref = M.guide || slug;
  $app.innerHTML = `
  <div class="pre-hero">
    <div class="pre-hero-top"><span>${M.emoji || '📒'} ${esc(M.name)}</span><b>${M.have} of ${M.total}</b></div>
    <div class="bar big"><div style="width:${Math.max(2, pc)}%"></div><span>${pc}%</span></div>
    <p class="pre-sub">${startLine} ${introTail}</p>
    <div class="pre-vars">${vhtml}</div>
    <div class="guide-actions" style="margin-top:12px">
      <a class="btn white block" href="#/guide/${esc(guideHref)}">📖 Set Guide</a>
    </div>
  </div>
  ${secBanner}
  <div class="pager"><a class="btn white" ${page > 1 ? `href="${href(page - 1)}"` : 'disabled'} aria-label="Previous page">◀</a>
    <div class="pg">Page ${page} of ${n}<div class="muted">${sec ? esc(sec.label) : ''}</div></div>
    <a class="btn white" ${page < n ? `href="${href(page + 1)}"` : 'disabled'} aria-label="Next page">▶</a></div>
  <div class="binder pre-binder" id="binderPage"><div class="grid">${slots.map(s => preCell(s, slug)).join('')}</div></div>
  <p class="pre-page-sum">✅ ${haveP} on this page${missP ? ` · ❔ ${missP} still needed` : ''}${slots.filter(s => !s).length ? ' · leftover pockets stay empty' : ''}</p>
  <h2 style="text-align:center">📖 Pages</h2>
  ${nav}
  ${ownedList ? `<h2>✅ Cards we already have</h2><p class="muted">These pages show where each card goes in the official master binder. Cards we already have stay in the binders listed on each card until we move them.</p><div class="list">${ownedList}</div>` : ''}
  <div class="note">${esc(M.rule)}</div>
  <p class="foot">Swipe left or right to turn pages. Empty pockets at the end of a section stay empty on purpose.</p>`;
  swipe(document.getElementById('binderPage'), dir => { const np = page + dir; if (np >= 1 && np <= n) location.hash = href(np); });
}
function openPreCard(slug, page, pocket) {
  const M = masterBySlug(slug); if (!M) return;
  const s = (M.pages[page - 1] || [])[pocket - 1]; if (!s) return;
  const src = s.big || s.img;
  const now = s.where ? `<div class="stat wide"><div class="k">📍 Where it is now</div><div class="v pre-now">${esc(s.where)}</div></div>` : '';
  $modal.innerHTML = `<button class="hbtn mclose close" aria-label="Close">✖️</button>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(s.name)}">
    ${src ? `<img class="pic${s.have ? '' : ' miss'}" referrerpolicy="no-referrer" src="${esc(src)}" alt="${esc(s.name)}">` : `<div class="noimg pic">🃏</div>`}
    <h3>${esc(s.name)}</h3>
    <div class="setl">${esc(M.name)} · #${esc(s.num)}${s.rarity ? ' · ' + esc(s.rarity) : ''}</div>
    <div class="pre-modal-var ${esc(s.variant)}">${esc(s.variant_label)}</div>
    <div class="stats">
      <div class="stat"><div class="k">📖 Page</div><div class="v">${s.page}</div></div>
      <div class="stat"><div class="k">🃏 Pocket</div><div class="v">${s.pocket}</div></div>
      <div class="stat wide"><div class="k">✅ Do we have it?</div><div class="v">${s.have ? (s.extras ? `Yes, we have this one, plus ${s.extras} extra${s.extras === 1 ? '' : 's'}` : 'Yes, we have this one') : '❔ We still need this one'}</div></div>
      ${now}
    </div>
    <p class="note">In the official master binder, this card goes on page ${s.page}, pocket ${s.pocket}.</p>
    ${s.url ? `<a class="btn red block" href="${esc(s.url)}" target="_blank" rel="noopener">🛒 See on TCGplayer</a>` : ''}
    <button class="btn white block close2" style="margin-top:12px">👍 Done</button></div>`;
  lockScroll(); $modal.hidden = false; $modal.scrollTop = 0;
  $modal.querySelectorAll('.close,.close2').forEach(b => b.onclick = closeCard);
  history.pushState({modal: 1}, '');
}

function binder(bi, page) {
  const b = D.binders[bi]; if (!b) return home();
  setTitle(b.name.replace(' (new pulls)', ''));
  const n = b.pages.length; page = Math.min(Math.max(1, page || 1), Math.max(1, n));
  const slots = b.pages[page - 1] || Array(9).fill(null);
  const dots = b.pages.map((p, i) => {
    const full = p.every(s => !s || s.have) && p.some(Boolean);
    return `<a href="#/binder/${bi}/${i + 1}" class="${i + 1 === page ? 'on' : ''} ${full ? 'full' : ''}">${i + 1}</a>`;
  }).join('');
  const have = slots.filter(s => s && s.have).length, miss = slots.filter(s => s && !s.have).length;
  const copies = slots.reduce((t, s) => t + (s ? (s.n || 0) : 0), 0), pageVal = slots.reduce((t, s) => t + (s ? (s.n || 0) * card(s.id).price : 0), 0);
  const official = (b.name === '30th Binder 1') ? allMasters().find(m => m && m.slug === '30th-celebration') : null;
  const officialTiles = official ? `<div class="tiles big" style="margin-bottom:14px">
    <a class="tile yellow pre-tile" href="#/${esc(official.slug)}/1"><span class="em">${official.emoji || '🎉'}</span>Open the official master binder<span class="sub">${official.have} of ${official.total} · full pictures of every official card</span></a>
    <a class="tile green pre-tile" href="#/guide/${esc(official.guide || '30c')}"><span class="em">📖</span>Set Guide<span class="sub">What makes 30th Celebration special, and what to look for</span></a>
  </div>` : '';
  $app.innerHTML = `
  ${officialTiles}
  <div class="pager"><a class="btn white" ${page > 1 ? `href="#/binder/${bi}/${page - 1}"` : 'disabled'} aria-label="Previous page">◀</a>
    <div class="pg">${b.loose ? 'Group' : 'Page'} ${page}<div class="muted">of ${n}</div></div>
    <a class="btn white" ${page < n ? `href="#/binder/${bi}/${page + 1}"` : 'disabled'} aria-label="Next page">▶</a></div>
  <div class="binder" id="binderPage"><div class="grid">${slots.map(s => s ? cell(s.id, {have: s.have, trend: true, count: b.grouped ? s.n : 0}) : cell(null)).join('')}</div></div>
  <p class="muted" style="text-align:center;font-weight:800">${b.grouped
    ? `✅ ${slots.filter(Boolean).length} different · ${copies} cards here · ${money(pageVal)}<br>📦 ${b.distinct} different · ${b.cards} cards in all · ${money(b.value)}`
    : `✅ ${have} here${miss ? ` · ❔ ${miss} still needed` : ''}${b.loose ? ' · not in a binder yet' : ''}`}</p>
  <h2 style="text-align:center">📖 Pages</h2><div class="dots">${dots}</div>
  <p class="foot">Swipe left or right to turn pages. Grey cards = we still need them.</p>`;
  swipe(document.getElementById('binderPage'), dir => { const np = page + dir; if (np >= 1 && np <= n) location.hash = `#/binder/${bi}/${np}`; });
}
function swipe(el, fn) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, {passive: true});
  el.addEventListener('touchend', e => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) fn(dx < 0 ? 1 : -1); x0 = null;
  });
}

function sets() {
  setTitle('✅ Checklists');
  const html = D.sets.map((s, i) => {
    const p = s.checklist ? s.have / s.size : 1;
    return `<a class="box setcard" href="#/set/${i}/all"><div class="top"><span>${esc(s.name)}</span><span>${s.checklist ? `${s.have}/${s.size}` : `${s.have} 🃏`}</span></div>
      ${s.checklist ? `<div class="bar"><div style="width:${Math.round(p * 100)}%"></div></div><div class="muted">${p >= 1 ? '🎉 Complete!' : `${s.size - s.have} to go · ${money(s.to_finish)} to finish`}</div>`
        : `<div class="muted">Singles we pulled</div>`}</a>`;
  }).join('');
  $app.innerHTML = `<h1>Pick a set</h1>
  <div class="tiles big" style="margin-bottom:14px"><a class="tile green pre-tile" href="#/guides"><span class="em">📖</span>Set Guides<span class="sub">What makes each set special, and what to look for</span></a></div>
  ${html}`;
}
function setPage(si, filt) {
  const s = D.sets[si]; if (!s) return sets();
  setTitle(s.name);
  filt = filt || 'all';
  const ids = s.cards.filter(id => filt === 'all' || (filt === 'have' ? card(id).qty > 0 : card(id).qty === 0));
  const p = s.checklist ? s.have / s.size : 1;
  const setMaster = allMasters().find(m => m && m.name === s.name);
  const preLink = setMaster
    ? `<a class="tile yellow pre-tile" href="#/${esc(setMaster.slug)}/1"><span class="em">${setMaster.emoji || '📒'}</span>Open the master binder<span class="sub">${setMaster.have} of ${setMaster.total} · see where each card goes</span></a>` : '';
  const guideSlug = window.SetGuides && window.SetGuides.slugForSet(s.name);
  const guideLink = guideSlug
    ? `<a class="tile green pre-tile" href="#/guide/${esc(guideSlug)}"><span class="em">📖</span>Set Guide<span class="sub">What makes this set special, and what to look for</span></a>` : '';
  $app.innerHTML = `
  <div class="box"><div class="setcard"><div class="top"><span>${esc(s.name)}</span><span>${s.checklist ? `${s.have}/${s.size}` : `${s.have} 🃏`}</span></div>
  ${s.checklist ? `<div class="bar"><div style="width:${Math.round(p * 100)}%"></div></div>` : ''}<div class="muted">Worth ${money(s.value)}</div></div></div>
  ${preLink || guideLink ? `<div class="tiles big" style="margin-bottom:14px">${preLink}${guideLink}</div>` : ''}
  <div class="seg"><button data-f="all" class="${filt === 'all' ? 'on' : ''}">All</button><button data-f="have" class="${filt === 'have' ? 'on' : ''}">✅ Have</button><button data-f="need" class="${filt === 'need' ? 'on' : ''}">❔ Need</button></div>
  ${ids.length ? `<div class="grid">${ids.map(id => cell(id, {showQty: true, trend: true})).join('')}</div>` : `<div class="empty-msg">${filt === 'need' ? '🎉 We have them all!' : 'Nothing here yet'}</div>`}`;
  $app.querySelectorAll('.seg button').forEach(b => b.onclick = () => { location.hash = `#/set/${si}/${b.dataset.f}`; });
}

function wish() {
  setTitle('🛒 Wishlist');
  const t = D.totals, bySet = {};
  D.wishlist.forEach(id => (bySet[card(id).set] = bySet[card(id).set] || []).push(id));
  $app.innerHTML = `<div class="hero"><div class="lbl">🛒 Cards we still need</div><div class="big">${t.wish_count}</div><div class="lbl">All of them: about ${money(t.wish_cost)}</div></div>
  ${Object.entries(bySet).map(([set, ids]) => `<h2>${esc(set)} (${ids.length})</h2><div class="list">${ids.map(id => row(id, money(card(id).price),
     `<div class="sm">${TR[card(id).trend]} ${esc(TRW[card(id).trend])}</div>`)).join('')}</div>`).join('')}
  <p class="foot">Cheapest first. Tap a card for the TCGplayer button.</p>`;
}

function topCards() {
  setTitle('🏆 Top Cards');
  const ids = Object.values(D.cards).filter(c => c.qty > 0 && c.price != null).sort((a, b) => b.price - a.price).slice(0, 30).map(c => c.id);
  const medal = i => ['🥇', '🥈', '🥉'][i] || (i + 1);
  $app.innerHTML = `<h1>Our most valuable cards</h1>
  <div class="grid" style="margin-bottom:16px">${ids.slice(0, 3).map(id => cell(id, {showQty: true})).join('')}</div>
  <div class="list">${ids.map((id, i) => row(id, money(card(id).price) + `<div class="sm">${TR[card(id).trend]}</div>`, card(id).qty > 1 ? `<div class="sm">We have ${card(id).qty}</div>` : '', medal(i))).join('')}</div>`;
}

/* Up & Down sort: "$" = dollar change, "%" = percent change (cheap cards under $1 go last in % mode) */
const MOVE_CHEAP = 1;
function moveMode() { try { return localStorage.getItem('moversSort') === 'pct' ? 'pct' : 'usd'; } catch (e) { return 'usd'; } }
function setMoveMode(m) { try { localStorage.setItem('moversSort', m); } catch (e) {} }
const moveCheap = c => Math.max(c.base || 0, c.price || 0) < MOVE_CHEAP;
function sortMovers(list, tab, mode) {
  const key = c => mode === 'pct' ? c.pct : c.chg;
  const cmp = tab === 'up' ? (a, b) => key(b) - key(a) : (a, b) => key(a) - key(b);   // up: biggest gain first; down: biggest drop first
  return [...list].sort((a, b) => (mode === 'pct' ? moveCheap(a) - moveCheap(b) : 0) || cmp(a, b) || (b.price - a.price));
}
function chgMoney(v) { return v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + money(Math.abs(v)); }

function movers(tab) {
  setTitle('📈 Up & Down');
  tab = tab === 'down' ? 'down' : 'up';
  const mode = moveMode();
  const own = Object.values(D.cards).filter(c => c.qty > 0 && c.pct != null && c.trend === tab);
  const list = sortMovers(own, tab, mode);
  const cheapN = mode === 'pct' ? list.filter(moveCheap).length : 0;
  const right = c => {
    const big = mode === 'pct' ? pct(c.pct) : chgMoney(c.chg), small = mode === 'pct' ? chgMoney(c.chg) : pct(c.pct);
    return `<div class="mv ${tab}"><span class="mv-big">${big}</span><span class="mv-sm">${small}</span></div>`;
  };
  let cheapShown = false;
  const rows = list.slice(0, 40).map(c => {
    let pre = '';
    if (mode === 'pct' && moveCheap(c) && !cheapShown) { cheapShown = true; pre = `<div class="mv-split">🪙 Cards under $${MOVE_CHEAP} (big % but tiny $)</div>`; }
    return pre + row(c.id, right(c), `<div class="sm">${money(c.base)} → <b>${money(c.price)}</b></div>`);
  }).join('');
  $app.innerHTML = `
  <div class="seg"><button data-t="up" class="${tab === 'up' ? 'on' : ''}">➕ Going up</button><button data-t="down" class="${tab === 'down' ? 'on' : ''}">➖ Going down</button></div>
  <div class="mv-sort" role="group" aria-label="Sort by">
    <button type="button" data-m="usd" class="${mode === 'usd' ? 'on' : ''}" aria-pressed="${mode === 'usd'}">💵 $ Gain</button>
    <button type="button" data-m="pct" class="${mode === 'pct' ? 'on' : ''}" aria-pressed="${mode === 'pct'}">📊 % Gain</button>
  </div>
  <p class="muted" style="font-weight:800;margin:0 4px 6px">Our cards, last ${D.settings.window} days (since ${fmtDate(D.totals.base_date)}).
    Sorted by ${mode === 'pct' ? 'percent' : 'dollar'} change${tab === 'down' ? ' (biggest drop first)' : ''}.</p>
  ${mode === 'pct' ? `<p class="mv-cap">In % mode, cards under $${MOVE_CHEAP} (then and now) go to the bottom, so penny cards don't win just by going from 10¢ to 20¢.${cheapN ? ` (${cheapN} here)` : ''}</p>` : ''}
  ${list.length ? `<div class="list">${rows}</div>` : '<div class="empty-msg">Nothing yet</div>'}`;
  $app.querySelectorAll('.seg button').forEach(b => b.onclick = () => { location.hash = `#/movers/${b.dataset.t}`; });
  $app.querySelectorAll('.mv-sort button').forEach(b => b.onclick = () => { setMoveMode(b.dataset.m); movers(tab); });
  Promise.all([loadAnalytics(), loadPriceHistory()]).then(([A, PH]) => A && A.mountMovers(D, PH)).catch(() => {});
}

function grading() {
  setTitle('💎 Grading');
  const S = D.settings;
  const own = Object.values(D.cards).filter(c => c.qty > 0 && c.gain != null).sort((a, b) => b.gain - a.gain);
  const others = Object.values(D.cards).filter(c => c.qty === 0 && c.gain != null).length;
  $app.innerHTML = `<h1>Is it worth grading?</h1>
  <div class="note">If a card came back a perfect <b>PSA 10</b>, how much more would it be worth?<br>
   Gain = PSA 10 price − card price − PSA fee (from $${S.psa_tiers[0][1]}) − ~${money(S.ship)} shipping.<br>
   💎 = gain ${money0(S.gem_gain)}+, PSA 10 is ${S.gem_mult}× the card, ${S.gem_sales}+ real sales · 🤔 = some gain · ❌ = no gain.
   A PSA 10 is never guaranteed!<br>Cheaper option: TAG Grading Base, $39.95 a card (5-card minimum, ~60 business days).</div>
  <div class="list">${own.map(c => row(c.id, `<span class="${c.gain > 0 ? 'up' : 'down'}">${c.gain > 0 ? '+' : ''}${money0(c.gain)}</span><div class="sm">${VERD[c.verdict].split(' ')[0]}</div>`,
     `<div class="sm">Card ${money(c.price)} · PSA 10 ${money0(c.psa)}</div><div class="sm">${VERD[c.verdict]} · ${c.psa_sales} sale${c.psa_sales === 1 ? '' : 's'}</div>`)).join('')}</div>
  <p class="foot">${own.length} of our cards have real PSA 10 sales (PriceCharting, ${esc(fmtDate(own[0]?.psa_asof))}). Others: no PSA 10 sales yet.</p>`;
  loadAnalytics().then(A => A && A.mountGrading(D)).catch(() => {});
}

function opened() {
  setTitle('📦 Opened');
  const t = D.totals;
  $app.innerHTML = `<div class="hero"><div class="lbl">📦 We opened</div><div class="big">${t.packs} packs</div><div class="lbl">from ${t.products} products 🎉</div></div>
  <div class="list" style="margin-top:14px">${D.opened.map(o => `<${o.url ? `a href="${esc(o.url)}" target="_blank" rel="noopener"` : 'div'} class="row">
    ${o.img ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(o.img)}" alt="" onerror="this.outerHTML='<div class=&quot;noimg&quot;>📦</div>'">` : '<div class="noimg">📦</div>'}
    <div class="mid"><div class="nm">${esc(o.product.replace('30th Celebration ', ''))}</div><div class="sm">${o.qty} × ${o.packs_each} packs${o.price ? ` · ${money(o.price)} each` : ''}</div>
    ${/⚠️/.test(o.note) ? `<div class="sm">⚠️ needs checking</div>` : ''}</div><div class="rt">×${o.qty}</div></${o.url ? 'a' : 'div'}>`).join('')}</div>
  <p class="foot">Sealed prices from TCGplayer. ⚠️ = Dad needs to double-check which version.</p>`;
}

function search(q) {
  setTitle('🔍 Find a card');
  const saved = loadFilters();
  let filters = {set: saved.set || '', rarity: saved.rarity || '', binder: saved.binder || '', dupes: !!saved.dupes, wish: !!saved.wish};
  let panel = '';
  const sets = [...new Set(Object.values(D.cards).map(c => c.set).filter(Boolean))].sort();
  const rarities = [...new Set(Object.values(D.cards).map(c => c.rarity).filter(Boolean))].sort();
  const binders = D.binders.map(b => b.name);
  $app.innerHTML = `<input type="search" id="q" placeholder="Type a Pokémon name…" autocomplete="off" autocapitalize="off" enterkeyhint="search" value="${esc(q || '')}">
  <div class="chip-row" id="chips"></div>
  <div class="chip-panel" id="chipPanel" hidden></div>
  <div class="seg" style="margin-top:8px"><button data-f="all" class="on">All</button><button data-f="have">✅ Have</button><button data-f="need">❔ Need</button></div>
  <div id="res"></div>`;
  const $q = document.getElementById('q'), $r = document.getElementById('res'); let f = 'all';
  const paintChips = () => {
    const n = activeFilterCount(filters);
    const chip = (id, label, on) => `<button type="button" class="chip${on ? ' on' : ''}" data-chip="${id}">${label}</button>`;
    document.getElementById('chips').innerHTML =
      chip('set', 'Set' + (filters.set ? ' · ' + esc(filters.set) : ''), !!filters.set) +
      chip('rarity', 'Rarity' + (filters.rarity ? ' · ' + esc(filters.rarity) : ''), !!filters.rarity) +
      chip('binder', 'Binder' + (filters.binder ? ' · ' + esc(filters.binder) : ''), !!filters.binder) +
      chip('dupes', 'Duplicates', filters.dupes) +
      chip('wish', 'Wishlist', filters.wish) +
      (n ? `<button type="button" class="chip" data-chip="clear">Clear<span class="chip-badge">${n}</span></button>` : '');
  };
  const showPanel = kind => {
    const box = document.getElementById('chipPanel');
    const opts = kind === 'set' ? sets : kind === 'rarity' ? rarities : binders;
    const cur = filters[kind];
    box.hidden = false;
    box.innerHTML = opts.map(o => `<button type="button" class="chip${o === cur ? ' on' : ''}" data-pick="${esc(o)}">${esc(o)}</button>`).join('');
    box.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      filters[kind] = filters[kind] === b.dataset.pick ? '' : b.dataset.pick;
      saveFilters(filters); box.hidden = true; paintChips(); run();
    });
  };
  const run = () => {
    const s = $q.value.trim().toLowerCase();
    let list = Object.values(D.cards);
    if (s) list = list.filter(c => (c.name + ' ' + c.num + ' ' + c.set + ' ' + c.code + ' ' + (c.rarity || '')).toLowerCase().includes(s));
    if (f !== 'all') list = list.filter(c => f === 'have' ? c.qty > 0 : c.qty === 0);
    if (filters.set) list = list.filter(c => c.set === filters.set);
    if (filters.rarity) list = list.filter(c => c.rarity === filters.rarity);
    if (filters.binder) list = list.filter(c => cardBinderNames(c).includes(filters.binder));
    if (filters.dupes) list = list.filter(c => c.qty > 1);
    if (filters.wish) list = list.filter(c => (D.wishlist || []).includes(c.id));
    const filtered = activeFilterCount(filters) > 0;
    if (!s && f === 'all' && !filtered) {
      const names = ['Pikachu', 'Charizard', 'Mew', 'Eevee', 'Gengar', 'Lucario'];
      $r.innerHTML = `<div class="empty-msg">⬆️ Tap a picture or type a name</div>
      <div class="pic-tiles">${names.map(n => {
        const img = pictureFor(n);
        return `<button type="button" class="pic-tile" data-q="${n}" aria-label="${n}">${img ? `<img src="${esc(img)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">` : '<span>🃏</span>'}<span>${n}</span></button>`;
      }).join('')}</div>`;
      $r.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { speakText(b.dataset.q); $q.value = b.dataset.q; run(); });
      return;
    }
    list.sort((a, b) => (b.qty > 0) - (a.qty > 0) || (b.price || 0) - (a.price || 0));
    $r.innerHTML = list.length ? `<p class="muted" style="font-weight:800">${list.length} found</p><div class="grid">${list.slice(0, 90).map(c => cell(c.id, {showQty: true})).join('')}</div>`
      : `<div class="empty-msg">😮 No cards found</div>`;
    history.replaceState(null, '', '#/search/' + encodeURIComponent($q.value));
  };
  $q.oninput = run;
  $app.querySelectorAll('.seg button').forEach(b => b.onclick = () => { f = b.dataset.f; $app.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b)); run(); });
  document.getElementById('chips').onclick = e => {
    const b = e.target.closest('[data-chip]'); if (!b) return;
    const id = b.dataset.chip;
    if (id === 'clear') { filters = {set:'', rarity:'', binder:'', dupes:false, wish:false}; saveFilters(filters); document.getElementById('chipPanel').hidden = true; paintChips(); run(); return; }
    if (id === 'dupes' || id === 'wish') { filters[id] = !filters[id]; saveFilters(filters); paintChips(); run(); return; }
    panel = panel === id ? '' : id;
    if (!panel) { document.getElementById('chipPanel').hidden = true; return; }
    showPanel(id);
  };
  paintChips();
  if (filters.open) { const open = filters.open; delete filters.open; saveFilters(filters); if (['set','rarity','binder'].includes(open)) showPanel(open); }
  run();
  if (!q && !activeFilterCount(filters)) setTimeout(() => $q.focus(), 50);
}

function comparePage(a, b) {
  setTitle('⚖️ Compare');
  const ids = Object.values(D.cards).slice().sort((x, y) => x.name.localeCompare(y.name) || String(x.num).localeCompare(String(y.num)));
  const opt = (sel) => `<option value="">Pick a card</option>` + ids.map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(c.name)} · ${esc(c.set)} #${esc(c.num)}</option>`).join('');
  const side = (id, slot) => {
    const c = id && D.cards[id];
    if (!c) return `<div class="cmp-card"><label>Card ${slot}</label><select class="cmp-pick" data-slot="${slot}">${opt('')}</select><p class="muted" style="font-weight:800">Choose a card to compare.</p></div>`;
    const ch = c.chg == null ? '—' : `${c.chg > 0 ? '+' : c.chg < 0 ? '−' : ''}${money(Math.abs(c.chg))}`;
    return `<div class="cmp-card">
      <select class="cmp-pick" data-slot="${slot}">${opt(id)}</select>
      <img src="${esc(c.big || c.img)}" alt="${esc(c.name)}" referrerpolicy="no-referrer">
      <h3>${esc(c.name)}</h3>
      <div class="cmp-stat">${esc(c.set)} · #${esc(c.num)}</div>
      <div class="cmp-stat">💰 ${money(c.price)}</div>
      <div class="cmp-stat">📈 30-day ${ch}${c.pct == null ? '' : ` (${pct(c.pct)})`}</div>
      <div class="cmp-stat">🃏 Copies: ${c.qty || 0}</div>
      <div class="cmp-stat">🏅 PSA 10: ${c.psa != null ? money0(c.psa) : '—'}</div>
      <div class="cmp-stat">${c.verdict ? VERD[c.verdict] : 'No grading verdict'}</div>
    </div>`;
  };
  $app.innerHTML = `<h1>Compare two cards</h1><div class="cmp-grid">${side(a, 'a')}${side(b, 'b')}</div>
    <div class="cmp-chart" id="cmpChart"></div>`;
  $app.querySelectorAll('.cmp-pick').forEach(sel => sel.onchange = () => {
    const na = $app.querySelector('[data-slot="a"]').value;
    const nb = $app.querySelector('[data-slot="b"]').value;
    location.hash = '#/compare/' + encodeURIComponent(na) + '/' + encodeURIComponent(nb);
  });
  loadPriceHistory().then(() => drawCompare(a, b)).catch(() => {});
}
function drawCompare(a, b) {
  const box = document.getElementById('cmpChart');
  if (!box) return;
  const series = [a, b].filter(id => id && D.cards[id]).map(id => ({id, pts: cardHist(id), name: D.cards[id].name}));
  if (!series.length || series.every(s => s.pts.length < 2)) { box.innerHTML = '<p class="note">No price history yet for these cards.</p>'; return; }
  const W = 360, H = 180, P = 16;
  const all = series.flatMap(s => s.pts.map(p => p[1]));
  const mn = Math.min(...all), mx = Math.max(...all), rg = (mx - mn) || 1;
  const colors = ['#e3350d', '#2a75bb'];
  const lines = series.map((s, si) => {
    if (s.pts.length < 2) return '';
    const pts = s.pts.map((p, i) => `${(P + i * (W - 2 * P) / (s.pts.length - 1)).toFixed(1)},${(P + (H - 2 * P) * (1 - (p[1] - mn) / rg)).toFixed(1)}`).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${colors[si]}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join('');
  box.innerHTML = `<h2>100-day prices</h2><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:#fff;border:4px solid var(--ink);border-radius:18px" role="img" aria-label="Price comparison">${lines}</svg>
    <p style="font-weight:800">${series.map((s, i) => `<span style="color:${colors[i]}">● ${esc(s.name)}</span>`).join(' · ')}</p>`;
}

/* ---------- card detail ---------- */
let savedY = null;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';   // we restore the page position ourselves
function lockScroll() {   // freeze the page behind the popup (works on Android Chrome and iOS Safari)
  if (savedY != null) return;
  savedY = window.scrollY || 0;
  document.body.style.top = `-${savedY}px`; document.body.classList.add('modal-open');
}
function unlockScroll() {
  if (savedY == null) return;
  const y = savedY; savedY = null;
  document.body.classList.remove('modal-open'); document.body.style.top = '';
  window.scrollTo(0, y);
}
function openCard(id) {
  const c = card(id); if (!c) return;
  if (!PH) {
    loadPriceHistory().then(() => { if (card(id)) openCard(id); }).catch(() => openCardNow(id));
    return;
  }
  openCardNow(id);
}
function openCardNow(id) {
  const c = card(id); if (!c) return;
  const tr = c.trend === 'new' ? '🆕 New' : `${TR[c.trend]} <span class="${c.trend}">${pct(c.pct)}</span>`;
  const psa = c.psa != null ? money0(c.psa) : '—';
  $modal.innerHTML = `<button class="hbtn mclose close" aria-label="Close">✖️</button>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(c.name)}">
    <img class="pic${c.qty ? '' : ' miss'}" referrerpolicy="no-referrer" src="${esc(c.big || c.img)}" alt="${esc(c.name)}" onerror="if(this.src!=='${esc(c.img)}')this.src='${esc(c.img)}'">
    <h3>${esc(c.name)}</h3><div class="setl">${esc(c.set)} · #${esc(c.num)}${c.rarity && c.rarity !== c.set ? ' · ' + esc(c.rarity) : ''}</div>
    <div class="mini-ticker">
      <div id="cardChg" class="chgline"></div>
      <div class="ticker-wrap solo" id="cardTicker"><div class="ticker-tip" hidden></div></div>
      <div id="cardRanges">${rangeButtons('1M')}</div>
    </div>
    <div class="stats">
      <div class="stat"><div class="k">💰 Price</div><div class="v">${money(c.price)}</div></div>
      <div class="stat"><div class="k">🃏 We have</div><div class="v">${c.qty ? c.qty : '❔ 0'}</div></div>
      <div class="stat"><div class="k">📈 ${D.settings.window} days</div><div class="v">${tr}</div>${c.base != null ? `<div class="k">${money(c.base)} → ${money(c.price)}</div>` : ''}</div>
      <div class="stat"><div class="k">🏅 PSA 10</div><div class="v">${psa}</div><div class="k">${c.psa != null ? `${c.psa_sales} sale${c.psa_sales === 1 ? '' : 's'}` : 'no sales yet'}</div></div>
      ${c.verdict ? `<div class="stat wide"><div class="k">💎 Worth grading?</div><div class="verdict">${VERD[c.verdict]} <span class="${c.gain > 0 ? 'up' : 'down'}">(${c.gain > 0 ? '+' : ''}${money0(c.gain)})</span></div></div>` : ''}
      ${c.where.length ? `<div class="stat wide"><div class="k">📍 Where it is</div><div style="font-weight:800;font-size:16px">${c.where.map(esc).join('<br>')}</div></div>` : ''}
    </div>
    ${c.url ? `<a class="btn red block" href="${esc(c.url)}" target="_blank" rel="noopener">🛒 See on TCGplayer</a>` : ''}
    <button class="btn white block speak-btn" type="button" id="speakCard">🔊 Hear this card</button>
    <button class="btn white block compare-btn" type="button" id="compareCard">⚖️ Compare with another card</button>
    <button class="btn white block close2" style="margin-top:12px">👍 Done</button></div>`;
  lockScroll(); $modal.hidden = false; $modal.scrollTop = 0;
  $modal.querySelectorAll('.close,.close2').forEach(b => b.onclick = closeCard);
  const speakBtn = document.getElementById('speakCard');
  if (speakBtn) speakBtn.onclick = () => {
    const ok = speakText(`${c.name}, from ${c.set}. ${ownedLine(c)}`);
    if (!ok) speakBtn.textContent = '🔇 Voice is not available on this device';
  };
  const cmpBtn = document.getElementById('compareCard');
  if (cmpBtn) cmpBtn.onclick = () => { closeCard(true); location.hash = '#/compare/' + encodeURIComponent(id); };
  history.pushState({modal: 1}, '');
  mountCardTicker(id);
  loadAnalytics().then(A => A && A.mountCard(id)).catch(() => {});
}
function closeCard(fromPop) {
  if ($modal.hidden) return;
  $modal.hidden = true; $modal.innerHTML = ''; unlockScroll();
  if (fromPop !== true && history.state && history.state.modal) history.back();
}
$modal.addEventListener('click', e => { if (e.target === $modal) closeCard(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCard(); });
document.addEventListener('click', e => {
  const pre = e.target.closest('[data-pre]');
  if (pre) {
    e.preventDefault();
    const parts = (pre.dataset.pre || '').split('-');
    return openPreCard(pre.dataset.master || 'prismatic', +parts[0] || 1, +parts[1] || 1);
  }
  const b = e.target.closest('[data-card]'); if (b) { e.preventDefault(); openCard(b.dataset.card); }
});
$back.onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/'; };

function guidesIndex() {
  setTitle('📖 Set Guides');
  const G = window.SetGuides && window.SetGuides.all;
  if (!G) return home();
  const featured = G.filter(g => g.slug === 'prismatic' || g.slug === 'delta-reign' || g.slug === 'pitch-black' || g.slug === 'ascended-heroes');
  const rest = G.filter(g => !featured.includes(g));
  const tile = g => {
    const M = allMasters().find(m => m && m.name === g.setName);
    const sub = M ? `${M.have} of ${M.total} in the master binder` : (g.short || '');
    return `<a class="box setcard" href="#/guide/${esc(g.slug)}"><div class="top"><span>${g.emoji || '📖'} ${esc(g.name)}</span><span>${esc(g.code || '')}</span></div>
      <div class="muted">${esc(sub)}</div></a>`;
  };
  $app.innerHTML = `<div class="guide-page guide-index">
    <h1>📖 Set Guides</h1>
    <p class="guide-intro">What makes each set special, how to tell the different versions apart, and what to look for on a card.</p>
    <p class="guide-team">⭐ Star Trainer Harper can hunt for the pictures and patterns. 🔥 Ace Trainer Carter can check set codes and numbers. Both trainers can use these pages together.</p>
    <h2>🌈 Master binder sets</h2>
    ${featured.map(tile).join('')}
    <h2>📚 Other sets we have</h2>
    ${rest.map(tile).join('')}
  </div>`;
}
function setGuide(slug) {
  const G = window.SetGuides && window.SetGuides.bySlug[slug];
  if (!G) return guidesIndex();
  setTitle((G.emoji ? G.emoji + ' ' : '') + G.name);
  const M = allMasters().find(m => m && m.name === G.setName);
  const set = (D.sets || []).find(s => s.name === G.setName);
  const si = set ? D.sets.indexOf(set) : -1;
  const pills = [
    G.code ? `<span class="guide-pill">Code ${esc(G.code)}</span>` : '',
    G.series ? `<span class="guide-pill">${esc(G.series)}</span>` : '',
    G.released ? `<span class="guide-pill">Released ${esc(G.released)}</span>` : ''
  ].filter(Boolean).join('');
  const progress = M
    ? `<p class="guide-p">In our master binder we have <b>${M.have} of ${M.total}</b> pockets filled.</p>`
    : (set ? `<p class="guide-p">In our collection we have <b>${set.have}</b> card${set.have === 1 ? '' : 's'} from this set.</p>` : '');
  const actions = [
    M ? `<a class="btn red block" href="#/${esc(M.slug)}/1">${M.emoji || '📒'} Open the master binder</a>` : '',
    si >= 0 ? `<a class="btn white block" href="#/set/${si}/all">✅ Open the checklist</a>` : '',
    `<a class="btn white block" href="#/guides">📖 All set guides</a>`
  ].filter(Boolean).join('');
  const unique = (G.unique || []).map(x => `<li>${esc(x)}</li>`).join('');
  const variants = (G.variants || []).map(v => `<div class="guide-var"><div class="guide-ico" aria-hidden="true">${v.ico || '✨'}</div><div><h3>${esc(v.name)}</h3><p>${esc(v.text)}</p></div></div>`).join('');
  const examples = (G.examples || []).map(ex => {
    const src = window.SetGuides.img(ex.pid, 400);
    return `<figure><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(src)}" alt="${esc(ex.cap)}"><figcaption>${esc(ex.cap)}</figcaption></figure>`;
  }).join('');
  const rarity = (G.rarity || []).map(x => `<li>${esc(x)}</li>`).join('');
  const chase = (G.chase || []).map(x => `<li>${esc(x)}</li>`).join('');
  const look = (G.look || []).map(v => `<div class="guide-look"><div class="guide-ico" aria-hidden="true">${v.ico || '👀'}</div><div><h3>${esc(v.title)}</h3><p>${esc(v.text)}</p></div></div>`).join('');
  $app.innerHTML = `<div class="guide-page">
    <div class="guide-hero">
      <p class="guide-kicker">Set Guide</p>
      <h1>${G.emoji || '📖'} ${esc(G.name)}</h1>
      <div class="guide-meta">${pills}</div>
      <p class="guide-intro">${esc(G.intro)}</p>
      ${progress}
      <div class="guide-actions">${actions}</div>
    </div>
    ${unique ? `<section class="guide-sec"><h2>⭐ What makes it special</h2><ul class="guide-bullets">${unique}</ul></section>` : ''}
    ${variants ? `<section class="guide-sec"><h2>🔍 How to tell the versions apart</h2><div class="guide-vars">${variants}</div>${G.variantNote ? `<p class="guide-note">${esc(G.variantNote)}</p>` : ''}</section>` : ''}
    ${examples ? `<section class="guide-sec"><h2>🖼️ Look at these pictures</h2><div class="guide-ex">${examples}</div></section>` : ''}
    ${rarity ? `<section class="guide-sec"><h2>🏷️ Rarity and numbers</h2><ul class="guide-bullets">${rarity}</ul></section>` : ''}
    ${chase ? `<section class="guide-sec"><h2>💎 Cards worth spotting</h2><ul class="guide-bullets">${chase}</ul></section>` : ''}
    ${look ? `<section class="guide-sec"><h2>👀 What to look at on a card</h2><div class="guide-looks">${look}</div></section>` : ''}
    ${G.team ? `<p class="guide-team">${esc(G.team)}</p>` : ''}
    <div class="guide-actions">${actions}</div>
  </div>`;
}

/* ---------- router ---------- */
let routeSeq = 0;
function route() {
  if (!D) return;
  const seq = ++routeSeq;
  if (!$modal.hidden) closeCard(true);
  let p = location.hash.replace(/^#\/?/, '').split('/');
  const alias = {tcg: 'tcg', trivia: 'trivia', math: 'math', memory: 'memory', who: 'who'};
  if (alias[p[0]]) p = ['games', alias[p[0]]].concat(p.slice(1));
  if (p[0] === 'master-30th' || p[0] === '30c') p[0] = '30th-celebration';
  const masterHit = masterSummary(p[0]);
  const needsGames = GAME_ROUTES.has(p[0]);
  const go = () => {
    if (seq !== routeSeq) return;
    renderRoute(p);
  };
  const jobs = [];
  if (needsGames) jobs.push(loadGames());
  if (masterHit) jobs.push(loadMaster(p[0]));
  if (p[0] === 'card') jobs.push(loadPriceHistory().catch(() => null));
  if (!jobs.length) return go();
  $app.innerHTML = '<div class="loading"><div class="ball spin"></div><p>Loading…</p></div>';
  Promise.all(jobs).then(go).catch(() => {
    if (seq !== routeSeq) return;
    $app.innerHTML = '<div class="empty-msg">😢 Could not load this page. Check the internet and try again.</div>';
  });
}
function renderRoute(p) {
  window.scrollTo(0, 0);
  document.body.classList.toggle('game-mode', p[0] === 'games');
  document.body.classList.toggle('pre-mode', !!masterBySlug(p[0]) || !!masterSummary(p[0]));
  document.body.classList.toggle('guide-mode', p[0] === 'guide' || p[0] === 'guides');
  updateBottomNav(p[0]);
  if (window.FentonGames) window.FentonGames.stop();
  switch (p[0]) {
    case 'games': setTitle(p[1] === 'memory' ? 'Memory Match' : p[1] === 'who' ? "Who's That Pokémon?" : p[1] === 'tcg' ? 'Card Battle School' : p[1] === 'trivia' ? 'Pokémon Trivia' : p[1] === 'math' ? 'Pokémon Math' : 'Game Time'); return window.FentonGames ? window.FentonGames.render($app, D, p[1]) : home();
    case 'value': return value();
    case 'cards': return cardsPage();
    case 'music': return musicPage();
    case 'trainer': setTitle('🏅 Trainer'); return window.Trainer ? window.Trainer.profilePage($app, p[1]) : home();
    case 'collection': setTitle('📚 Collection'); return window.Trainer && window.Trainer.collectionPage ? window.Trainer.collectionPage($app, p[1], p[2]) : home();
    case 'leaderboard': setTitle('🏆 Leaderboard'); return window.Trainer ? window.Trainer.leaderboardPage($app) : home();
    case 'binder': return binder(+p[1] || 0, +p[2] || 1);
    case 'prismatic':
    case 'delta-reign':
    case 'pitch-black':
    case 'ascended-heroes':
    case '30th-celebration':
      return masterBinder(masterBySlug(p[0]), +p[1] || 1);
    case 'guides': return guidesIndex();
    case 'guide': return p[1] ? setGuide(p[1]) : guidesIndex();
    case 'sets': return sets();
    case 'set': return setPage(+p[1] || 0, p[2]);
    case 'wish': return wish();
    case 'top': return topCards();
    case 'movers': return movers(p[1]);
    case 'grading': return grading();
    case 'opened': return opened();
    case 'search': return search(decodeURIComponent(p[1] || ''));
    case 'compare': return comparePage(decodeURIComponent(p[1] || ''), decodeURIComponent(p[2] || ''));
    case 'card': home(); return openCard(decodeURIComponent(p[1] || ''));
    default:
      if (masterSummary(p[0])) return masterBinder(masterBySlug(p[0]), +p[1] || 1);
      return home();
  }
}
window.addEventListener('hashchange', route);
window.addEventListener('popstate', () => { if (!$modal.hidden && !(history.state && history.state.modal)) closeCard(true); });

fetch('data.json', {cache: 'no-cache'}).then(r => r.json()).then(d => { D = d; route(); })
  .catch(() => { $app.innerHTML = '<div class="empty-msg">😢 Could not load the cards. Check the internet and try again.</div>'; });
const hdrMusic = document.getElementById('hdrMusic');
if (hdrMusic) hdrMusic.addEventListener('click', () => {
  if (window.FentonGames) return;
  loadGames().then(() => { if (hdrMusic) hdrMusic.click(); }).catch(() => {});
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
