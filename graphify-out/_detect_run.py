import graphify, sys, json, os
from pathlib import Path
from graphify.detect import detect
from graphify.cache import check_semantic_cache

out = Path('graphify-out')
(out / '.graphify_python').write_text(sys.executable, encoding='utf-8')
(out / '.graphify_root').write_text(str(Path.cwd()), encoding='utf-8')
d = detect(Path.cwd())
(out / '.graphify_detect.json').write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
print({k: v for k, v in d.items() if k != 'files'})
print({k: len(v) for k, v in d['files'].items()})
print('Gemini configured:', bool(os.environ.get('GEMINI_API_KEY') or os.environ.get('GOOGLE_API_KEY')))
files = [f for cat in ('document', 'paper', 'image') for f in d['files'].get(cat, [])]
spec = str(Path('.codex/skills/graphify/references/extraction-spec.md').resolve())
nodes, edges, hyperedges, uncached = check_semantic_cache(files, root=str(Path.cwd()), prompt_file=spec)
(out / '.graphify_cached.json').write_text(json.dumps(dict(nodes=nodes, edges=edges, hyperedges=hyperedges)), encoding='utf-8')
(out / '.graphify_uncached.txt').write_text('\n'.join(uncached), encoding='utf-8')
print(f'Cache: {len(files)-len(uncached)} hits; {len(uncached)} uncached')
print('\n'.join(uncached))
