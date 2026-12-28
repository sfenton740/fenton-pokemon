#!/usr/bin/env python3
"""Build /workspace/site/data.json for the Fenton Family Pokémon website.

Inputs (all on the box, nothing paid, no network needed):
  /workspace/collection/collection.json        cards (kept in sync with the Google Sheet 'All Cards' tab by the daily routine)
  /workspace/collection/price_history/*.csv    daily price snapshots (value-over-time chart)
  /workspace/site/sheet_cache/*.json           small copies of sheet tabs that rarely change
                                               (Opened Products, Sets & Binders, PSA settings) - see README
Usage:  python3 /workspace/site/build_data.py [--check]
  --check  also assert the totals the sheet shows ($ value, cards) and print a summary.
"""
import json, os, re, csv, glob, sys, datetime, collections

SITE = os.path.dirname(os.path.abspath(__file__))
COLL = '/workspace/collection/collection.json'
HIST = '/workspace/collection/price_history'
CACHE = os.path.join(SITE, 'sheet_cache')

def load(name): return json.load(open(os.path.join(CACHE, name + '.json')))

def num(x):
    try: return float(x)
    except (TypeError, ValueError): return None

def img(url, size='200w'):
    m = re.search(r'/product/(\d+)', url or '')
    return f'https://tcgplayer-cdn.tcgplayer.com/product/{m.group(1)}_{size}.jpg' if m else ''

def numkey(n):
    m = re.match(r'(\d+)', str(n or ''))
    return (0, int(m.group(1)), str(n)) if m else (1, 0, str(n))


PRE_MASTER = os.path.join(SITE, 'prismatic_master.json')
DLR_MASTER = os.path.join(SITE, 'delta_reign_master.json')
PBL_MASTER = os.path.join(SITE, 'pitch_black_master.json')
ASC_MASTER = os.path.join(SITE, 'ascended_heroes_master.json')
C30_MASTER = os.path.join(SITE, '30th_celebration_master.json')

def pre_variant_of(row):
    """Which master-binder variant a collection row is. Prefer the card name;
    the note is only used for a clear ID ('Reverse Holofoil (', 'Variant: Holofoil (',
    'Variant: Normal ('). Notes also mention patterns they ruled out, so we don't
    scan them loosely."""
    name = row.get('name') or ''
    nl = name.lower()
    if 'master ball' in nl: return 'master'
    if 'energy symbol' in nl: return 'energy'
    if 'friend ball' in nl: return 'friendball'
    if 'love ball' in nl: return 'loveball'
    if 'quick ball' in nl: return 'quickball'
    if 'dusk ball' in nl: return 'duskball'
    if 'team rocket pattern' in nl or '(team rocket)' in nl: return 'rocket'
    if 'poke ball' in nl or 'poké ball' in nl: return 'pokeball'
    if re.search(r'reverse\s*holo', nl): return 'reverse'
    if re.search(r'\(holofoil\)', nl): return 'holo'
    if re.search(r'\((?:normal|regular)\)', nl): return 'regular'
    note = row.get('note') or ''
    if re.search(r'Reverse Holo(?:foil)?\s*\(', note, re.I): return 'reverse'
    if re.search(r'Variant:\s*Holofoil\s*\(', note, re.I): return 'holo'
    if re.search(r'Variant:\s*Normal\s*\(', note, re.I): return 'regular'
    if re.search(r'Poke Ball Pattern', note, re.I) and 'not a ball-pattern' not in note.lower():
        return 'pokeball'
    if re.search(r'Master Ball Pattern', note, re.I): return 'master'
    return None

def row_in_master_set(row, codes, name_needles):
    code = (row.get('set_code') or '').upper()
    setn = (row.get('set_name') or row.get('set') or '').lower()
    if code in codes:
        return True
    return any(n in setn for n in name_needles)

def build_set_master(rows, catalog_path, codes, name_needles, defaults):
    if not os.path.exists(catalog_path):
        return None
    cat = json.load(open(catalog_path))
    by_key = {(p['pid'], p['variant']): p for p in cat['pockets']}
    by_pid = collections.defaultdict(list)
    for p in cat['pockets']:
        by_pid[p['pid']].append(p['variant'])
    have_keys = set()
    where = {}
    cid_of = {}
    doubtful = []
    extras = collections.Counter()
    for r in rows:
        if not r.get('owned_qty'):
            continue
        if not row_in_master_set(r, codes, name_needles):
            continue
        try:
            pid = int(r.get('tcgplayer_product_id') or 0)
        except (TypeError, ValueError):
            pid = 0
        if not pid:
            doubtful.append(dict(name=r.get('name'), num=r.get('number'), reason='no tcgplayer product id'))
            continue
        var = pre_variant_of(r)
        if var is None:
            opts = by_pid.get(pid) or []
            if len(opts) == 1:
                var = opts[0]
            else:
                doubtful.append(dict(name=r.get('name'), num=r.get('number'), pid=pid,
                                     reason='could not tell which variant', options=opts,
                                     where=r.get('binder'), page=r.get('page'), pocket=r.get('slot_num')))
                continue
        key = (pid, var)
        if key not in by_key:
            doubtful.append(dict(name=r.get('name'), num=r.get('number'), pid=pid, variant=var,
                                 reason='no matching master-set pocket', options=by_pid.get(pid)))
            continue
        qty = r.get('owned_qty') or 0
        if key in have_keys:
            extras[key] += qty
            continue
        have_keys.add(key)
        if qty > 1:
            extras[key] += qty - 1
        w = (r.get('binder') or '')
        if r.get('page') and r.get('slot_num'):
            w = f"{w} · Page {r['page']} · Pocket {r['slot_num']}"
        where[key] = w
        cid_of[key] = r.get('card_id')
    # rebuild pages with have/where
    n_pages = cat['totals']['pages']
    pages = [[None] * 9 for _ in range(n_pages)]
    owned = []
    vhave = collections.Counter()
    for p0 in cat['pockets']:
        key = (p0['pid'], p0['variant'])
        have = key in have_keys
        slot = dict(pid=p0['pid'], name=p0['name'], num=p0['num'], n=p0['n'],
                    variant=p0['variant'], variant_label=p0['variant_label'],
                    rarity=p0['rarity'], img=p0['img'], big=p0['big'], url=p0['url'],
                    page=p0['page'], pocket=p0['pocket'], have=have,
                    section=p0.get('section') or '', section_label=p0.get('section_label') or '')
        if have:
            slot['where'] = where.get(key) or ''
            slot['cid'] = cid_of.get(key) or ''
            extra_n = extras.get(key, 0)
            if extra_n:
                slot['extras'] = extra_n
            vhave[p0['variant']] += 1
            owned.append(dict(name=p0['name'], num=p0['num'], variant=p0['variant'],
                              variant_label=p0['variant_label'], page=p0['page'],
                              pocket=p0['pocket'], img=p0['img'], cid=slot.get('cid') or '',
                              where=slot.get('where') or '', extras=extra_n))
        pages[p0['page'] - 1][p0['pocket'] - 1] = slot
    variants = [dict(id=v['id'], label=v['label'], size=v['size'], have=vhave[v['id']]) for v in cat['variants']]
    shave = collections.Counter()
    for p0 in cat['pockets']:
        if (p0['pid'], p0['variant']) in have_keys:
            shave[p0.get('section') or ''] += 1
    sections = [dict(s, have=shave[s['id']]) for s in (cat.get('sections') or [])]
    return dict(name=cat.get('name') or defaults['name'],
                emoji=cat.get('emoji') or defaults['emoji'],
                slug=cat.get('slug') or defaults['slug'],
                guide=cat.get('guide') or defaults.get('guide') or cat.get('slug') or defaults.get('slug') or '',
                code=cat.get('code') or defaults.get('code') or '',
                desc=defaults.get('desc') or cat.get('rule') or '',
                rule=cat['rule'], have=len(have_keys), total=cat['totals']['pockets'],
                pages_n=n_pages, empty=cat['totals']['empty_pockets'],
                variants=variants, sections=sections, pages=pages, owned=owned, doubtful=doubtful)


IMG200 = 'https://tcgplayer-cdn.tcgplayer.com/product/{pid}_200w.jpg'
IMG400 = 'https://tcgplayer-cdn.tcgplayer.com/product/{pid}_400w.jpg'
MASTER_FILES = (
    ('c30', 'c30_master', 'master_c30.json'),
    ('pre', 'pre_master', 'master_pre.json'),
    ('dlr', 'dlr_master', 'master_dlr.json'),
    ('pbl', 'pbl_master', 'master_pbl.json'),
    ('asc', 'asc_master', 'master_asc.json'),
)

def _dump(name, obj):
    with open(os.path.join(SITE, name), 'w') as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(',', ':'))

def _compact_slot(s):
    if not s:
        return s
    s = dict(s)
    pid = s.get('pid')
    if pid:
        if s.get('img') == IMG200.format(pid=pid):
            s.pop('img', None)
        if s.get('big') == IMG400.format(pid=pid):
            s.pop('big', None)
        url = s.get('url') or ''
        if url == f'https://www.tcgplayer.com/product/{pid}' or url.startswith(f'https://www.tcgplayer.com/product/{pid}/'):
            s.pop('url', None)
    return s

def compact_master(M):
    if not M:
        return M
    M = dict(M)
    pages = []
    for pg in M.get('pages') or []:
        pages.append([_compact_slot(s) for s in pg])
    M['pages'] = pages
    owned = []
    for o in M.get('owned') or []:
        o = dict(o)
        try:
            slot = (M['pages'][o['page'] - 1] or [])[o['pocket'] - 1]
        except Exception:
            slot = None
        pid = (slot or {}).get('pid')
        if pid:
            o['pid'] = pid
            if o.get('img') == IMG200.format(pid=pid):
                o.pop('img', None)
        owned.append(o)
    if 'owned' in M:
        M['owned'] = owned
    M['compact'] = 1
    return M


def build_pulls(rows, cards):
    groups = {}
    for r in rows:
        pf = r.get('photo_file') or ''
        note = r.get('note') or ''
        m = re.search(r'pull(\d+)', pf, re.I) or re.search(r'\bPull\s+(\d+)\b', note)
        if not m:
            continue
        n = int(m.group(1))
        groups.setdefault(n, []).append(r)
    pulls = []
    months = dict(Jan=1, Feb=2, Mar=3, Apr=4, May=5, Jun=6, Jul=7, Aug=8, Sep=9, Oct=10, Nov=11, Dec=12)
    for n, rs in groups.items():
        date = None
        for r in rs:
            dm = re.search(r'(20\d{6})', r.get('photo_file') or '')
            if dm:
                raw = dm.group(1)
                date = f'{raw[:4]}-{raw[4:6]}-{raw[6:]}'
                break
        if not date:
            for r in rs:
                dm = re.search(r'(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2}),\s+(20\d\d)', r.get('note') or '')
                if dm:
                    date = f"{dm.group(3)}-{months[dm.group(1)]:02d}-{int(dm.group(2)):02d}"
                    break
        cards_added = 0
        value = 0.0
        top = None
        wish = 0
        for r in rs:
            qty = r.get('owned_qty') or 0
            if qty <= 0:
                continue
            cid = r.get('card_id')
            price = None
            if cid in cards and cards[cid].get('price') is not None:
                price = cards[cid]['price']
            elif r.get('market_price') not in (None, ''):
                price = num(r.get('market_price'))
            cards_added += qty
            value += (price or 0) * qty
            if top is None or (price or 0) > (top[1] or 0):
                top = (r.get('name') or '', price or 0, cid)
            if re.search(r'wishlist hit|was on (the )?wishlist', r.get('note') or '', re.I):
                wish += 1
        label = f'Christmas Pull {n}' if n >= 35 else f'Pull {n}'
        pulls.append(dict(
            n=n, label=label, date=date, cards=cards_added, value=round(value, 2),
            top=(top[0] if top else ''), top_price=round(top[1], 2) if top else None,
            top_id=(top[2] if top else None), wish=wish, christmas=n >= 35,
        ))
    pulls.sort(key=lambda p: p['n'], reverse=True)
    return pulls

def build_psa_history():
    folder = '/workspace/collection/psa_history'
    series = {}
    dates = []
    for path in sorted(glob.glob(os.path.join(folder, '*.csv'))):
        day = os.path.splitext(os.path.basename(path))[0]
        if not re.match(r'20\d\d-\d\d-\d\d$', day):
            continue
        dates.append(day)
        with open(path, newline='') as fh:
            for row in csv.DictReader(fh):
                cid = row.get('card_id')
                price = num(row.get('psa10_price'))
                if not cid or price is None:
                    continue
                series.setdefault(cid, []).append([day, round(price, 2)])
    return dict(dates=dates, cards=series)

def wishlist_pockets(binders, wishlist):
    found = {}
    for bi, b in enumerate(binders or []):
        for pi, pg in enumerate(b.get('pages') or [], 1):
            for si, slot in enumerate(pg or [], 1):
                if slot and slot.get('id') in wishlist and slot.get('id') not in found:
                    found[slot['id']] = dict(binder=bi, page=pi, pocket=si)
    out = []
    for cid in wishlist:
        item = dict(id=cid)
        item.update(found.get(cid) or {})
        out.append(item)
    return out

def write_split(out, ph, dates):
    """Core data.json without price history or master layouts, plus lazy files."""
    masters = []
    for key, field, fname in MASTER_FILES:
        M = out.get(field)
        if M:
            masters.append(dict(key=key, name=M.get('name'), emoji=M.get('emoji'), slug=M.get('slug'),
                                guide=M.get('guide'), have=M.get('have'), total=M.get('total'), file=fname))
            _dump(fname, compact_master(M))
        out.pop(field, None)
    out.pop('ph', None)
    out['masters'] = masters
    _dump('data.json', out)
    _dump('price_history.json', dict(dates=dates, ph=ph))
    _dump('psa_history.json', build_psa_history())

def check_split(card_count):
    core = json.load(open(os.path.join(SITE, 'data.json')))
    assert 'ph' not in core, 'data.json still has ph'
    for _, field, _ in MASTER_FILES:
        assert field not in core, f'data.json still has {field}'
    assert len(core.get('cards') or {}) >= 1
    assert core['totals']['cards'] == card_count
    assert isinstance(core.get('masters'), list) and len(core['masters']) == 5
    hist = json.load(open(os.path.join(SITE, 'price_history.json')))
    assert hist.get('dates') == core.get('dates')
    assert isinstance(hist.get('ph'), dict) and hist['ph']
    psa = json.load(open(os.path.join(SITE, 'psa_history.json')))
    assert isinstance(psa.get('cards'), dict) and psa['cards']
    assert isinstance(core.get('pulls'), list) and core['pulls']
    assert core['pulls'][0]['n'] >= core['pulls'][-1]['n']
    for key, field, fname in MASTER_FILES:
        M = json.load(open(os.path.join(SITE, fname)))
        assert M.get('compact') == 1, fname
        assert M.get('pages'), fname
        summary = next(m for m in core['masters'] if m['key'] == key)
        assert summary['slug'] == M.get('slug') and summary['have'] == M.get('have') and summary['total'] == M.get('total')
        for pg in M['pages']:
            for slot in pg:
                if not slot:
                    continue
                pid = slot.get('pid')
                assert pid, fname
                assert 'img' not in slot and 'big' not in slot and 'url' not in slot, (fname, slot.get('name'))

def main():
    data = json.load(open(COLL)); rows = data['cards']
    S = load('settings'); sets_cfg = load('sets'); binders_cfg = load('binders'); opened = load('opened_products')

    # ---------- one entry per distinct card (Card ID) ----------
    cards = collections.OrderedDict()
    for i, r in enumerate(rows):
        cid = r['card_id']
        if cid not in cards:
            price = num(r.get('market_price'))
            base = num(r.get('baseline_30d_price'))
            # trend: same rule as sheet col AD
            if base is None or price is None: trend, chg, pct = 'new', None, None
            else:
                chg = round(price - base, 2); pct = (price / base - 1) if base else None
                if abs(chg) < S['trend_min_dollars'] or (pct is not None and abs(pct) <= S['trend_pct']): trend = 'same'
                else: trend = 'up' if chg > 0 else 'down'
            # PSA 10
            psa = num(r.get('psa10_price')); gain = None; verdict = None; tier = None
            m = re.search(r'(\d+)\s+PSA 10 sale', r.get('psa10_asof') or ''); sales = int(m.group(1)) if m else 0
            if psa is not None and price is not None:
                fee = None
                for lo, f, label in S['psa_tiers']:
                    if psa >= lo: fee, tier = f, label
                if fee is not None:
                    gain = round(psa - price - fee - S['return_ship_per_card'], 2)
                    if gain >= S['gem_min_gain'] and psa >= S['gem_min_multiple'] * price and sales >= S['gem_min_sales']: verdict = 'gem'
                    elif gain > 0: verdict = 'maybe'
                    else: verdict = 'no'
            cards[cid] = dict(id=cid, name=r['name'], num=r.get('number') or '', set=r.get('set_name') or '',
                code=r.get('set_code') or '', rarity=r.get('rarity') or '', price=price,
                img=r.get('image_url') or img(r.get('tcgplayer_url')), big=img(r.get('tcgplayer_url'), '400w') or r.get('image_url'),
                url=r.get('tcgplayer_url') or '', qty=0, base=base, base_date=r.get('baseline_30d_date'),
                chg=chg, pct=None if pct is None else round(pct, 4), trend=trend,
                psa=psa, psa_text=None if psa is not None else (r.get('psa10_price') or None), psa_sales=sales,
                psa_url=r.get('psa10_url') or '', psa_asof=(r.get('psa10_asof') or '')[:10], gain=gain, verdict=verdict, tier=tier,
                where=[], row=i + 2)
        c = cards[cid]; q = r.get('owned_qty') or 0; c['qty'] += q
        if q and r.get('binder'):
            w = r['binder'] + (f" · Page {r['page']} · Pocket {r['slot_num']}" if r.get('page') and r.get('slot_num') else '')
            c['where'].append(w)
    cl = list(cards.values())

    # ---------- binders ----------
    binders = []
    for b in binders_cfg:
        brows = [r for r in rows if r.get('binder') == b['name']]
        pages = collections.defaultdict(lambda: [None] * 9)
        # Grouped binders (e.g. 30th Bulk) are boxes, not pocket binders: their Page column is only the collector # (sort hint),
        # so they always use the grouped layout. (Bug fixed Nov 2, 2026: Bulk rows with Page = collector # but no Slot made
        # the whole Bulk view render 0 pages.)
        paged = not b.get('group_copies') and any(r.get('page') and r.get('slot_num') for r in brows)
        if paged:
            spill = []   # rows of a pocket binder with no page/pocket (e.g. display-case cards): shown after the last page
            for r in brows:
                pg, sl = r.get('page'), r.get('slot_num')
                if pg and sl and pages[int(pg)][int(sl) - 1] is None:
                    pages[int(pg)][int(sl) - 1] = dict(id=r['card_id'], have=bool(r.get('owned_qty')))
                else:
                    if pg and sl: print(f"WARNING: {b['name']} page {pg} pocket {sl} used twice (row {rows.index(r) + 2})", file=sys.stderr)
                    spill.append(dict(id=r['card_id'], have=bool(r.get('owned_qty'))))
            npages = max([b.get('pages') or 0] + list(pages))
            plist = [pages[p] if p in pages else [None] * 9 for p in range(1, npages + 1)]
            for k in range(0, len(spill), 9):
                chunk = spill[k:k + 9]; plist.append(chunk + [None] * (9 - len(chunk)))
        else:   # no pages (loose pulls / bulk box): lay them out 9 per page in list order
            plist = []
            if b.get('group_copies'):   # one tile per card, with a copy count (e.g. 30th Bulk)
                grp = collections.OrderedDict()
                for r in brows:
                    g = grp.setdefault(r['card_id'], dict(id=r['card_id'], have=False, n=0))
                    g['n'] += r.get('owned_qty') or 0; g['have'] = g['have'] or bool(r.get('owned_qty'))
                items = list(grp.values())
                if b.get('sort') == 'number':   # main set by collector #, then Classic Collection etc.
                    first = {r['card_id']: r for r in reversed(brows)}
                    items.sort(key=lambda g: (first[g['id']].get('set_name') != '30th Celebration', numkey(first[g['id']].get('number'))))
            else:
                items = [dict(id=r['card_id'], have=bool(r.get('owned_qty'))) for r in brows]
            for k in range(0, len(items), 9):
                chunk = items[k:k + 9]
                plist.append(chunk + [None] * (9 - len(chunk)))
        owned = [r for r in brows if r.get('owned_qty')]
        binders.append(dict(name=b['name'], emoji=b['emoji'], desc=b['desc'], loose=not paged,
            cards=sum(r['owned_qty'] for r in owned), missing=sum(1 for r in brows if not r.get('owned_qty')),
            value=round(sum((num(r['market_price']) or 0) * r['owned_qty'] for r in owned), 2), pages=plist,
            grouped=bool(b.get('group_copies')), distinct=len({r['card_id'] for r in owned})))

    # ---------- sets ----------
    sets = []
    for s in sets_cfg:
        sc = [c for c in cl if c['set'] == s['name']]   # binder order for sets like Classic Collection
        if s.get('order') != 'binder': sc.sort(key=lambda c: numkey(c['num']))
        if not sc: continue
        have = [c for c in sc if c['qty'] > 0]
        size = s.get('size') or len(sc)
        value_all = round(sum((c['price'] or 0) * c['qty'] for c in sc), 2)
        sets.append(dict(name=s['name'], code=s['code'], size=size, have=len(have), wishlist=s['wishlist'],
            checklist=bool(s.get('size')), released=s.get('released') or '', value=value_all,
            to_finish=round(sum(c['price'] or 0 for c in sc if c['qty'] == 0), 2), cards=[c['id'] for c in sc]))

    # ---------- totals / trend ----------
    owned = [c for c in cl if c['qty'] > 0]
    value = round(sum((num(r['market_price']) or 0) * (r.get('owned_qty') or 0) for r in rows), 2)
    value_base = round(sum((num(r.get('baseline_30d_price')) or num(r['market_price']) or 0) * (r.get('owned_qty') or 0) for r in rows), 2)
    tc = collections.Counter(c['trend'] for c in owned)
    base_dates = collections.Counter(c['base_date'] for c in owned if c['base_date'])

    # value over time + per-card price history from daily snapshots
    # Collection value = today's owned quantities × each day's prices (forward-fill a card's last known price).
    qty = {c['id']: c['qty'] for c in owned}
    day_prices = {}  # date -> {card_id: price}
    for f in sorted(glob.glob(os.path.join(HIST, '20??-??-??.csv'))):
        prices = {}
        with open(f) as fh:
            for r in csv.DictReader(fh):
                p = num(r.get('market_price'))
                if p is not None: prices[r['api_id']] = p
        if prices: day_prices[os.path.basename(f)[:10]] = prices
    dates = sorted(day_prices)
    # ensure today is the last point with current market prices
    today = datetime.date.today().isoformat()
    if not dates or dates[-1] != today:
        today_prices = {c['id']: c['price'] for c in cl if c['price'] is not None}
        day_prices[today] = today_prices; dates = sorted(day_prices)
    last = {}
    history = []
    ph = {c['id']: [] for c in cl}  # parallel to dates; None before a card's first price
    for d in dates:
        prices = day_prices[d]
        for cid, p in prices.items(): last[cid] = p
        # collection value for this day
        history.append([d, round(sum(last.get(k, cards[k]['price'] or 0) * q for k, q in qty.items()), 2)])
        for c in cl:
            cid = c['id']
            if cid in prices: ph[cid].append(round(prices[cid], 4))
            elif cid in last: ph[cid].append(round(last[cid], 4))
            else: ph[cid].append(None)

    # 30th Master Set = 30th Celebration main + Classic Collection (sizes from sets.json)
    mparts = [s for s in sets if s['name'] in ('30th Celebration', 'Classic Collection')]
    master = dict(name='30th Master Set', have=sum(s['have'] for s in mparts), size=sum(s['size'] for s in mparts),
        to_finish=round(sum(s['to_finish'] for s in mparts), 2),
        parts=[dict(name=s['name'], short='Main set' if s['name'] == '30th Celebration' else 'Classic Collection',
                    have=s['have'], size=s['size'], to_finish=s['to_finish'], index=sets.index(s)) for s in mparts])

    pre_master = build_set_master(rows, PRE_MASTER, {'PRE'}, ('prismatic',),
        dict(name='Prismatic Evolutions', emoji='🌈', slug='prismatic',
             desc='Our 3×3 master binder — main cards in number order, then Reverse Holo, Poke Ball, and Master Ball at the back.'))
    dlr_master = build_set_master(rows, DLR_MASTER, {'DLR', 'ME06'}, ('delta reign',),
        dict(name='Delta Reign', emoji='⚔️', slug='delta-reign',
             desc='Our 3×3 master binder — main cards in number order, then Reverse Holos at the back.'))
    pbl_master = build_set_master(rows, PBL_MASTER, {'PBL', 'ME05'}, ('pitch black',),
        dict(name='Pitch Black', emoji='🌑', slug='pitch-black',
             desc='Our 3×3 master binder — main cards in number order, then Reverse Holos at the back.'))
    asc_master = build_set_master(rows, ASC_MASTER, {'ASC'}, ('ascended heroes',),
        dict(name='Ascended Heroes', emoji='🦸', slug='ascended-heroes',
             desc='Our 3×3 master binder — main cards in number order, then Reverse Holo, Energy Symbol, ball patterns, and Team Rocket at the back.'))
    c30_master = build_set_master(rows, C30_MASTER, {'30C', '30C-RGB'}, ('30th celebration',),
        dict(name='30th Celebration', emoji='🎉', slug='30th-celebration', guide='30c', code='30C',
             desc='Our official 3×3 master binder — main cards in number order, then RGB Rares at the back.'))

    wish_sets = {s['name'] for s in sets_cfg if s['wishlist']}
    wishlist = sorted([c['id'] for c in cl if c['qty'] == 0 and c['set'] in wish_sets], key=lambda k: cards[k]['price'] or 0)

    asof = data.get('price_source') or ''
    m = re.match(r'(\d{4}-\d\d-\d\d)', asof)
    out = dict(
        generated=datetime.datetime.now().strftime('%Y-%m-%d %H:%M ET'),
        prices_asof=m.group(1) if m else asof, prices_note='TCGplayer market price (via tcgcsv.com)',
        totals=dict(value=value, value_30d=value_base, cards=sum(c['qty'] for c in owned), different=len(owned),
            extras_value=round(value - sum(c['price'] or 0 for c in owned), 2),
            wish_cost=round(sum(cards[k]['price'] or 0 for k in wishlist), 2), wish_count=len(wishlist),
            packs=sum(o['qty'] * (o['packs_each'] or 0) for o in opened), products=sum(o['qty'] for o in opened),
            spent_msrp=round(sum(o['qty'] * (o.get('msrp') or 0) for o in opened), 2),
            up=tc['up'], down=tc['down'], same=tc['same'], new=tc['new'],
            base_date=base_dates.most_common(1)[0][0] if base_dates else None),
        settings=dict(trend_pct=S['trend_pct'], trend_min=S['trend_min_dollars'], window=S['trend_window_days'],
            psa_tiers=S['psa_tiers'], ship=round(S['return_ship_per_card'], 2), gem_gain=S['gem_min_gain'],
            gem_mult=S['gem_min_multiple'], gem_sales=S['gem_min_sales']),
        dates=dates, history=history, ph=ph, master=master, pre_master=pre_master, dlr_master=dlr_master, pbl_master=pbl_master, asc_master=asc_master, c30_master=c30_master, binders=binders, sets=sets, wishlist=wishlist,
        opened=[dict(o, img=img(o.get('url'))) for o in opened],
        cards={c['id']: c for c in cl})
    out['pulls'] = build_pulls(rows, cards)
    out['wish_pockets'] = wishlist_pockets(binders, wishlist)
    write_split(out, ph, dates)
    t = out['totals']
    print(f"data.json: {len(cl)} cards, value ${t['value']:,.2f} ({t['cards']} cards, {t['different']} different), "
          f"30d ago ${t['value_30d']:,.2f}, up {t['up']} / down {t['down']} / same {t['same']} / new {t['new']}, "
          f"wishlist {t['wish_count']} ${t['wish_cost']:,.2f}, packs {t['packs']}, prices {out['prices_asof']}")
    for s in sets: print(f"  {s['name']}: {s['have']}/{s['size']}")
    print(f"  {master['name']}: {master['have']}/{master['size']} ({master['have']/master['size']:.0%}), ${master['to_finish']:,.2f} to finish")
    for label, M in (('30th Celebration master binder', c30_master), ('Prismatic master binder', pre_master),
                     ('Delta Reign master binder', dlr_master), ('Pitch Black master binder', pbl_master),
                     ('Ascended Heroes master binder', asc_master)):
        if not M: continue
        print(f"  {label}: {M['have']}/{M['total']} pockets, {M['pages_n']} pages")
        for s in M.get('sections') or []:
            print(f"    {s['label']}: pages {s['start_page']}–{s['end_page']} · {s.get('have', 0)}/{s['size']}")
        extra_owned = [o for o in (M.get('owned') or []) if o.get('extras')]
        if extra_owned:
            print(f"    extras: " + ', '.join(f"{o['name']} {o['num']} +{o['extras']}" for o in extra_owned))
        if M.get('owned'):
            for o in M['owned']:
                extra = f" (+{o['extras']} extra)" if o.get('extras') else ''
                print(f"    have: {o['name']} {o['num']} {o['variant_label']} → P{o['page']} Pk{o['pocket']}{extra}")
        if M.get('doubtful'):
            print(f"  WARNING: {len(M['doubtful'])} {M['name']} cards could not be placed in the master binder")
            for d in M['doubtful']:
                opts = d.get('options') or []
                loc = d.get('where') or ''
                if d.get('page') and d.get('pocket'):
                    loc = f"{loc} P{d['page']} Pk{d['pocket']}".strip()
                print(f"    doubtful: {d.get('name')} {d.get('num')} pid={d.get('pid')} {d.get('reason')} options={opts} {loc}".rstrip())

    print(f"  history: {len(dates)} days ({dates[0]} → {dates[-1]}), {sum(1 for a in ph.values() if any(x is not None for x in a))} cards with prices")
    if '--check' in sys.argv:
        assert t['cards'] == sum(r.get('owned_qty') or 0 for r in rows)
        check_split(t['cards'])
        print('check ok')

if __name__ == '__main__':
    main()
