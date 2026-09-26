# Neo-Brutalist — Verifica concreta

## Authority and scope

This is the user's PRIMARY BINDING visual specification for ONE new branch from
baseline 0af68a19-91d3-4fc0-adb4-4e0488627fcd v2. It overrides Inter and all other
historical aesthetic rules, old theme tokens and reusable component styling.
Do not modify baseline, Dossier aperto, Osservatorio or production. Do not dilute
this specification into a merely yellow version of the previous designs.

Use actual Cabinet Grotesk and Satoshi from neo-fonts.css. Embed those @font-face
rules, with the exact uploaded HTTPS URLs. Cabinet Grotesk 400–800, display/heads
800 with tracking-tighter (-0.05em); Satoshi body/forms/UI500, navigation700.
No Inter import or Inter style anywhere in this branch. No silent font substitute.
System monospace only for truly technical data if necessary. Font binaries are
official Fontshare variable faces, uploaded as project Brand Assets; not names
assigned to unrelated fonts. No soft shadows, gradients or blurred glows.

## Authentic content mapping — the ONLY deviations from original spec

Retain all section geometries, colors and rhythm. Replace only off-product
content. All copy is Italian and grounded in product-states.md and real source.

| Original slot              | Authentic content in the same visual treatment                                                                                                                                                                                                                                                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fixed navigation           | Product name, Verifica, Come funziona, Report; CTA Avvia verifica, no trial                                                                                                                                                                                                                                    |
| Square/bolt logo           | Requested 40px black square and yellow bolt, exclusively for this visual branch; no old indigo glyph or foreign brand. This is the user-authorized visual motif, not a new claim or certification.                                                                                                             |
| NEW AI badge               | osservazioni tecniche · nessun verdetto legale; same white pill, 2px black border                                                                                                                                                                                                                              |
| Hero headline              | Verifica il sito in pochi secondi, con prove e limiti dichiarati. Cabinet Grotesk 8xl desktop; outline the existing word prove, do not invent a promise.                                                                                                                                                       |
| Hero CTAs                  | Avvia verifica anchors to actual form; Come funziona anchors to method                                                                                                                                                                                                                                         |
| Browser revenue mockup     | Actual illustrative partial technical report for reserved example.com: seven exclusive outcome counts from the 21-rule fixture, labeled dati dimostrativi; no graph or score invented                                                                                                                          |
| Brand social-proof marquee | Names of actual control themes: Trasporto e HTTPS, Privacy, Cookie e consenso, Dati aziendali, Moduli. Same moving type treatment but no companies or endorsements                                                                                                                                             |
| Problem / solution         | Limiti della raccolta vs Cosa puoi osservare. Mark unknown/out-of-scope vs observed technical capabilities, never failure vs guaranteed compliance. Preserve gray dashed card/yellow hard-shadow card                                                                                                          |
| Feature grid               | Real transport, privacy, cookie/consent, company-signal and form checks, with cautious scope descriptions. White cards, sage icon boxes. No new capabilities.                                                                                                                                                  |
| Three-step flow            | 1 Dichiara URL, sede legale e mercati; 2 Raccolta delle osservazioni; 3 Consulta report, prove e limiti. The full real five scan phases remain in the live-state area                                                                                                                                          |
| Persona bento              | Three real report reading categories: Possibili criticità; Revisione manuale; Limitazioni della raccolta. Retain sage/yellow/charcoal card treatments and white category pill badges. No invented customers/personas                                                                                           |
| Testimonials cards         | Three authentic method notes: Scansione passiva / Nessuna interazione con il sito analizzato; Dati minimizzati / Solo osservazioni pubbliche e redatte; Nessuna AI runtime / Regole deterministiche e documentate. Same sage section/asymmetric corner cards; REMOVE stars, ratings, names, avatars and quotes |
| Final CTA                  | Avvia verifica, or Nuova scansione when report selected, with existing disclaimer                                                                                                                                                                                                                              |
| Four-column footer         | Existing product identity; on-page scan navigation; existing report actions; scope/limitations links. No fake social profiles/legal pages. Square icon controls may point only to real on-page/actions                                                                                                         |

The actual form must be fully represented, not only a marketing page: URL, legal
country, searchable 28-country market multiselect and exclusive worldwide toggle
with exact warning; clear and empty-search states; disabled/busy semantics.
Use baseline's labelled prototype state selector, all real phases, service errors,
same-job refresh, failure, completed and partial report. No requests/scans.
Keep full report reachable: all 21 illustrative controls, 7 exclusive counts,
filters, attention, structured rule metadata, rationale, evidence distinctions,
sources, suggestions, limitations, technical detail, JSON/print/reset. Partial
warning BEFORE positive readings. Zero counts, inconclusive and errors remain
visible. No AI assistant, trial, prices, revenue, clients, proof, testimonials,
ratings, certification, legal compliance promise, fabricated stats or scores.

## Responsive and accessibility interpretation

Fixed 80px yellow header, offset page content accordingly. At 320px wrap or
collapse navigation accessibly, keep controls >=44px, avoid horizontal overflow.
Hero: two desktop columns -> one mobile; 8xl desktop heading scales with clamp
to ~44px mobile; feature/bento/three-step grids collapse to one column. Browser
mockup fits width and hard shadow safe gutter. Report values wrap; rail/table
patterns must not clip on small screens. Text and icons distinguish all outcomes.
All interactive controls have 2px borders and visible keyboard focus; native
labels, aria-live and alert roles; reduced motion disables marquee/push movement;
marquee has a pause control and one accessible static list, duplicates aria-hidden.
Print white paper, expanded details, preserved sources. Maintain legibility on
dark sections; do not apply 70% opacity to critical small text if it loses contrast.

## Original visual specification — preserved verbatim below

# Summary

A vibrant Neo-Brutalist SaaS landing page utilizing a dominant #ffe17c yellow, deep charcoal #171e19, and sage #b7c6c2 accents. It features high-contrast black borders, hard offset shadows, and bold geometric typography to convey professional confidence with a playful edge.

# Style

The style is a modern take on Neo-Brutalism. Typography pairs the high-impact 'Cabinet Grotesk' (weights 400-800) for headings with 'Satoshi' for readability. The palette uses #ffe17c as a primary background, balanced by #171e19 charcoal and #b7c6c2 sage. Visual elements are defined by 2px solid black borders and 4px-8px hard shadows (no blur). Micro-interactions involve 'translate' effects on hover where buttons move 4px to 'fill' their shadow space.

## Spec

Create a design based on Neo-Brutalist principles. Colors: Primary #ffe17c (Yellow), Background #171e19 (Charcoal), Accent #b7c6c2 (Sage), UI #ffffff (White), Text #000000 (Black). Typography: Headings in 'Cabinet Grotesk' (Extrabold, tracking-tighter), Body in 'Satoshi' (Medium, 500). UI Elements: Use 2px solid black borders on all cards, buttons, and sections. Implement 'Hard Shadows' using box-shadow: 4px 4px 0px 0px #000000 for standard elements and 8px 8px 0px 0px #000000 for large containers. Buttons should have a hover state that transforms: translate(4px, 4px) and removes the shadow to simulate a physical press. Include a 32px x 32px radial dot pattern (opacity 10%) on primary yellow backgrounds.

# Layout & Structure

A vertically stacked landing page with high-contrast section transitions. It moves from a high-energy yellow hero to a dark charcoal social proof bar, followed by white/yellow feature grids and a dark-mode 'how it works' flow.

## Navigation

Fixed header at top-0, h-20, background #ffe17c, border-b-2 border-black. Left: Logo with a 10x10 black square icon containing a #ffe17c bolt. Center: Horizontal links in bold Satoshi. Right: 'Start Free Trial' button (Black background, white text, 2px border, hard shadow).

## Hero Section

Two-column grid on #ffe17c background with radial dot pattern. Left column: Badge 'NEW: AI Content Assistant 2.0' (White, pill-shaped, 2px border). Heading: 'Cabinet Grotesk' 8xl, black, with one keyword using -webkit-text-stroke: 2px black and transparent fill. CTA group: Primary black button with 8px hard shadow, secondary white button with 4px hard shadow. Right column: Browser mockup (White, 2px border, 12px hard shadow) showing a dashboard with revenue charts and sage-colored accent panels.

## Social Proof Marquee

Full-width bar, background #171e19, border-b-2 border-black. Contains a continuous horizontal marquee of brand names (ACME, GLOBEX, etc.) in Cabinet Grotesk, color #b7c6c2, 50% opacity, moving infinitely at a slow linear pace.

## Problem vs Solution

White background section. Two large 3xl-rounded cards side-by-side. Card A (Problem): #f4f4f5, 2px dashed gray border, 70% opacity. Card B (Solution): #ffe17c, 2px solid black border, 8px hard shadow. Both cards use bold lists with custom check/x icons.

## Feature Grid

Background #ffe17c, border-y-2 border-black. 3-column grid of white cards. Each card: 2px border, 4px hard shadow. Top of card features a 16x16 icon box in #b7c6c2 that turns #ffe17c on hover. Headings are Cabinet Grotesk 2xl.

## How It Works

Dark mode section (Background #171e19). 3-step horizontal flow. Steps are marked by large 24x24 circles with 4px colored 'glow' borders (Sage, Yellow, White). Steps are connected by a dark gray #272727 horizontal line.

## Use Case Personas

White background. 3-column bento-style grid. Card 1: Sage (#b7c6c2). Card 2: Yellow (#ffe17c) with 8px hard shadow. Card 3: Dark Gray (#272727) with white text. Each card features a white 'pill' badge at the top indicating the user type.

## Testimonials

Background #b7c6c2. Grid of 3 white cards. Unique styling: Cards have asymmetric corner rounding (Top-Right and Bottom-Left are 3xl, Top-Left and Bottom-Right are 2px). Includes a 5-star rating in #ffbc2e yellow.

## Final CTA & Footer

Final CTA on #ffe17c with large centered heading. Footer in #171e19 with 4 columns. Social icons are 10x10 squares (#272727) with light gray borders that turn Yellow/Black on hover.

# Special Components

## Neo-Brutalist Push Button

A high-contrast button that visually 'depresses' when hovered or clicked.

Implementation: background-color: #000; color: #fff; padding: 1rem 2rem; border: 2px solid #000; border-radius: 0.75rem; box-shadow: 8px 8px 0px 0px #000; transition: all 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275); On Hover: transform: translate(4px, 4px); box-shadow: 4px 4px 0px 0px #000;

## Browser Mockup Dashboard

A stylized application UI container for marketing visuals.

Implementation: Background white, border 2px solid black, border-radius 1rem, shadow 12px 12px 0px black. Header bar: background black, contains three small colored circles (Red #ff5f57, Yellow #febc2e, Green #28c840). Content area uses a grid layout with sage #b7c6c2 and charcoal #171e19 internal cards.

# Special Notes

MUST: Maintain a strict 2px border-width on all interactive elements. MUST: Use only hex values #ffe17c, #171e19, and #b7c6c2 for branded sections. MUST: Ensure all shadows have 0 blur radius. DO NOT: Use gradients or soft shadows. DO NOT: Use rounded corners on buttons larger than 12px; keep the aesthetic geometric.

## Resolve internal visual ambiguities without diluting style

The radial-dot pattern is allowed; no tonal/color gradients. Prefer an SVG dot
tile sized32x32 at10% opacity to avoid a CSS gradient implementation. 10x10,
16x16 and24x24 denote Tailwind sizes40/64/96px respectively. Special 8px push
button hover retains4px shadow; standard4px shadow becomes0 after translation.
The how-it-works 4px rings are solid colored borders, not blurred glows. Pure
white/black and specifically named neutral/card/chrome colors are allowed;
branded section fills remain strictly yellow/charcoal/sage. No star rating is
rendered because authentic-content requirements override that one decoration.
