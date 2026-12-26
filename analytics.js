/* Fenton analytics widgets. Vanilla SVG. Loaded on demand by app.js. */
window.FentonAnalytics = (() => {
'use strict';
const PAL = ['#e3350d','#2a75bb','#ffcb05','#3cb44b','#911eb4','#f58231','#46f0f0','#f032e6','#bcf60c','#fabebe','#008080','#e6beff','#9a6324','#800000','#aaffc3','#808000'];
let psa = null, psaPromise = null;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = v => v == null ? '—' : '$' + Number(v).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const money0 = v => v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US');

function loadPsa() {
  if (psa) return Promise.resolve(psa);
  if (!psaPromise) {
    psaPromise = fetch('psa_history.json', {cache: 'no-cache'}).then(r => {
      if (!r.ok) throw new Error('psa history');
      return r.json();
    }).then(j => { psa = j; return psa; }).catch(err => { psaPromise = null; throw err; });
  }
  return psaPromise;
}

function ring(have, total) {
  const pc = total ? have / total : 0;
  const r = 36, c = 2 * Math.PI * r;
  return `<svg class="ax-ring" viewBox="0 0 92 92" role="img" aria-label="${have} of ${total}">
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="#eee" stroke-width="10"/>
    <circle cx="46" cy="46" r="${r}" fill="none" stroke="#2e9e44" stroke-width="10" stroke-linecap="round"
      stroke-dasharray="${(c * pc).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 46 46)"/>
    <text x="46" y="44" text-anchor="middle" font-size="16" font-weight="900" fill="#1e1e1e">${have}/${total}</text>
    <text x="46" y="60" text-anchor="middle" font-size="13" font-weight="800" fill="#444">${Math.round(pc * 100)}%</text>
  </svg>`;
}

function masterStats(D) {
  const parts = ['30th Celebration', 'Classic Collection'].map(n => D.sets.find(s => s.name === n)).filter(Boolean);
  const have = parts.reduce((a, s) => a + s.have, 0), size = parts.reduce((a, s) => a + s.size, 0);
  return {have, size};
}

function wishList(D) {
  const pockets = Object.fromEntries((D.wish_pockets || []).map(w => [w.id, w]));
  return (D.wishlist || []).map(id => {
    const c = D.cards[id], w = pockets[id] || {};
    const href = w.page ? `#/binder/${w.binder}/${w.page}` : '#/wish';
    const where = w.page ? `Binder page ${w.page} · pocket ${w.pocket}` : 'Wishlist';
    const tr = c.trend === 'up' ? '➕' : c.trend === 'down' ? '➖' : c.trend === 'new' ? '🆕' : '⏸️';
    return `<a class="ax-row" href="${href}"><span class="ax-sw" style="background:#ffcb05"></span>
      <span><b>${esc(c.name)}</b><span class="meta">${esc(c.set)} · #${esc(c.num)} · ${where}</span></span>
      <span><b>${money(c.price)}</b><span class="meta">${tr} ${c.pct == null ? '' : Math.round(c.pct * 100) + '%'}</span></span></a>`;
  }).join('');
}

function dashboard(D) {
  const t = D.totals, ms = masterStats(D);
  const ch = t.value - t.value_30d, p = t.value_30d ? ch / t.value_30d : 0;
  const share = t.value ? t.extras_value / t.value : 0;
  const extrasIdx = D.binders.findIndex(b => /extras/i.test(b.name));
  return `<section class="ax" id="axDash"><h2>📊 Collection dashboard</h2>
    <div class="ax-kpis">
      <a class="ax-kpi" href="#/value"><span class="k">💰 Total value</span><span class="v">${money(t.value)}</span><span class="s">${t.cards} cards</span></a>
      <a class="ax-kpi" href="#/movers"><span class="k">🕙 30-day change</span><span class="v ${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '+' : '−'}${money(Math.abs(ch))}</span><span class="s">${ch >= 0 ? '+' : '−'}${Math.abs(Math.round(p * 1000) / 10)}%</span></a>
      <a class="ax-kpi ring" href="#/30th-celebration/1">${ring(ms.have, ms.size)}<span><span class="k">⭐ 30th Master Set</span><span class="v">${ms.have} of ${ms.size}</span><span class="s">Tap to open the master binder</span></span></a>
      <a class="ax-kpi" href="#/binder/${extrasIdx >= 0 ? extrasIdx : 1}/1"><span class="k">👯 Extras &amp; duplicates</span><span class="v">${money(t.extras_value)}</span><span class="s">${Math.round(share * 100)}% of ${money(t.value)}</span></a>
      <a class="ax-kpi" href="#/wish"><span class="k">🛒 Wishlist finish</span><span class="v">${t.wish_count} cards</span><span class="s">${money(t.wish_cost)} to finish</span></a>
    </div>
    <details class="ax-wish ax-card" open><summary style="font-weight:900;cursor:pointer">🛒 The ${t.wish_count} cards left · ${money(t.wish_cost)}</summary>
      <div class="ax-rows" style="margin-top:8px">${wishList(D)}</div>
    </details>
  </section>`;
}

function groups(D, mode) {
  const map = new Map();
  for (const c of Object.values(D.cards)) {
    if (!(c.qty > 0) || c.price == null) continue;
    const key = mode === 'set' ? (c.set || 'Other') : (c.rarity || 'Other');
    const g = map.get(key) || {name: key, value: 0, cards: 0, copies: 0};
    g.value += c.price * c.qty;
    g.cards += 1;
    g.copies += c.qty;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.value - a.value);
}

function donut(items, total) {
  const cx = 84, cy = 84, r = 62, sw = 26;
  const C = 2 * Math.PI * r;
  let off = 0;
  const arcs = items.map((g, i) => {
    const frac = total ? g.value / total : 0;
    const len = C * frac;
    const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${PAL[i % PAL.length]}" stroke-width="${sw}"
      stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"/>`;
    off += len;
    return el;
  }).join('');
  return `<svg class="ax-donut" viewBox="0 0 168 168" role="img" aria-label="Value breakdown">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f1f1f1" stroke-width="${sw}"/>
    ${arcs}
    <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="16" font-weight="900">${money0(total)}</text>
    <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="12" font-weight="800" fill="#555">collection</text>
  </svg>`;
}

function valueLives(D, mode) {
  const items = groups(D, mode);
  const total = items.reduce((a, g) => a + g.value, 0);
  const rows = items.map((g, i) => {
    const share = total ? g.value / total : 0;
    const href = mode === 'set' ? `#/search/${encodeURIComponent(g.name)}` : `#/search/${encodeURIComponent(g.name)}`;
    return `<a class="ax-row" href="${href}"><span class="ax-sw" style="background:${PAL[i % PAL.length]}"></span>
      <span><b>${esc(g.name)}</b><span class="meta">${g.cards} different · ${g.copies} copies · ${Math.round(share * 1000) / 10}%</span>
      <span class="ax-bar"><i style="width:${Math.max(2, share * 100)}%"></i></span></span>
      <b>${money(g.value)}</b></a>`;
  }).join('');
  return `<section class="ax" id="axLives"><h2>🍩 Where the value lives</h2><div class="ax-card">
    <div class="ax-toggle" role="group" aria-label="Group value">
      <button type="button" data-mode="rarity" class="${mode === 'rarity' ? 'on' : ''}">By rarity</button>
      <button type="button" data-mode="set" class="${mode === 'set' ? 'on' : ''}">By set</button>
    </div>
    <div class="ax-donut-wrap">${donut(items, total)}<div class="ax-rows">${rows}</div></div>
  </div></section>`;
}

function roi(D) {
  const t = D.totals;
  const per = t.packs ? t.value / t.packs : 0;
  const mult = t.spent_msrp ? t.value / t.spent_msrp : 0;
  const prods = [...D.opened].map(o => ({name: (o.product || '').replace('30th Celebration ', ''), packs: (o.qty || 0) * (o.packs_each || 0), qty: o.qty}))
    .sort((a, b) => b.packs - a.packs);
  const max = Math.max(1, ...prods.map(p => p.packs));
  return `<section class="ax" id="axRoi"><h2>📦 Pack return</h2><div class="ax-card">
    <div class="ax-roi">
      <div><span class="k">Packs opened</span><b>${t.packs}</b></div>
      <div><span class="k">MSRP spent</span><b>${money(t.spent_msrp)}</b></div>
      <div><span class="k">Pull value</span><b>${money(t.value)}</b></div>
      <div><span class="k">Per pack · return</span><b>${money(per)}</b><span>${mult.toFixed(1)}× MSRP</span></div>
    </div>
    <div class="ax-hbars">${prods.map(p => `<div class="ax-hbar"><span>${esc(p.name)}</span><span class="ax-track"><i style="width:${p.packs / max * 100}%"></i></span><b>${p.packs}</b></div>`).join('')}</div>
    <p class="s" style="font-weight:800;margin:8px 0 0">Bars are packs from each opened product.</p>
  </div></section>`;
}

function pageStats(D, bi) {
  const b = D.binders[bi];
  return (b.pages || []).map((pg, i) => {
    const slots = pg || [];
    const filled = slots.filter(s => s && s.have).length;
    const present = slots.filter(Boolean).length || 9;
    let value = 0, missing = 0;
    for (const s of slots) {
      if (!s) continue;
      if (!s.have && s.id) missing++;
      const c = s.id && D.cards[s.id];
      if (c && s.have) value += (c.price || 0) * (s.n || 1);
    }
    return {page: i + 1, fill: present ? filled / present : 0, filled, present, value, missing};
  });
}

function heatColor(fill) {
  if (fill >= 0.99) return '#7dce82';
  if (fill >= 0.66) return '#c6e48b';
  if (fill >= 0.33) return '#ffe08a';
  if (fill > 0) return '#ffd0a8';
  return '#f3f3f3';
}

function heatmap(D, bi) {
  bi = bi || 0;
  const tabs = D.binders.map((b, i) => `<button type="button" data-bi="${i}" class="${i === bi ? 'on' : ''}">${esc(b.emoji || '')} ${esc(b.name)}</button>`).join('');
  const pages = pageStats(D, bi);
  const tiles = pages.map(p => `<a class="ax-page${p.missing ? ' miss' : ''}" href="#/binder/${bi}/${p.page}" style="background:${heatColor(p.fill)}" aria-label="Page ${p.page}, ${money(p.value)}${p.missing ? ', missing cards' : ''}">
    <span>${p.page}</span><small>${money0(p.value)}</small></a>`).join('');
  return `<section class="ax" id="axHeat"><h2>🗺️ Binder pages</h2><div class="ax-card">
    <div class="ax-tabs">${tabs}</div>
    <div class="ax-heat">${tiles}</div>
    <div class="ax-legend"><span><i style="background:#7dce82"></i>Full</span><span><i style="background:#ffe08a"></i>Partly filled</span><span><i style="background:#f3f3f3"></i>Empty</span><span>❔ missing pocket</span></div>
  </div></section>`;
}

function pulls(D) {
  const list = D.pulls || [];
  if (!list.length) return '';
  return `<section class="ax" id="axPulls"><h2>🎁 Pull history</h2>
    <div class="ax-pulls">${list.map(p => `<a class="ax-pull${p.christmas ? ' xmas' : ''}" href="${p.top_id ? '#/card/' + encodeURIComponent(p.top_id) : '#/opened'}">
      <b>${p.christmas ? '🎄 ' : ''}${esc(p.label)}</b>
      <span class="s">${esc(p.date || '')}</span>
      <div class="v">${money(p.value)}</div>
      <div class="s">${p.cards} card${p.cards === 1 ? '' : 's'} added</div>
      <div class="s">Top: ${esc(p.top)} ${money(p.top_price)}</div>
      <div class="s">${p.wish ? `🛒 ${p.wish} wishlist hit${p.wish === 1 ? '' : 's'}` : 'No wishlist hits'}</div>
    </a>`).join('')}</div></section>`;
}

function mountValue(D) {
  const app = document.getElementById('app');
  if (!app || document.getElementById('axDash')) return;
  const hero = app.querySelector('.hero');
  const html = dashboard(D);
  if (hero) hero.insertAdjacentHTML('afterend', html);
  else app.insertAdjacentHTML('afterbegin', html);
  const anchor = app.querySelector('#axDash');
  anchor.insertAdjacentHTML('afterend', valueLives(D, 'rarity') + roi(D) + heatmap(D, 0) + pulls(D));
  bindValue(D);
  annotateLifetime();
}

function bindValue(D) {
  document.querySelectorAll('#axLives [data-mode]').forEach(b => b.onclick = () => {
    const box = document.getElementById('axLives');
    box.outerHTML = valueLives(D, b.dataset.mode);
    bindValue(D);
  });
  document.querySelectorAll('#axHeat [data-bi]').forEach(b => b.onclick = () => {
    const box = document.getElementById('axHeat');
    box.outerHTML = heatmap(D, +b.dataset.bi || 0);
    bindValue(D);
  });
}

function annotateLifetime() {
  const ranges = document.getElementById('valRanges');
  if (!ranges || ranges.dataset.ax) return;
  ranges.dataset.ax = '1';
  const note = document.createElement('p');
  note.className = 'ax-note';
  note.id = 'axLifeNote';
  note.hidden = true;
  note.textContent = 'The Lifetime chart starts on Sep 14, before early prices were corrected. That first point is much higher, so the drop right after it is a price correction, not cards losing their value.';
  ranges.insertAdjacentElement('afterend', note);
  const sync = () => {
    const on = ranges.querySelector('[data-range="LT"].on');
    note.hidden = !on;
  };
  ranges.addEventListener('click', () => setTimeout(sync, 0));
  sync();
}

function spark(pts, up) {
  if (!pts || pts.length < 2) return '';
  const w = 72, h = 28, p = 2;
  const vals = pts.map(x => x[1]);
  const mn = Math.min(...vals), mx = Math.max(...vals), rg = (mx - mn) || 1;
  const line = pts.map((pt, i) => `${(p + i * (w - 2 * p) / (pts.length - 1)).toFixed(1)},${(p + (h - 2 * p) * (1 - (pt[1] - mn) / rg)).toFixed(1)}`).join(' ');
  return `<svg class="ax-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${line}" fill="none" stroke="${up ? '#1f9d4a' : '#d23b3b'}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function seriesFor(PH, id) {
  const arr = (PH && PH.ph && PH.ph[id]) || [];
  const dates = (PH && PH.dates) || [];
  const out = [];
  for (let i = 0; i < dates.length; i++) if (arr[i] != null) out.push([dates[i], arr[i]]);
  return out;
}

function sliceDays(pts, days) {
  if (!pts.length) return pts;
  const end = pts[pts.length - 1][0];
  const cut = new Date(end + 'T12:00:00');
  cut.setDate(cut.getDate() - days);
  const iso = cut.toISOString().slice(0, 10);
  const s = pts.filter(p => p[0] >= iso);
  return s.length >= 2 ? s : pts.slice(-2);
}

function volatility(pts) {
  if (!pts || pts.length < 2) return ['steady', 'Steady'];
  const vals = pts.map(p => p[1]).filter(v => v > 0);
  if (vals.length < 2) return ['steady', 'Steady'];
  const mn = Math.min(...vals), mx = Math.max(...vals);
  const mid = (mn + mx) / 2 || 1;
  const range = (mx - mn) / mid;
  if (range < 0.15) return ['steady', 'Steady'];
  if (range < 0.45) return ['active', 'Active'];
  return ['swing', 'Big Swings'];
}

function mountMovers(D, PH) {
  const app = document.getElementById('app');
  if (!app) return;
  let days = +(sessionStorage.getItem('axMoveDays') || 30);
  if (days !== 7 && days !== 30) days = 30;
  const bar = document.createElement('div');
  bar.className = 'ax-toggle';
  bar.id = 'axMoveDays';
  bar.innerHTML = `<button type="button" data-d="7" class="${days === 7 ? 'on' : ''}">7 days</button><button type="button" data-d="30" class="${days === 30 ? 'on' : ''}">30 days</button>`;
  const seg = app.querySelector('.seg');
  if (seg) seg.insertAdjacentElement('afterend', bar);
  else app.insertAdjacentElement('afterbegin', bar);
  const paint = () => {
    app.querySelectorAll('.list .row[data-card]').forEach(rowEl => {
      const id = rowEl.dataset.card;
      const pts = sliceDays(seriesFor(PH, id), days);
      const up = pts.length >= 2 ? pts[pts.length - 1][1] >= pts[0][1] : true;
      const vol = volatility(seriesFor(PH, id));
      const rt = rowEl.querySelector('.rt');
      if (!rt || rt.querySelector('.ax-spark')) return;
      rt.insertAdjacentHTML('afterbegin', spark(pts, up));
      const sm = rowEl.querySelector('.mid');
      if (sm && !sm.querySelector('.ax-vol')) sm.insertAdjacentHTML('beforeend', `<span class="ax-vol ${vol[0]}">${vol[1]}</span>`);
    });
  };
  paint();
  bar.querySelectorAll('button').forEach(b => b.onclick = () => {
    sessionStorage.setItem('axMoveDays', b.dataset.d);
    days = +b.dataset.d;
    bar.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    app.querySelectorAll('.ax-spark,.ax-vol').forEach(n => n.remove());
    paint();
  });
}

function mountGrading(D) {
  const app = document.getElementById('app');
  if (!app || document.getElementById('axScatter')) return;
  const pts = Object.values(D.cards).filter(c => c.qty > 0 && c.psa != null && c.price != null && c.verdict);
  if (!pts.length) return;
  const W = 360, H = 260, P = 36;
  const maxX = Math.max(...pts.map(c => c.price)) || 1;
  const maxY = Math.max(...pts.map(c => c.psa)) || 1;
  const x = v => P + (W - P - 12) * (v / maxX);
  const y = v => 12 + (H - 40) * (1 - v / maxY);
  const col = v => v === 'gem' ? '#1f9d4a' : v === 'maybe' ? '#e0a100' : '#8a8a8a';
  const dots = pts.map(c => {
    const r = 4 + Math.min(10, Math.sqrt(c.psa_sales || 1) * 2);
    return `<circle class="ax-dot" data-card="${esc(c.id)}" cx="${x(c.price).toFixed(1)}" cy="${y(c.psa).toFixed(1)}" r="${r.toFixed(1)}" fill="${col(c.verdict)}" fill-opacity=".82" stroke="#1e1e1e" stroke-width="1.5" tabindex="0"><title>${esc(c.name)}</title></circle>`;
  }).join('');
  const html = `<section class="ax" id="axScatter"><h2>💎 Grading map</h2><div class="ax-card">
    <p style="font-weight:800;margin:0 0 6px">Raw price across, PSA 10 price up. Bigger dots have more PSA 10 sales.</p>
    <svg class="ax-scatter" viewBox="0 0 ${W} ${H}" role="img" aria-label="PSA 10 versus raw price">
      <line x1="${P}" y1="${H - 24}" x2="${W - 8}" y2="${H - 24}" stroke="#1e1e1e" stroke-width="2"/>
      <line x1="${P}" y1="8" x2="${P}" y2="${H - 24}" stroke="#1e1e1e" stroke-width="2"/>
      <text x="${P}" y="${H - 6}" font-size="11" font-weight="800">$0</text>
      <text x="${W - 8}" y="${H - 6}" text-anchor="end" font-size="11" font-weight="800">${money0(maxX)} raw</text>
      <text x="4" y="16" font-size="11" font-weight="800">${money0(maxY)}</text>
      ${dots}
    </svg>
    <div class="ax-legend"><span><i style="background:#1f9d4a"></i>💎 Worth it</span><span><i style="background:#e0a100"></i>🤔 Maybe</span><span><i style="background:#8a8a8a"></i>❌ Not worth it</span></div>
    <div class="ax-read" id="axRead">Tap a dot to see that card.</div>
  </div></section>`;
  const h1 = app.querySelector('h1');
  if (h1) h1.insertAdjacentHTML('afterend', html);
  else app.insertAdjacentHTML('afterbegin', html);
  app.querySelectorAll('.ax-dot').forEach(dot => {
    const show = () => {
      const c = D.cards[dot.dataset.card];
      const read = document.getElementById('axRead');
      if (!c || !read) return;
      app.querySelectorAll('.ax-dot').forEach(d => d.setAttribute('stroke-width', d === dot ? '4' : '1.5'));
      read.innerHTML = `<b>${esc(c.name)}</b> · raw ${money(c.price)} · PSA 10 ${money(c.psa)} · ${c.psa_sales} sale${c.psa_sales === 1 ? '' : 's'}
        <button type="button" class="btn white" data-card="${esc(c.id)}" style="margin-left:6px">Open card</button>`;
    };
    dot.addEventListener('click', show);
    dot.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } });
  });
}

function mountBinders(D) {
  const app = document.getElementById('app');
  if (!app || document.getElementById('axHeat')) return;
  app.insertAdjacentHTML('beforeend', heatmap(D, 0));
  bindValue(D);
}

function psaSvg(pts) {
  const w = 280, h = 64, p = 8;
  const vals = pts.map(x => x[1]);
  const mn = Math.min(...vals), mx = Math.max(...vals), rg = (mx - mn) || 1;
  const line = pts.map((pt, i) => `${(p + i * (w - 2 * p) / Math.max(1, pts.length - 1)).toFixed(1)},${(p + (h - 2 * p) * (1 - (pt[1] - mn) / rg)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="PSA 10 weekly trend"><polyline points="${line}" fill="none" stroke="#2a75bb" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>
    <div style="font-weight:800;font-size:13px">${esc(pts[0][0])} ${money(pts[0][1])} → ${esc(pts[pts.length - 1][0])} ${money(pts[pts.length - 1][1])}</div>`;
}

function mountCard(id) {
  loadPsa().then(data => {
    const pts = (data.cards && data.cards[id]) || [];
    if (pts.length < 2) return;
    const modal = document.getElementById('modal');
    if (!modal || modal.hidden || modal.querySelector('.ax-psa')) return;
    const badge = [...modal.querySelectorAll('.stat')].find(el => /PSA 10/.test(el.textContent));
    const box = document.createElement('div');
    box.className = 'ax-psa';
    box.innerHTML = `<div style="font-weight:900">🏅 PSA 10 weekly trend</div>${psaSvg(pts)}`;
    if (badge) badge.insertAdjacentElement('afterend', box);
    else modal.querySelector('.stats')?.appendChild(box);
  }).catch(() => {});
}

return {mountValue, mountMovers, mountGrading, mountBinders, mountCard, loadPsa};
})();
