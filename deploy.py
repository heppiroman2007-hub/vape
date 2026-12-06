"""Выкладывает папку site на GitHub Pages одной командой (без git, через API GitHub).

  python -X utf8 deploy.py

Сайт: https://heppiroman2007-hub.github.io/vape/oblako/
Токен берётся из demo-kit\\.github_token (тот же, что для демо-сайтов).
Заливаются только изменённые файлы. Через 1–2 минуты изменения видны на сайте.
"""
import base64, hashlib, json, sys, time, urllib.error, urllib.request
from pathlib import Path

OWNER, REPO, FOLDER = 'heppiroman2007-hub', 'vape', 'oblako'
HERE = Path(__file__).resolve().parent
SITE = HERE / 'site'
TOKEN = (Path.home() / 'Desktop' / 'мой сайт по продаже сайтов' / 'demo-kit' / '.github_token').read_text(encoding='utf-8-sig').strip()


def api(method, path, body=None, ok404=False):
    req = urllib.request.Request('https://api.github.com' + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': f'Bearer {TOKEN}', 'Accept': 'application/vnd.github+json',
                 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'site-deploy'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            if ok404 and e.code == 404:
                return None
            if e.code >= 500 and attempt < 3:
                time.sleep(5 * (attempt + 1)); continue
            sys.exit(f'GitHub ответил {e.code} на {method} {path}: {e.read().decode()[:300]}')
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == 3: raise
            time.sleep(5 * (attempt + 1))


def sha(data):
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest()


def main():
    if not api('GET', f'/repos/{OWNER}/{REPO}', ok404=True):
        print('Создаю репозиторий', REPO)
        api('POST', '/user/repos', {'name': REPO, 'auto_init': True, 'private': False, 'description': 'Каталоги-витрины'})
        time.sleep(4)
    ref = api('GET', f'/repos/{OWNER}/{REPO}/git/ref/heads/main')
    head = ref['object']['sha']
    base = api('GET', f'/repos/{OWNER}/{REPO}/git/commits/{head}')['tree']['sha']
    remote = {t['path']: t['sha'] for t in api('GET', f'/repos/{OWNER}/{REPO}/git/trees/{base}?recursive=1')['tree'] if t['type'] == 'blob'}

    files = {f'{FOLDER}/' + p.relative_to(SITE).as_posix(): p.read_bytes() for p in SITE.rglob('*') if p.is_file()}
    files['.nojekyll'] = b''
    readme = HERE / 'ИНСТРУКЦИЯ.md'
    if readme.exists():
        files['README.md'] = readme.read_bytes()
    for extra in ('ПОДКЛЮЧЕНИЕ.md', 'server/Code.gs', 'fetch_ms.py', 'deploy.py'):
        if (HERE / extra).exists():
            files[extra] = (HERE / extra).read_bytes()

    changed = []
    for path, data in sorted(files.items()):
        if remote.get(path) == sha(data):
            continue
        blob = api('POST', f'/repos/{OWNER}/{REPO}/git/blobs', {'content': base64.b64encode(data).decode(), 'encoding': 'base64'})
        changed.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': blob['sha']})
        print('  ↑', path)
    if changed:
        tree = api('POST', f'/repos/{OWNER}/{REPO}/git/trees', {'tree': changed, 'base_tree': base})
        new = api('POST', f'/repos/{OWNER}/{REPO}/git/commits', {'message': f'Сайт: {len(changed)} файлов', 'tree': tree['sha'], 'parents': [head]})
        api('PATCH', f'/repos/{OWNER}/{REPO}/git/refs/heads/main', {'sha': new['sha']})
        print('Залито файлов:', len(changed))
    else:
        print('Изменений нет')

    if not api('GET', f'/repos/{OWNER}/{REPO}/pages', ok404=True):
        print('Включаю GitHub Pages')
        api('POST', f'/repos/{OWNER}/{REPO}/pages', {'source': {'branch': 'main', 'path': '/'}})
    print(f'Сайт:    https://{OWNER}.github.io/{REPO}/{FOLDER}/')
    print(f'Админка: https://{OWNER}.github.io/{REPO}/{FOLDER}/admin.html')


if __name__ == '__main__':
    main()
