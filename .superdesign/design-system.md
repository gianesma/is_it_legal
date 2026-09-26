# site-compliance-scanner — fresh exploration

## Explicit branch-specific override: Neo-Brutalist

For the new `Neo-Brutalist — Verifica concreta` branch ONLY, the user's primary
visual specification in `.superdesign/directions/neo-brutalist.md` supersedes ALL
font, palette, geometry, component and motion constraints below and in the source
theme. Cabinet Grotesk and Satoshi replace Inter in that branch. The exact font
assets and required CSS are in `.superdesign/directions/neo-fonts.css`.
The existing BASELINE, Dossier aperto and Osservatorio retain their own Inter
systems unchanged. Never mutate them. Product semantics remain authoritative.

## Scope and hard constraints

Design-only exploration of the existing Italian product at `/`: homepage, form,
scan lifecycle and terminal report are one connected experience. No backend,
network scan, authentication feature, billing, new dashboard, history, AI feature,
or implementation. Preserve all existing content and functionality. A draft may
use an unobtrusive, explicitly labelled prototype state switcher to expose the
existing states without calling APIs. It is preview tooling, not a product feature.

Inter is the ONLY product font for all headings, navigation, controls, body copy,
labels and numbers. Load actual Inter, never a decorative/serif/display substitute.
System monospace is allowed only for raw technical identifiers and code values.
No external site references or imitation of existing brands. No stock imagery.
The current BrandGlyph is a simple 16x16 outlined rectangle with a horizontal
stroke; reuse the exact uploaded asset in logo positions with the product name.

## Product and content

Name: site-compliance-scanner. Descriptor: analisi tecnica dei requisiti web.
Informational technical audit of public sites; separate observations, evidence,
rule evaluations, limitations and suggestions. Absence of evidence never means
compliance. No score, certification, legal verdict, security guarantee or invented
percentages/time estimates. Keep the exact existing Italian copy.

Disclaimer: Audit informativo: non costituisce consulenza legale né certificazione di conformità.

Key journey: URL + declared operator country + selected destination markets OR
worldwide; submit, queue, validation, collection, evaluation, finalization;
completed/partial report, failed, unavailable/disabled, delayed/not-found states.
The worldwide warning and collection limitations are always available.
Do not infer countries from a domain. Baseline matches the actual rendered form
(Italy initially selected); alternatives must retain explicit user control over
all three inputs, never silently derive declarations.

Report: Stampa / Scarica report (JSON) / Nuova scansione. Partial collection warning
precedes positive observations. Seven exclusive outcome counts, filters, attention
section, theme groups, progressive rule detail, suggestions, limitations, technical
metadata and disclaimer. Keep inconclusive/manual/error outcomes visible.

## Shared accessibility and responsive rules

Italian document language; semantic landmarks and heading order; native labelled
form controls; keyboard operation; visible focus outline >=2px, offset 2px;
minimum 44px targets; status text with symbols, never color alone; aria-live polite
for status, role alert for failures; no layout overflow at 320px; readable wrapping
of the long product name and technical values. Use one-column mobile flow, logical
DOM order, 16px minimum input text. Honor prefers-reduced-motion. Print expands
details, hides interactive chrome, uses white paper/dark text and visible sources.
No real fetch requests or scan API calls in the prototype. A local state switcher
must never imply that the selected URL has actually been scanned.

## Mode BASELINE — reproduction ONLY

The source code and globals.css are authoritative for this mode. No redesign.
Next.js App Router / React / Tailwind v4 custom primitives. Inter, 4px spacing unit.
Body #fdfdfc / zinc-900 #18181b; white surfaces; zinc-200 borders #e4e4e7;
zinc-400 #a1a1aa / zinc-500 #71717a / zinc-600 #52525b / zinc-700 #3f3f46.
Indigo-600 #4f46e5 actions, indigo-700 #4338ca hover, indigo-50 #eef2ff,
indigo-200 #c7d2fe. Semantic Tailwind emerald/amber/red/blue 50/200/500/600/700/800.
Radii 8/12/16px and fully round chrome. Subtle sm shadows and large form shadow.
Main max-width 1024px (max-w-5xl), 16px side padding. Header padded top16, brand
pill left, nav center hidden below640, CTA right. Center hero, 36/48px bold headline,
16px body. Form white bordered radius16 padded24/32; URL full-width, country and
markets two columns >=640px; full-width submit. Header and footer match source.
Report beneath form: sticky white action bar, amber partial warning, dark zinc
summary panel, seven KPI blocks (2/4/7 columns), wrap filters and grouped disclosure
rows with 4px semantic left edges. Global breakpoint sm640, lg1024; source classes
take precedence. No separate route/dashboard invented.

## Mode A — Dossier aperto

Independent redesign. Treat baseline CSS only as behavioral/source evidence, not
style instructions. Recompose the WHOLE interface including header and footer;
do not reuse the current pill-header component or the dark KPI panel styling.
Inter only. Canvas #f3f0e8, paper #fffef9, text #202c29, secondary #53615b,
muted #65726c, rule #c7cec3. Primary/action/focus #155d4a; hover #104b3c;
tint #e5efe6; secondary emphasis #a04427 on #f8e9df. Status danger #a62e2e
on #fbe9e6; warning #81500b on #fff2d5; info #285d78 on #e7f0f5;
observed #246241 on #e6f2e8; neutral #59645c on #eceee8. White CTA text.
Grid 12 columns, 1184px max width, margins24 desktop/16 mobile. Spacing
4/8/12/16/24/32/48/64/80. Radius0/4/8, no pill chrome, no large shadows.
Desktop homepage is asymmetric: left-aligned headline and concise method notes
in a narrow left column; a numbered, paper-like form on the right. Type scale
12/14/16/20/28/40/56; Inter headings600/700, body400, labels500. Small sectional
numbers and horizontal rules organize the page; no ornamental typography.
Scan lifecycle is an explicit vertical numbered sequence. Report reads as an
open research dossier: narrow contents/summary column, wide findings document,
large plain counts on paper, theme dividers, expandable evidence/assessment/
suggestion areas. Partial warning sits before conclusions. Spacious and legible.
At <=767px stack introduction, form, then report; report contents becomes a
wrapping anchor list; no horizontal scroll. Motion150ms, reduced-motion off.

## Mode B — Osservatorio

Independent redesign from the same baseline, not a variation of Mode A. Source
CSS informs behaviors and copy only. Recompose the WHOLE interface; do not keep
the current pill header/centered landing page or merely recolor the old cards.
Inter only. Canvas #101c26, surfaces #172936 and #203643, stroke #3d5663,
text #f1f6f7, secondary #c0cdd3, muted #a4b8c2. Action/focus #bde562
with text #142213, hover #d0ef91. Cyan #83d6e5 is a quiet secondary accent.
Status danger #ffaaa1 on #432b30; warning #f2cc7b on #3c3525;
info #9ed6f3 on #22394c; observed #9fe2b6 on #213f35;
neutral #becdd4 on #2b3c46. Avoid glow, neon effects and terminal styling.
1360px max-width, 24px desktop/16px mobile gutters; gap8/12/16/24/32/48/64.
Radius8/12/20; no floating pill header. Flat solid surfaces, no gradients.
Inter 12/14/16/18/24/32/48, weights400/500/600/700; tabular Inter numbers.
Desktop is a compact working environment with a narrow vertical process rail,
left-aligned overview and a dominant input workbench. No fabricated navigation
items or accounts/history. The form uses strongly grouped three inputs and a
clear primary action. Scan stage becomes a horizontal segmented sequence with
precise stage labels, no numeric completion percentage. The report is a dense
but readable investigation workspace with a top metrics strip, category/filter
rail and findings area; opening an item exposes a detail panel on wide screens
and inline details on mobile. All metadata/limitations/suggestions remain reachable.
Partial coverage warning is above metrics. At <=900px collapse rails into labelled
wrapping controls; <=600px one-column form and inline report details. Print light.

## Mode selection

The prompt selects exactly one mode. Never mix palettes or layouts between modes.
For baseline reproduce sources exactly. For A/B the corresponding NEW tokens
supersede baseline tokens and source aesthetic comments. The user's explicit
creative reset authorizes these new systems; only semantic/functional fidelity,
Inter, accessibility and responsive behavior carry across all three modes.
