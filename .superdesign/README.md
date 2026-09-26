# Superdesign exploration — 2026-09-26

Design artifacts only; no production implementation. Authentication verified for
Personal. Node 22.23.3 is used from the existing npm cache with process-only wrappers.
No permanent PATH/runtime changes. `session.json` records returned remote IDs and
URLs; no credentials are stored here.

The six `init/` documents describe the actual current source. `design-system.md`
contains the baseline and two independent new directions, with Inter mandatory.
`context-files.json` is the exact selected source payload; `context/product-states.md`
documents the source semantics omitted with network/pure-data code.

The initial generated reproduction required deterministic correction: it altered
copy and market/report details. `tools/build-baseline.mjs` renders the real React
components using existing dependencies into ignored temporary HTML. Its offline
preview script permits state inspection without calling the product APIs. The
corrected HTML was imported as version 2 of the same remote baseline, preserving
the original version and without spending an additional generation.

Windows command forwarding requires a FLAT argument array. In PowerShell do not
wrap `ConvertFrom-Json` arrays in `@(...)`: this environment preserves a nested
array, causing the context list to reach npm as one space-delimited string and
the two branch prompts to be mispositioned. Use a plain assignment and add each
prompt/context path individually to the CLI argument array before splatting.
Keep prompts single-line and compact to stay within Windows command length.

`resume.json` stores whole-file SHA-256 fingerprints, baseline/component/logo IDs,
and candidate metadata. The baseline remains active until the user selects a
direction. Temporary HTML/build files are ignored by `tmp/.gitignore`.
