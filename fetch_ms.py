import json, re, sys, urllib.request, time
BASE = 'https://bestsaleopt-2.moysklad.shop/desktop-api/public/bestsaleopt-2/'
OUT = sys.argv[1]

def get(path):
    req = urllib.request.Request(BASE + path, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode('utf-8'))

cats = get('categories.json')
byid = {c['id']: c for c in cats}
prods, off = [], 0
while True:
    d = get(f'products.json?category=&category_id=&limit=100&offset={off}&search=')
    prods += d['products']
    off += 100
    if off >= d['size']:
        break
    time.sleep(0.3)

def clean(n):
    n = re.sub(r'^\s*\([^)]{1,6}\)\s*', '', n or '')
    return re.sub(r'\s+', ' ', n).strip()

out = []
for p in prods:
    c = byid.get(p.get('categoryId'), {})
    path = [x for x in (c.get('pathName') or '').split('/') if x] + ([c['name']] if c.get('name') else [])
    top = path[0] if path else 'Прочее'
    sub = path[1] if len(path) > 1 else ''
    line = path[2] if len(path) > 2 else ''
    out.append({
        'id': p['id'][:13].replace('-', ''), 'top': top, 'sub': re.sub(r'^\d+\.?\s*', '', sub), 'line': line,
        'name': clean(p['name']), 'price': p.get('price') or 0, 'stock': p.get('stock') or 0,
        'img': p.get('imageURLMiniature') or p.get('imageURL') or ''
    })

json.dump({'updated': time.strftime('%Y-%m-%d %H:%M'), 'products': out}, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(out), 'products; ids unique:', len({o['id'] for o in out}))
print(Counter(o['top'] for o in out))
print('in stock:', sum(1 for o in out if o['stock'] > 0), 'with img:', sum(1 for o in out if o['img']))
print('subs:', Counter((o['top'], o['sub']) for o in out).most_common(60))
