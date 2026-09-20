import json
from pathlib import Path
from graphify.cache import save_semantic_cache
from graphify.build import build_from_json
from graphify.cluster import cluster, score_all
from graphify.analyze import god_nodes, surprising_connections, suggest_questions
from graphify.report import generate
from graphify.export import to_json
from graphify.diagnostics import diagnose_extraction, format_diagnostic_report

out = Path('graphify-out')
root = str(Path.cwd())
def read(name):
    return json.loads((out / name).read_text(encoding='utf-8'))
def write(name, data):
    (out / name).write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding='utf-8')

new = read('.graphify_semantic_new.json')
uncached = (out / '.graphify_uncached.txt').read_text(encoding='utf-8').splitlines()
spec = str(Path('.codex/skills/graphify/references/extraction-spec.md').resolve())
saved = save_semantic_cache(new['nodes'], new['edges'], new.get('hyperedges', []), root=root, allowed_source_files=uncached, prompt_file=spec)
print(f'Cached {saved} semantic files')
cached = read('.graphify_cached.json')
sem = {key: cached.get(key, []) + new.get(key, []) for key in ('nodes', 'edges', 'hyperedges')}
sem['nodes'] = list({n['id']: n for n in sem['nodes']}.values())
sem.update(input_tokens=new.get('input_tokens', 0), output_tokens=new.get('output_tokens', 0), token_usage_measured=False)
write('.graphify_semantic.json', sem)
ast = read('.graphify_ast.json')
nodes = {n['id']: n for n in ast['nodes']}
for n in sem['nodes']:
    nodes.setdefault(n['id'], n)
extraction = dict(nodes=list(nodes.values()), edges=ast['edges'] + sem['edges'], hyperedges=sem['hyperedges'], input_tokens=sem['input_tokens'], output_tokens=sem['output_tokens'], token_usage_measured=False)
write('.graphify_extract.json', extraction)
detection = read('.graphify_detect.json')
G = build_from_json(extraction, root=root, directed=False)
if not G.number_of_nodes():
    raise SystemExit('ERROR: Empty extraction')
communities = cluster(G)
cohesion = score_all(G, communities)
gods = god_nodes(G)
surprises = surprising_connections(G, communities)
labels = {cid: f'Community {cid}' for cid in communities}
questions = suggest_questions(G, communities, labels)
if not to_json(G, communities, str(out / 'graph.json')):
    raise SystemExit('ERROR: graph shrink refused')
analysis = dict(communities=communities, cohesion=cohesion, gods=gods, surprises=surprises, questions=questions)
write('.graphify_analysis.json', analysis)
report = generate(G, communities, cohesion, labels, gods, surprises, detection, dict(input=sem['input_tokens'], output=sem['output_tokens']), root, suggested_questions=questions)
(out / 'GRAPH_REPORT.md').write_text(report, encoding='utf-8')
health = diagnose_extraction(extraction, directed=False, root=root)
write('health.json', health)
print(format_diagnostic_report(health))
print(f'Graph: {G.number_of_nodes()} nodes, {G.number_of_edges()} edges, {len(communities)} communities')
for cid, ids in communities.items():
    ordered = sorted(ids, key=lambda n: G.degree(n), reverse=True)
    print(cid, 'count=',len(ids),'cohesion=',cohesion[cid], 'labels=',[(G.nodes[n].get('label'), G.nodes[n].get('source_file')) for n in ordered[:7]])
