"""Build a local file preview without a server; production assets stay unchanged."""
import json
import base64
from pathlib import Path

root = Path(__file__).resolve().parents[1]
dist = root / 'app' / 'dist'
out = root / 'output'
out.mkdir(exist_ok=True)
modules = {p.name: p.read_text() for p in dist.glob('*.mjs')}
# Preview is isolated from the real journal, cloud and service worker.
modules['store.mjs'] = modules['store.mjs'].replace("'vremya-db-v1'", "'vremya-breath-preview-v1'")
modules['cloud-sync.mjs'] = """
export class CloudJournal {
  constructor(){this.status='Локальный предпросмотр';}
  changed(){} async start(){} async sync(){} async poll(){}
}
"""
modules['app.mjs'] = modules['app.mjs'].replace("if ('serviceWorker' in navigator)", "if (false)")
modules['breathing.mjs'] = modules['breathing.mjs'].replace("'vremya-breath-session'", "'vremya-breath-preview-session'")
scenes = {key: 'data:image/webp;base64,' + base64.b64encode((dist / 'img' / ('breath-' + key + '-v1.webp')).read_bytes()).decode()
          for key in ['balance', 'relax', 'sleep', 'recover']}
modules['breathing.mjs'] = 'const PREVIEW_SCENES=' + json.dumps(scenes) + ';\n' + modules['breathing.mjs'].replace(
    'src="./img/breath-\'+e(practice)+\'-v1.webp"', 'src="\'+PREVIEW_SCENES[practice]+\'"')
css = '\n'.join((dist / name).read_text() for name in ['style.css', 'atmosphere.css', 'breathing.css'])
for font in (dist / 'fonts').glob('*.woff2'):
    css = css.replace('./fonts/' + font.name, 'data:font/woff2;base64,' + base64.b64encode(font.read_bytes()).decode())
asset_url = dist.as_uri() + '/'
css = css.replace('url("./', 'url("' + asset_url).replace("url('./", "url('" + asset_url)
modules = {name: code.replace('./img/', asset_url + 'img/') for name, code in modules.items()}
data = json.dumps(modules, ensure_ascii=False).replace('</', '<\\/')
html = f'''<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#2d1c19"><title>Дыхание — локальный предпросмотр</title><style>{css}</style></head>
<body><header id="site-header"></header><main id="main" class="shell"></main><nav id="mobile-nav" class="mobile-nav" aria-label="Основное меню"></nav><dialog id="dialog"></dialog><div id="toast" class="toast" role="status" hidden></div>
<script type="module">
const sources={data}, urls={{}};
function url(name){{
  if(urls[name])return urls[name];
  const code=sources[name].replace(/from\\s+(['"])\\.\\/([^'"]+)\\1/g,(_,q,dep)=>'from '+q+url(dep)+q);
  return urls[name]=URL.createObjectURL(new Blob([code],{{type:'text/javascript'}}));
}}
if(!location.hash)location.hash='breathing';
await import(url('app.mjs'));
</script></body></html>'''
path = out / 'breathing-preview.html'
path.write_text(html)
print(path)
