import json, re
from pathlib import Path

root = Path.cwd()
files = Path('graphify-out/.graphify_uncached.txt').read_text(encoding='utf-8').splitlines()
nodes, edges = [], []
lookup = {}

def node(i, entity, label, line, kind='concept', rationale=None):
    source = files[i]
    rel = Path(source).relative_to(root).with_suffix('').as_posix()
    stem = re.sub('[^a-z0-9]', '_', rel.lower())
    nid = stem + '_' + re.sub('[^a-z0-9]', '_', entity.lower())
    n = dict(id=nid, label=label, file_type=kind, source_file=source,
             source_location=f'{source}:{line}', source_url=None,
             captured_at=None, author=None, contributor=None)
    if rationale:
        n['rationale'] = rationale
    nodes.append(n)
    lookup[entity] = nid
    return nid

def edge(a, b, i, line, relation='references', confidence='EXTRACTED', score=1.0):
    edges.append(dict(source=lookup[a], target=lookup[b], relation=relation,
                      confidence=confidence, confidence_score=score,
                      source_file=files[i], source_location=f'{files[i]}:{line}', weight=1.0))

specs = {
0: [('graphify','Graphify project knowledge graph',6,'concept'),('ast_extraction','Structural AST extraction',170,'rationale'),('semantic_extraction','Semantic document extraction',196,'rationale'),('graph_outputs','HTML JSON and graph report',8,'concept')],
1: [('ingest','URL corpus ingestion',5,'concept'),('watch','Incremental folder watcher',39,'concept')],
2: [('exports','Optional graph exports',1,'document'),('mcp','Graph query MCP server',59,'concept'),('benchmark','Token reduction benchmark',79,'concept')],
3: [('extraction_spec','Graph extraction specification',1,'document'),('confidence_provenance','Extracted inferred ambiguous provenance',12,'rationale')],
4: [('merge','Cross repository graph merge',13,'concept')],
5: [('hooks','Graphify post commit hook',5,'concept')],
6: [('query','Vocabulary constrained graph query',23,'concept'),('traversal','BFS and DFS traversal',5,'concept'),('reflection','Graph work memory and corrections',176,'rationale')],
7: [('transcription','Whisper audio transcription',9,'concept')],
8: [('incremental','Incremental extraction and merge',5,'concept'),('manifest','Portable extraction manifest',140,'concept')],
9: [('ci','CI quality workflow',9,'concept'),('postgres_ci','Dedicated PostgreSQL CI service',14,'concept')],
10: [('agent_policy','Repository agent instructions',1,'document'),('public_exports','Public workspace export boundaries',27,'rationale'),('runtime_no_ai','Deterministic scans without AI',37,'rationale')],
11: [('project','site-compliance-scanner',1,'concept'),('pnpm_turbo','pnpm and Turbo workspace builds',52,'concept'),('homepage','Homepage without scan submission',7,'concept')],
12: [('architecture','Architecture and dependencies',1,'document'),('web','web Next.js presentation',7,'concept'),('worker','worker offline run-once composition',8,'concept'),('scanner_core','scanner-core orchestration',9,'concept'),('rules','rules pure evaluation',10,'concept'),('database','database repository adapters',11,'concept'),('shared','shared Zod domain contracts',12,'concept'),('ui','ui React Button and Field',13,'concept'),('transport','Node-only secure HTTP transport',71,'concept'),('native_io','Native DNS TCP TLS adapter',80,'concept'),('transport_collector','Transport evidence collector',90,'concept'),('html_collector','Static HTML evidence collector',140,'concept'),('parse5','Bounded parse5 HTML parser',188,'concept'),('site_index','buildSiteEvidenceIndex',217,'concept'),('scan_evaluation','evaluateScanEvidence report assembly',125,'concept'),('application','createScanApplication',246,'concept'),('lifecycle','ManagedScanJob lifecycle',254,'concept'),('repository','ScanRepository atomic transitions',291,'concept'),('terminal_status','deriveScanTerminalStatus',326,'concept')],
13: [('compliance_model','Evidence and evaluation model',1,'document'),('catalog_100','Historical transport catalog 1.0.0',137,'concept'),('catalog_110','Documentary catalog 1.1.0',251,'concept'),('documentary_rules','EU and GB privacy discovery controls',253,'concept'),('geographic_scope','Declared EU27 and GB applicability',261,'concept'),('html_evidence','html-static 1.0.0 evidence records',194,'concept'),('partial_coverage','Partial audit coverage and uncertainty',153,'rationale'),('publication_lock','Immutable publication manifests and replay',322,'rationale'),('document_corpus','Six synthetic documentary scenarios',340,'concept')],
14: [('database_guide','PostgreSQL persistence guide',1,'document'),('postgres_adapter','Node-only PostgreSQL adapter',3,'concept'),('pg_pool','Bounded lazy pg connection pool',24,'concept'),('scan_jobs','Validated scan_jobs JSONB storage',32,'concept'),('migrations','Transactional SQL migrations and checksums',52,'concept'),('idempotency','Canonical request idempotency',64,'rationale'),('lease','Lease ownership and crash recovery',87,'rationale'),('skip_locked','Atomic SKIP LOCKED claim',73,'concept'),('memory_adapter','In-memory repository adapter',115,'concept'),('database_tests','Dedicated PostgreSQL behavior tests',145,'concept')],
15: [('product_scope','Technical informational audit scope',1,'document'),('human_review','Human review and explicit uncertainty',20,'rationale'),('future_browser','Future isolated browser consent scenarios',15,'concept'),('scope_persistence_exclusion','Outdated exclusion of persistence and leases',84,'rationale')],
16: [('security','Scanner security policy',1,'document'),('ssrf','DNS validation IP pinning and peer checks',20,'rationale'),('budgets','Per-session request and resource budgets',46,'rationale'),('minimization','Evidence minimization and safe errors',81,'rationale'),('egress','Infrastructure egress isolation and quotas',110,'rationale'),('same_origin','Bounded same-origin HTML navigation',164,'rationale'),('db_boundary','Trusted PostgreSQL server boundary',248,'rationale')],
17: [('workspace','pnpm apps and packages workspace',1,'concept'),('dependency_policy','Strict peers and build-script allowlist',5,'rationale')],
}
for i, entries in specs.items():
    for entity, label, line, kind in entries:
        node(i, entity, label, line, kind)

# Explicit graphify capability references in the installed skill documentation.
for a,b,i,line in [
('graphify','ast_extraction',0,155),('graphify','semantic_extraction',0,155),('graphify','graph_outputs',0,8),
('graphify','ingest',0,35),('graphify','watch',0,32),('graphify','exports',0,557),
('graphify','extraction_spec',0,300),('extraction_spec','confidence_provenance',3,12),
('graphify','merge',0,63),('graphify','hooks',0,716),('graphify','query',0,38),
('graphify','transcription',0,149),('graphify','incremental',0,19),('exports','mcp',2,59),
('exports','benchmark',2,79),('query','traversal',6,5),('query','reflection',6,176),
('watch','ast_extraction',1,49),('watch','incremental',1,50),('hooks','ast_extraction',5,15),
('incremental','manifest',8,140),('ingest','incremental',1,27),('transcription','semantic_extraction',7,48),
('agent_policy','graphify',10,138)]: edge(a,b,i,line)

# Package dependency edges explicitly documented in the architecture table.
for a, deps, line in [('web',['shared','ui'],7),('worker',['scanner_core','shared','database'],8),('scanner_core',['shared','rules','database'],9),('rules',['shared'],10),('database',['shared'],11)]:
    for b in deps: edge(a,b,12,line)
for b in ['web','worker','scanner_core','rules','database','shared','ui']:
    edge('architecture',b,12,5)
for a,b,i,line,rel in [
('project','architecture',11,76,'references'),('project','security',11,76,'references'),
('project','homepage',11,7,'references'),('homepage','web',12,7,'conceptually_related_to'),
('project','pnpm_turbo',11,52,'references'),('pnpm_turbo','workspace',17,1,'conceptually_related_to'),
('workspace','dependency_policy',17,5,'references'),('ci','postgres_ci',9,14,'references'),
('ci','database_tests',9,45,'references'),('agent_policy','public_exports',10,27,'references'),
('agent_policy','runtime_no_ai',10,37,'references'),('rules','runtime_no_ai',12,103,'implements'),
('scanner_core','transport',12,9,'references'),('transport','native_io',12,79,'implements'),
('scanner_core','transport_collector',12,90,'references'),('transport_collector','transport',12,90,'references'),
('scanner_core','html_collector',12,140,'references'),('html_collector','transport',12,142,'references'),
('html_collector','parse5',12,190,'references'),('html_collector','html_evidence',12,162,'references'),
('scan_evaluation','site_index',12,217,'references'),('scan_evaluation','rules',12,218,'references'),
('scanner_core','scan_evaluation',12,125,'references'),('scanner_core','application',12,246,'references'),
('application','lifecycle',12,254,'references'),('application','repository',12,248,'references'),
('worker','application',12,308,'references'),('application','terminal_status',12,342,'references'),
('terminal_status','partial_coverage',12,326,'references'),('lifecycle','repository',12,291,'references'),
('database','repository',12,291,'implements'),('database','postgres_adapter',12,313,'references'),
('database','memory_adapter',12,308,'references'),('compliance_model','catalog_100',13,137,'references'),
('compliance_model','catalog_110',13,251,'references'),('catalog_110','documentary_rules',13,253,'references'),
('catalog_110','catalog_100',13,256,'references'),('documentary_rules','geographic_scope',13,261,'references'),
('catalog_110','site_index',13,168,'references'),('compliance_model','html_evidence',13,194,'references'),
('compliance_model','partial_coverage',13,153,'references'),('catalog_110','publication_lock',13,332,'references'),
('catalog_100','publication_lock',13,324,'references'),('document_corpus','catalog_110',13,345,'references'),
('document_corpus','html_collector',13,345,'references'),('document_corpus','site_index',13,345,'references'),
('database_guide','postgres_adapter',14,5,'references'),('postgres_adapter','pg_pool',14,24,'references'),
('postgres_adapter','scan_jobs',14,32,'references'),('database_guide','migrations',14,52,'references'),
('postgres_adapter','idempotency',14,66,'implements'),('postgres_adapter','lease',14,89,'implements'),
('lease','skip_locked',14,101,'references'),('postgres_adapter','skip_locked',14,73,'implements'),
('memory_adapter','lease',14,115,'implements'),('database_tests','postgres_adapter',14,145,'references'),
('ci','migrations',9,44,'references'),('migrations','scan_jobs',14,32,'references'),
('product_scope','human_review',15,20,'references'),('product_scope','future_browser',15,15,'references'),
('product_scope','scope_persistence_exclusion',15,84,'references'),('product_scope','partial_coverage',15,22,'references'),
('security','ssrf',16,20,'references'),('security','budgets',16,46,'references'),
('security','minimization',16,81,'references'),('security','egress',16,110,'references'),
('security','same_origin',16,164,'references'),('security','db_boundary',16,248,'references'),
('transport','ssrf',12,80,'implements'),('transport','budgets',16,48,'implements'),
('transport_collector','minimization',16,102,'implements'),('html_collector','same_origin',16,164,'implements'),
('html_collector','minimization',16,199,'implements'),('db_boundary','postgres_adapter',16,250,'references'),
('db_boundary','lease',16,263,'references'),('db_boundary','migrations',16,270,'references')]: edge(a,b,i,line,rel)

edge('scope_persistence_exclusion','postgres_adapter',15,84,'conceptually_related_to','AMBIGUOUS',0.2)
edge('scope_persistence_exclusion','lease',15,86,'conceptually_related_to','AMBIGUOUS',0.2)
edge('publication_lock','migrations',14,60,'semantically_similar_to','INFERRED',0.85)
edge('confidence_provenance','human_review',15,20,'semantically_similar_to','INFERRED',0.75)

rationales = {
'runtime_no_ai':'Pure evaluation of fixed evidence, versions and timestamps is reproducible; optional future AI requires a separate architectural decision.',
'ssrf':'URL or DNS checks alone do not stop DNS rebinding; every connection must use a vetted IP and verify its peer.',
'partial_coverage':'Absence of evidence does not establish compliance or absence across the whole site.',
'publication_lock':'Published report semantics must remain reproducible; new behavior requires new versions and retained snapshots.',
'migrations':'Immutable checksums and a transactional advisory lock protect ordered migration history and concurrent runners.',
'scope_persistence_exclusion':'This scope section conflicts with architecture.md and database.md descriptions of implemented PostgreSQL persistence and lease recovery; treat it as stale documentation.',
'parse5':'HTML5 parsing without browser execution or networking avoids incorrect general-purpose regex parsing.',
'egress':'Application checks cannot prove infrastructure isolation or implement distributed origin quotas by themselves.',
'minimization':'Raw HTML, credentials, field values and native errors are excluded from retained evidence and public errors.',
'lease':'Fresh claim tokens and database-clock lease checks prevent an expired owner from finalizing a newer attempt.',
}
for n in nodes:
    for k,v in rationales.items():
        if n['id'] == lookup[k]: n['rationale'] = v

hyperedges = [
dict(id='documentary_evidence_pipeline', label='Static documentary evaluation pipeline', nodes=[lookup[x] for x in ['html_collector','site_index','catalog_110','scan_evaluation']], relation='participate_in',confidence='EXTRACTED',confidence_score=1.0,source_file=files[12]),
dict(id='atomic_job_lifecycle', label='Atomic managed job lifecycle', nodes=[lookup[x] for x in ['application','lifecycle','repository','terminal_status']], relation='implement',confidence='EXTRACTED',confidence_score=1.0,source_file=files[12]),
dict(id='versioned_replay_discipline', label='Immutable history across rules and database', nodes=[lookup[x] for x in ['catalog_100','catalog_110','publication_lock','migrations']],relation='participate_in',confidence='INFERRED',confidence_score=0.85,source_file=files[14])
]
out = dict(nodes=nodes, edges=edges, hyperedges=hyperedges, input_tokens=0, output_tokens=0,
           token_usage_status='unmeasured; zeros are schema placeholders, not measured usage')
ids = {n['id'] for n in nodes}
assert len(ids) == len(nodes)
assert {n['source_file'] for n in nodes} == set(files)
assert all(e['source'] in ids and e['target'] in ids for e in edges)
Path('graphify-out/.graphify_semantic_new.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'nodes':len(nodes),'edges':len(edges),'files':len(files),'artifact':'graphify-out/.graphify_semantic_new.json'}))
