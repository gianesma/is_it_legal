import json, sys
from pathlib import Path
sys.path.insert(0, str(Path('graphify-out/_deps').resolve()))
from graphify.extract import collect_files, extract
d = json.loads(Path('graphify-out/.graphify_detect.json').read_text(encoding='utf-8'))
files = []
for f in d['files'].get('code', []):
    files.extend(collect_files(Path(f)) if Path(f).is_dir() else [Path(f)])
result = extract(files, cache_root=Path.cwd(), parallel=False)
Path('graphify-out/.graphify_ast.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding='utf-8')
print(f"AST: {len(result['nodes'])} nodes, {len(result['edges'])} edges")
print('Detected code files:')
print('\n'.join(str(Path(f).relative_to(Path.cwd())) for f in files))
