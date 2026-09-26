# Extractable reusable UI patterns

No component entities are extracted by init. This is a menu only. Static labels, icons, sources, styling and typography must not become artificial configurable props. Inter is required throughout.

## PillHeader

- Source: `packages/ui/src/index.tsx`
- Category: layout
- Description: Shared brand/navigation/action header used by homepage and preview.
- Extractable props: homeHref, scanHref, serviceHref, showAction.
- Hardcoded: product name, inline BrandGlyph SVG, navigation labels, styles.

## PageFooter

- Source: `apps/web/src/app/page.tsx` inline footer
- Category: layout
- Description: Product identity and descriptor at end of page.
- Extractable props: none.
- Hardcoded: product name, descriptor, styles.

## Button

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Primary/secondary/quiet/dark actions with loading and disabled states.
- Extractable props: isLoading, isDisabled.
- Hardcoded: action label in its use context, spinner SVG, styling.

## Field

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Associated label and hint/error with native TextInput or Select.
- Extractable props: isInvalid, isDisabled, showHint.
- Hardcoded: label and hint copy for a given field, styles.

## MarketSelector

- Source: `apps/web/src/lib/scan-ui/market-selector.tsx`
- Category: basic
- Description: Searchable country checkbox selector with exclusive worldwide mode.
- Extractable props: isExpanded, isWorldwide, selectedCount, hasSearchResults.
- Hardcoded: supported country names/codes, warning, action labels, icons and styles.

## Alert

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Status or error notice for lifecycle and service messages.
- Extractable props: isVisible, showRetry.
- Hardcoded: state-specific truthful message, icon if used, styles.

## StatusPill

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Lifecycle label with secondary color signal.
- Extractable props: currentStatus.
- Hardcoded: status labels and color mapping.

## PhaseChips

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Five deterministic phases with matching ProgressTrack.
- Extractable props: currentPhase.
- Hardcoded: phase labels, number/order of phases, styles.

## FilterPills

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Category filters and exclusive report counts.
- Extractable props: currentFilter, categoryCounts.
- Hardcoded: outcome category labels, ordering, styles.

## KpiBlock

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: One count and its outcome category label.
- Extractable props: count.
- Hardcoded: outcome category title in context, styles.

## AuditDisclosure

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Rule heading, outcome and expandable observation/detail.
- Extractable props: isExpanded, showOriginalOutcome, showHumanReview.
- Hardcoded: fixture-specific title/text/metadata, chevron, style.

## ExpandableDetail

- Source: `packages/ui/src/index.tsx`
- Category: basic
- Description: Native disclosure for limitations and technical detail.
- Extractable props: isExpanded.
- Hardcoded: section labels, content for context, icon and styling.
