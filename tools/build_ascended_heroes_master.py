#!/usr/bin/env python3
"""Build site/ascended_heroes_master.json — the official 3x3 Ascended Heroes
master-set pocket list (every numbered card 1–295 plus every tcgcsv variant).

Reads a local tcgcsv dump (products.json + prices.json for group 24541).

Layout rule: the 295 base cards (Regular or Holo) come first, in collector
number order 001–295, filling every pocket with no gaps. Then the other
versions, each in its own section and each starting on a fresh page:
plain Reverse Holo (Trainer and Energy cards), Energy Symbol Pattern,
Poke Ball, Friend Ball, Love Ball, Quick Ball, Dusk Ball, then Team Rocket.
Leftover empty pockets appear only at the end of a section.
"""
import json, re, sys, collections, os, datetime

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(SITE, 'ascended_heroes_master.json')

VARIANT_ORDER = ['regular', 'holo', 'reverse', 'energy', 'pokeball', 'friendball', 'loveball', 'quickball', 'duskball', 'rocket']
VARIANT_LABEL = {
    'regular': 'Regular',
    'holo': 'Holo',
    'reverse': 'Reverse Holo',
    'energy': 'Energy Symbol',
    'pokeball': 'Poke Ball',
    'friendball': 'Friend Ball',
    'loveball': 'Love Ball',
    'quickball': 'Quick Ball',
    'duskball': 'Dusk Ball',
    'rocket': 'Team Rocket',
}
PATTERN = {
    'Energy Symbol Pattern': 'energy',
    'Poke Ball': 'pokeball',
    'Friend Ball': 'friendball',
    'Love Ball': 'loveball',
    'Quick Ball': 'quickball',
    'Dusk Ball': 'duskball',
    'Team Rocket': 'rocket',
}

def ext(p, name):
    for e in p.get('extendedData') or []:
        if e.get('name') == name or e.get('displayName') == name:
            return e.get('value')
    return None

def display_name(name):
    n = re.sub(r'\s*\((?:Energy Symbol Pattern|Poke Ball|Friend Ball|Love Ball|Quick Ball|Dusk Ball|Team Rocket)\)\s*$', '', name or '', flags=re.I)
    n = re.sub(r'\s*-\s*\d+/\d+\s*$', '', n).strip()
    return n

def img_size(url, size):
    return re.sub(r'_(?:200|400)w\.jpg$', f'_{size}.jpg', url or '') if url else ''

def classify_product(name):
    m = re.search(r'\(([^)]+)\)\s*$', name or '')
    if m and m.group(1) in PATTERN:
        return PATTERN[m.group(1)]
    return 'base'

def main():
    prod_path, price_path = sys.argv[1], sys.argv[2]
    products = json.load(open(prod_path))['results']
    prices = json.load(open(price_path))['results']
    by_pid = collections.defaultdict(list)
    price_map = {}
    for r in prices:
        by_pid[r['productId']].append(r['subTypeName'])
        price_map[(r['productId'], r['subTypeName'])] = r.get('marketPrice')

    items = []
    skipped = []
    unknown = []
    for p in products:
        num = ext(p, 'Number')
        rarity = ext(p, 'Rarity') or ''
        name = p['name']
        pid = p['productId']
        if not num:
            skipped.append({'pid': pid, 'name': name, 'why': 'no card number (sealed or code card)'})
            continue
        m = re.match(r'(\d+)', str(num))
        if not m:
            skipped.append({'pid': pid, 'name': name, 'num': num, 'why': 'unparseable number'})
            continue
        n = int(m.group(1))
        if n < 1 or n > 295:
            skipped.append({'pid': pid, 'name': name, 'num': num, 'why': 'number outside 1-295'})
            continue
        kind = classify_product(name)
        subs = by_pid.get(pid, [])
        img = p.get('imageUrl') or ''
        base = dict(pid=pid, name=display_name(name), product_name=name,
                    num=num, n=n, rarity=rarity, img=img_size(img, '200w') or img,
                    big=img_size(img, '400w') or img, url=p.get('url') or '')
        if kind == 'base':
            if 'Normal' in subs:
                items.append(dict(base, variant='regular', variant_label=VARIANT_LABEL['regular'],
                                  subtype='Normal', price=price_map.get((pid, 'Normal'))))
            elif 'Holofoil' in subs:
                items.append(dict(base, variant='holo', variant_label=VARIANT_LABEL['holo'],
                                  subtype='Holofoil', price=price_map.get((pid, 'Holofoil'))))
            else:
                skipped.append({'pid': pid, 'name': name, 'num': num, 'subs': subs, 'why': 'base product with no Normal or Holofoil SKU'})
            if 'Reverse Holofoil' in subs:
                items.append(dict(base, variant='reverse', variant_label=VARIANT_LABEL['reverse'],
                                  subtype='Reverse Holofoil', price=price_map.get((pid, 'Reverse Holofoil'))))
        elif kind in VARIANT_LABEL:
            subtype = 'Reverse Holofoil' if 'Reverse Holofoil' in subs else (subs[0] if subs else '')
            items.append(dict(base, variant=kind, variant_label=VARIANT_LABEL[kind],
                              subtype=subtype, price=price_map.get((pid, subtype))))
        else:
            unknown.append(name)

    if unknown:
        raise SystemExit('unknown pattern products: ' + ', '.join(unknown[:10]))

    SECTION_DEFS = [
        ('main', 'Main cards', ('regular', 'holo')),
        ('reverse', 'Reverse Holo', ('reverse',)),
        ('energy', 'Energy Symbol', ('energy',)),
        ('pokeball', 'Poke Ball', ('pokeball',)),
        ('friendball', 'Friend Ball', ('friendball',)),
        ('loveball', 'Love Ball', ('loveball',)),
        ('quickball', 'Quick Ball', ('quickball',)),
        ('duskball', 'Dusk Ball', ('duskball',)),
        ('rocket', 'Team Rocket', ('rocket',)),
    ]
    pages, empty_kept, sections = [], 0, []
    for sid, label, variants in SECTION_DEFS:
        sec_items = [dict(p, section=sid, section_label=label) for p in items if p['variant'] in variants]
        sec_items.sort(key=lambda p: (p['n'], p['pid']))
        if not sec_items:
            continue
        start = len(pages) + 1
        current = []
        for pocket in sec_items:
            current.append(pocket)
            if len(current) == 9:
                pages.append(current)
                current = []
        if current:
            empty_kept += 9 - len(current)
            pages.append(current + [None] * (9 - len(current)))
        sections.append(dict(id=sid, label=label, start_page=start, end_page=len(pages), size=len(sec_items)))

    pockets = []
    for i, page in enumerate(pages, 1):
        for j, slot in enumerate(page, 1):
            if slot is None:
                continue
            slot = dict(slot, page=i, pocket=j)
            pockets.append(slot)
            page[j - 1] = slot

    vcounts = collections.Counter(p['variant'] for p in pockets)
    numbers = sorted({p['n'] for p in pockets})
    missing_nums = [i for i in range(1, 296) if i not in numbers]
    keys = [(p['pid'], p['variant']) for p in pockets]
    assert len(keys) == len(set(keys)), 'duplicate master pockets'

    out = dict(
        source=dict(
            groupId=24541,
            groupName='ME: Ascended Heroes',
            abbreviation='ASC',
            products=os.path.abspath(prod_path),
            prices=os.path.abspath(price_path),
            built=datetime.datetime.now().strftime('%Y-%m-%d %H:%M ET'),
            note='Variants come from tcgcsv.com product/sku data: plain Reverse Holofoil is a SKU of Trainer and Energy base products (180-217). Energy Symbol, Poke Ball, Friend Ball, Love Ball, Quick Ball, Dusk Ball, and Team Rocket patterns are separate Reverse Holofoil products.'),
        slug='ascended-heroes',
        name='Ascended Heroes',
        code='ASC',
        emoji='🦸',
        rule='The first pages are the main cards, in number order from 001 to 295, including secret rares, with no gaps. After that come the other versions, each in their own section: Reverse Holo, Energy Symbol, Poke Ball, Friend Ball, Love Ball, Quick Ball, Dusk Ball, then Team Rocket, all in number order. Each section starts on a new page, so a few pockets at the end of a section stay empty.',
        totals=dict(
            pockets=len(pockets),
            pages=len(pages),
            empty_pockets=empty_kept,
            numbers=len(numbers),
            missing_numbers=missing_nums,
            by_variant={k: vcounts[k] for k in VARIANT_ORDER if vcounts[k]},
        ),
        variants=[{'id': k, 'label': VARIANT_LABEL[k], 'size': vcounts[k]} for k in VARIANT_ORDER if vcounts[k]],
        sections=sections,
        pockets=pockets,
        skipped_unnumbered=len(skipped),
    )
    with open(OUT, 'w') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2)
        fh.write('\n')
    print(f'wrote {OUT}')
    print(f"  {len(pockets)} pockets on {len(pages)} pages ({empty_kept} empty pockets left on purpose)")
    print(f"  numbers {min(numbers)}-{max(numbers)} unique={len(numbers)} missing={missing_nums}")
    print(f"  by variant: {dict(vcounts)}")
    for s in sections:
        print(f"    {s['label']}: pages {s['start_page']}–{s['end_page']} ({s['size']} cards)")
    print('  skipped unnumbered', len(skipped))

if __name__ == '__main__':
    main()
