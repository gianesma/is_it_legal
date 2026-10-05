import PDFDocument from "pdfkit";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FONT_CODE_POINT_RANGES } from "../../fonts/pdf/coverage";
import { AUDIT_DISCLAIMER, PRODUCT_NAME } from "@site-compliance/shared";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { publicReportDocument } from "../scan-ui/report-export";
import {
  buildReportViewModel,
  OUTCOME_PRIORITY,
  OVERALL_LEVEL_LABELS,
} from "../scan-ui/report-view";
import type { PresentationOutcome, RuleCardVM } from "../scan-ui/report-view";
import { SCAN_STATUS_LABELS } from "../scan-ui/summary";

/**
 * Node-only A4 technical dossier, built with the locally bundled Unicode fonts. No browser, no
 * remote asset, no HTML and no raw evidence: the renderer reads the same public, already-redacted
 * projection as the on-screen report (`publicReportDocument`) plus the pure view-model derived
 * from it, and it never emits an ISO timestamp, a machine code or the AI correction prompt.
 *
 * Composition is measured before it is drawn: every block exposes one height function and one
 * draw function that mirror each other, so headings never sit alone at the bottom of a page, an
 * observation that fits on a page is never split across two, and a genuinely longer one flows
 * without leaving an almost-empty page behind.
 */

const INK = "#171e19";
const MUTED = "#4a544d";
const HAIR = "#c2cbc6";
const CELL = "#f1f4f2";
const NOTICE = "#ffe17c";

/** The two groups the front index splits the attention outcomes into, in presentation order. */
const ATTENTION: readonly PresentationOutcome[] = ["potential_concern", "technical_error"];
const MANUAL: readonly PresentationOutcome[] = ["manual_review_required", "inconclusive"];
const POSITIVE: readonly PresentationOutcome[] = ["no_concern_observed"];

const APPLICABILITY_STATUS_LABELS: Record<string, string> = {
  applicable: "Applicabile",
  not_applicable: "Non applicabile",
  unknown: "Da determinare",
};

/** Catalog reason codes are never printed as-is: they are internal sequences. */
const APPLICABILITY_REASON_LABELS: Record<string, string> = {
  global: "regola di portata generale",
  operator: "in base al paese della sede legale dichiarato",
  target_market: "in base ai mercati di destinazione dichiarati",
  worldwide: "mercati di destinazione dichiarati: tutti i paesi",
  outside_scope: "fuori dall’ambito dichiarato",
  unsupported_scope: "ambito dichiarato non supportato",
  inactive: "regola non attiva nella versione di catalogo usata",
  outside_validity: "fuori dalla validità temporale della regola",
};

/** Counts grid labels: the seven exclusive categories, named the way the dossier reads them. */
const COUNT_LABELS: Record<PresentationOutcome, string> = {
  potential_concern: "Possibili criticità",
  technical_error: "Controlli non riusciti",
  manual_review_required: "Verifiche manuali",
  inconclusive: "Esiti non determinati",
  not_observed_static: "Senza segnali statici",
  no_concern_observed: "Senza rilievi tecnici",
  not_applicable: "Non applicabili",
};

const DATE_FORMAT = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const DATE_TIME_FORMAT = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Node-only local PDF rendering, no browser, remote assets, HTML or raw evidence. */
export async function renderReportPdf(resource: ScanResourceV1): Promise<Uint8Array<ArrayBuffer>> {
  const report = publicReportDocument(resource);
  const viewModel = buildReportViewModel(resource);
  if (!report || !viewModel) throw new Error("report_unavailable");
  // Bound after the guard: the hoisted helpers below cannot see the narrowing of `viewModel`.
  const model = viewModel;
  validatePdfValue(report);
  validatePdfValue(model);
  const fontDirectory = join(process.cwd(), "src/fonts/pdf");
  const [regular, bold] = await Promise.all([
    readFile(join(fontDirectory, "DejaVuSans.ttf")),
    readFile(join(fontDirectory, "DejaVuSans-Bold.ttf")),
  ]);
  const created = new Date(resource.updatedAt);
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 58, bottom: 64, left: 56, right: 56 },
    bufferPages: true,
    info: {
      Title: "Report tecnico",
      Author: PRODUCT_NAME,
      Subject: model.hostname ?? "Destinazione non disponibile",
      CreationDate: Number.isNaN(created.getTime()) ? new Date() : created,
      ModDate: Number.isNaN(created.getTime()) ? new Date() : created,
    },
  });
  doc.registerFont("ReportRegular", regular);
  doc.registerFont("ReportBold", bold);
  const chunks: Uint8Array[] = [];
  const result = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    doc.on("data", (chunk: Uint8Array) => chunks.push(chunk));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", () => reject(new Error("pdf_generation_failed")));
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;
  const bottom = doc.page.height - doc.page.margins.bottom;

  /* --------------------------------------------------------------- primitives */

  function write(
    value: string,
    options: {
      size: number;
      bold?: boolean;
      color?: string;
      gap?: number;
      indent?: number;
      x?: number;
      y?: number;
      width?: number;
      align?: "left" | "center" | "right";
      lineBreak?: boolean;
      characterSpacing?: number;
      height?: number;
      ellipsis?: boolean;
    },
  ) {
    const indent = options.indent ?? 0;
    const x = options.x ?? left + indent;
    const textWidth = options.width ?? width - indent;
    doc
      .font(options.bold ? "ReportBold" : "ReportRegular")
      .fontSize(options.size)
      .fillColor(options.color ?? INK)
      .text(pdfText(value), x, options.y ?? doc.y, {
        width: textWidth,
        lineGap: options.gap ?? 2.5,
        align: options.align ?? "left",
        lineBreak: options.lineBreak ?? true,
        ...(options.characterSpacing === undefined
          ? {}
          : { characterSpacing: options.characterSpacing }),
        ...(options.height === undefined ? {} : { height: options.height }),
        ...(options.ellipsis === undefined ? {} : { ellipsis: options.ellipsis }),
      });
  }

  function measure(
    value: string,
    size: number,
    bold: boolean,
    textWidth = width,
    gap = 2.5,
  ): number {
    return doc
      .font(bold ? "ReportBold" : "ReportRegular")
      .fontSize(size)
      .heightOfString(pdfText(value), { width: textWidth, lineGap: gap });
  }

  /** Never start a heading or a short block in the last strip of a page. */
  function ensureSpace(height: number) {
    if (doc.y + height > bottom) doc.addPage();
  }

  function italianDate(value: string | null, withTime = false): string {
    if (!value) return "non disponibile";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "non disponibile";
    return (withTime ? DATE_TIME_FORMAT : DATE_FORMAT).format(date);
  }

  /* ------------------------------------------------------------------- blocks */

  type Block =
    | { kind: "text"; value: string; size: number; bold?: boolean; color?: string; gap: number }
    | { kind: "grid"; cells: [string, string][] }
    | { kind: "list"; items: string[] }
    | { kind: "sources"; items: { label: string; url: string }[] };

  const GRID_GAP = 8;
  const GRID_LABEL = 6.4;
  const GRID_VALUE = 8;

  function gridCellHeight(cells: [string, string][], count: number): number {
    const cellWidth = (width - GRID_GAP * (count - 1)) / count;
    return Math.max(
      28,
      ...cells.map(([, value]) => 15 + measure(value, GRID_VALUE, false, cellWidth - 12)),
    );
  }

  function blockHeight(block: Block): number {
    switch (block.kind) {
      case "text":
        return measure(block.value, block.size, block.bold ?? false, width, block.gap) + 4;
      case "grid":
        return gridCellHeight(block.cells, block.cells.length) + 10;
      case "list":
        return (
          block.items.reduce(
            (total, item) => total + measure(item, 8.5, false, width - 26) + 4,
            0,
          ) + 4
        );
      case "sources":
        return (
          block.items.reduce(
            (total, item, index) =>
              total +
              measure(`${index + 1}. ${item.label}`, 8.5, false, width - 20) +
              measure(item.url, 7.5, false, width - 30) +
              8,
            0,
          ) + 4
        );
    }
  }

  function drawBlock(block: Block) {
    switch (block.kind) {
      case "text": {
        write(block.value, {
          size: block.size,
          gap: block.gap,
          ...(block.bold === undefined ? {} : { bold: block.bold }),
          ...(block.color === undefined ? {} : { color: block.color }),
        });
        doc.y += 4;
        return;
      }
      case "grid": {
        const count = block.cells.length;
        const cellWidth = (width - GRID_GAP * (count - 1)) / count;
        const height = gridCellHeight(block.cells, count);
        ensureSpace(height + 10);
        const top = doc.y;
        block.cells.forEach(([label, value], index) => {
          const x = left + index * (cellWidth + GRID_GAP);
          doc.lineWidth(0.5).rect(x, top, cellWidth, height).fillAndStroke(CELL, HAIR);
          write(label.toUpperCase(), {
            size: GRID_LABEL,
            bold: true,
            color: MUTED,
            x: x + 6,
            y: top + 5,
            width: cellWidth - 12,
            lineBreak: false,
            characterSpacing: 0.3,
          });
          write(value, {
            size: GRID_VALUE,
            x: x + 6,
            y: top + 15,
            width: cellWidth - 12,
            gap: 1.5,
          });
        });
        doc.y = top + height + 10;
        return;
      }
      case "list": {
        block.items.forEach((item, index) => {
          const height = measure(item, 8.5, false, width - 26);
          ensureSpace(height + 6);
          const y = doc.y;
          write(`${index + 1}.`, {
            size: 8.5,
            bold: true,
            x: left,
            y,
            width: 16,
            align: "right",
            lineBreak: false,
          });
          write(item, { size: 8.5, x: left + 24, y, width: width - 26 });
          doc.y += 4;
        });
        return;
      }
      case "sources": {
        block.items.forEach((item, index) => {
          const label = `${index + 1}. ${item.label}`;
          const labelHeight = measure(label, 8.5, false, width - 20);
          const urlHeight = measure(item.url, 7.5, false, width - 30);
          ensureSpace(labelHeight + urlHeight + 10);
          const y = doc.y;
          write(label, { size: 8.5, x: left + 20, y, width: width - 20 });
          doc.link(left + 20, y, width - 20, labelHeight, item.url);
          const urlY = y + labelHeight + 1;
          write(item.url, { size: 7.5, color: MUTED, x: left + 30, y: urlY, width: width - 30 });
          doc.link(left + 30, urlY, width - 30, urlHeight, item.url);
          doc.y = urlY + urlHeight + 4;
        });
        return;
      }
    }
  }

  function block(value: string, size = 9, options: { bold?: boolean; color?: string } = {}): Block {
    return { kind: "text", value, size, gap: 3, ...options };
  }

  function heading(value: string, size = 10.5) {
    ensureSpace(measure(value, size, true) + 60);
    write(value, { size, bold: true, gap: 2 });
    doc.y += 2;
  }

  function sectionHeading(position: number, title: string) {
    ensureSpace(62);
    const y = doc.y;
    doc
      .lineWidth(0)
      .rect(left, y + 1.5, 17, 17)
      .fill(INK);
    write(String(position), {
      size: 9,
      bold: true,
      color: "#ffffff",
      x: left,
      y: y + 5.5,
      width: 17,
      align: "center",
      lineBreak: false,
    });
    write(title, { size: 13, bold: true, x: left + 25, y: y + 3, width: width - 25 });
    doc.y = y + 26;
    doc.moveTo(left, doc.y).lineTo(right, doc.y).lineWidth(1.1).strokeColor(INK).stroke();
    doc.y += 14;
  }

  /* --------------------------------------------------------------- first page */

  function cover() {
    write(PRODUCT_NAME.toUpperCase(), {
      size: 7.5,
      bold: true,
      color: MUTED,
      lineBreak: false,
      characterSpacing: 1.4,
    });
    doc.y += 6;
    doc.moveTo(left, doc.y).lineTo(right, doc.y).lineWidth(2).strokeColor(INK).stroke();
    doc.y += 26;
    write("Report tecnico", { size: 22, bold: true, gap: 2 });
    doc.y += 2;
    write(model.hostname ?? "Destinazione non disponibile", { size: 15, bold: true, gap: 2 });
    doc.y += 4;
    write(`Osservazione del ${italianDate(model.finishedAt)}`, { size: 9, color: MUTED });
    doc.y += 6;
    drawBlock({
      kind: "grid",
      cells: [
        ["Stato", SCAN_STATUS_LABELS[model.status] ?? model.status],
        ["Copertura", model.coverage.partialEvidence ? "Parziale" : "Ambito osservato"],
        ["Catalogo", model.catalogVersion ?? "non indicato"],
      ],
    });
    doc.y += 4;

    if (model.coverage.partialEvidence) {
      const notice: Block[] = [
        block(
          "La raccolta delle osservazioni non è completa e prevale su ogni lettura positiva di questo documento. I risultati si limitano all’ambito osservato.",
          9,
          { bold: true },
        ),
        ...(model.coverage.warnings.length > 0
          ? [
              {
                kind: "list",
                items: model.coverage.warnings,
              } satisfies Block,
            ]
          : []),
      ];
      const height = 34 + notice.reduce((total, item) => total + blockHeight(item), 0) + 4;
      ensureSpace(height + 12);
      const top = doc.y;
      doc.lineWidth(1.4).rect(left, top, width, height).fillAndStroke(NOTICE, INK);
      doc.lineWidth(0).rect(left, top, 7, height).fill(INK);
      doc.y = top + 14;
      write("RACCOLTA PARZIALE", {
        size: 10,
        bold: true,
        x: left + 20,
        width: width - 32,
        lineBreak: false,
      });
      doc.y = top + 32;
      const inner = width - 44;
      for (const item of notice) {
        if (item.kind === "text")
          write(item.value, { size: 9, bold: true, x: left + 20, width: inner, gap: 3 });
        else if (item.kind === "list") {
          for (const warning of item.items) {
            write(`— ${warning}`, { size: 8.5, x: left + 20, width: inner, gap: 2 });
            doc.y += 2;
          }
        } else drawBlock(item);
        doc.y += 4;
      }
      doc.y = top + height + 16;
    }

    ensureSpace(150);
    heading("Sintesi esecutiva", 11.5);
    drawBlock({
      kind: "grid",
      cells: [
        ["Livello della lettura", OVERALL_LEVEL_LABELS[model.overall.level]],
        ["Rischio tecnico massimo", model.maxRisk ?? "Non determinato"],
        [
          "Verifica umana",
          model.requiresHumanReview ? "Necessaria" : "Non richiesta dai controlli",
        ],
      ],
    });
    doc.y += 6;

    heading("Conteggi dei controlli", 11.5);
    countsGrid();
    doc.y += 12;

    // The closing warning anchors the foot of the cover when the composed blocks leave room,
    // so the first page reads as a title page and not as a truncated page.
    const warningTop = bottom - 58;
    if (doc.y + 44 <= warningTop) doc.y = warningTop;
    else ensureSpace(64);
    write("Osservazione tecnica, non una certificazione.", { size: 9.5, bold: true, gap: 3 });
    doc.y += 2;
    write(AUDIT_DISCLAIMER, { size: 8.5, color: MUTED, gap: 3 });
    doc.y += 6;
  }

  /**
   * Ordered grid of the exclusive presentation counts, in the same priority order as the report.
   * The dossier names the categories in full: the short filter labels of the on-screen toolbar
   * ("Tecnici", "Revisione manuale") would not stand on their own on paper.
   */
  function countsGrid() {
    const cells: [string, string][] = OUTCOME_PRIORITY.map((key) => [
      COUNT_LABELS[key],
      String(model.presentationCounts[key]),
    ]);
    const columns = 4;
    const gap = 8;
    const cellWidth = (width - gap * (columns - 1)) / columns;
    const cellHeight = 46;
    const rows = Math.ceil(cells.length / columns);
    ensureSpace(rows * cellHeight + (rows - 1) * gap + 8);
    const top = doc.y;
    cells.forEach(([label, value], index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = left + column * (cellWidth + gap);
      const y = top + row * (cellHeight + gap);
      doc.lineWidth(0.5).rect(x, y, cellWidth, cellHeight).fillAndStroke(CELL, HAIR);
      write(value, { size: 17, bold: true, x: x + 8, y: y + 6, width: cellWidth - 16, gap: 1 });
      write(label, {
        size: 7,
        color: MUTED,
        x: x + 8,
        y: y + 28,
        width: cellWidth - 16,
        gap: 1.5,
      });
    });
    const usedRows = Math.ceil(cells.length / columns);
    doc.y = top + usedRows * cellHeight + (usedRows - 1) * gap + 10;
    write(`${model.orderedCards.length} controlli considerati · categorie esclusive`, {
      size: 7.5,
      color: MUTED,
      x: left,
      y: doc.y,
      width,
      gap: 1.5,
    });
    doc.y += 4;
  }

  /* ---------------------------------------------------------------- index rows */

  /**
   * Progressive number of every observation as it is printed in the complete report: the
   * reading order of the grouped dossier, so the numbers in the front index, in the sections
   * and in "Report completo" are the same numbers for the same rows.
   */
  const readingOrder = new Map<string, number>();
  for (const theme of model.themes)
    for (const card of theme.cards)
      if (!readingOrder.has(card.evaluationId))
        readingOrder.set(card.evaluationId, readingOrder.size + 1);

  function positionOf(card: RuleCardVM): number {
    return readingOrder.get(card.evaluationId) ?? model.orderedCards.indexOf(card) + 1;
  }

  /** Compact index of one outcome group: number, title, outcome and jurisdiction — no repetition. */
  function indexTable(cards: readonly RuleCardVM[], empty: string) {
    if (cards.length === 0) {
      write(empty, { size: 8.5, color: MUTED });
      doc.y += 6;
      return;
    }
    const outcomeWidth = 150;
    const titleWidth = width - outcomeWidth - 12;
    for (const card of [...cards].sort((a, b) => positionOf(a) - positionOf(b))) {
      const title = `${positionOf(card)}. ${card.title}`;
      const titleHeight = measure(title, 9, false, titleWidth);
      const outcomeHeight = measure(card.outcomeLabel, 7.5, false, outcomeWidth);
      const height = Math.max(titleHeight, outcomeHeight) + 5;
      ensureSpace(height + 6);
      const y = doc.y;
      write(title, { size: 9, x: left, y, width: titleWidth });
      write(card.outcomeLabel, {
        size: 7.5,
        color: MUTED,
        x: right - outcomeWidth,
        y: y + 1,
        width: outcomeWidth,
        align: "right",
      });
      doc.y = y + titleHeight + 2;
      write(card.jurisdiction, {
        size: 7.5,
        color: MUTED,
        x: left + 12,
        width: titleWidth,
        gap: 1.5,
      });
      doc
        .moveTo(left, doc.y + 5)
        .lineTo(right, doc.y + 5)
        .lineWidth(0.4)
        .strokeColor(HAIR)
        .stroke();
      doc.y += 10;
    }
  }

  /* ------------------------------------------------------------------- dossier */

  function observation(card: RuleCardVM) {
    const position = positionOf(card);
    const blocks: Block[] = [];
    if (card.explanation) blocks.push(block(card.explanation, 9, { bold: true }));
    blocks.push(block(card.rationale, 9));
    if (card.originalOutcomeLabel)
      blocks.push(
        block(`esito tecnico originale del catalogo: ${card.originalOutcomeLabel}`, 7.5, {
          color: MUTED,
        }),
      );
    if (card.applicability)
      blocks.push(
        block(`Applicabilità dichiarata: ${applicabilityReason(card)}`, 7.5, { color: MUTED }),
      );
    if (card.note) blocks.push(block(card.note, 7.5, { color: MUTED }));
    if (card.suggestions.length > 0)
      blocks.push({ kind: "text", value: "Suggerimenti", size: 8.5, bold: true, gap: 2 });
    for (const suggestion of card.suggestions) blocks.push(block(suggestion, 8.5));
    if (card.sources.length > 0)
      blocks.push({ kind: "text", value: "Fonti", size: 8.5, bold: true, gap: 2 });
    if (card.sources.length > 0) blocks.push({ kind: "sources", items: card.sources });

    const grids: Block[] = [
      {
        kind: "grid",
        cells: [
          ["Giurisdizione", card.jurisdiction],
          ["Rischio", card.riskLabel ?? "Non determinato"],
          ["Confidenza", card.confidenceLabel],
          ["Applicabilità", applicabilityStatus(card)],
        ],
      },
    ];

    const titleHeight = measure(card.title, 10, true, width - 34);
    // The outcome label already says when a human check is required: the flag is only added
    // when it carries information the label does not.
    const metaLine = [
      card.ruleId,
      card.outcomeLabel,
      card.requiresHumanReview && !/verifica umana/i.test(card.outcomeLabel)
        ? "verifica umana richiesta"
        : null,
    ]
      .filter((part) => part !== null)
      .join(" · ");
    const metaHeight = measure(metaLine, 7.5, false, width - 34);
    const bodyHeight =
      grids.reduce((total, item) => total + blockHeight(item), 0) +
      blocks.reduce((total, item) => total + blockHeight(item), 0) +
      10;

    // Keep the whole observation on one page whenever it can fit on a page at all.
    const total = titleHeight + metaHeight + bodyHeight + 14;
    if (total <= bottom - doc.page.margins.top) ensureSpace(total);
    else ensureSpace(titleHeight + metaHeight + 60);

    const top = doc.y;
    doc.lineWidth(0).rect(left, top, 15, 15).fill(INK);
    write(String(position), {
      size: 8,
      bold: true,
      color: "#ffffff",
      x: left,
      y: top + 4,
      width: 15,
      align: "center",
      lineBreak: false,
    });
    doc.y = top;
    write(card.title, { size: 10, bold: true, x: left + 22, width: width - 22, gap: 2 });
    write(metaLine, { size: 7.5, color: MUTED, x: left + 22, width: width - 22, gap: 1.5 });
    doc.y += 8;
    for (const item of grids) drawBlock(item);
    for (const item of blocks) drawBlock(item);
    doc
      .moveTo(left, doc.y + 2)
      .lineTo(right, doc.y + 2)
      .lineWidth(0.5)
      .strokeColor(HAIR)
      .stroke();
    doc.y += 18;
  }

  function applicabilityStatus(card: RuleCardVM): string {
    const status = card.applicability?.status ?? "unknown";
    return APPLICABILITY_STATUS_LABELS[status] ?? status;
  }

  function applicabilityReason(card: RuleCardVM): string {
    const reason = card.applicability?.reason ?? "";
    return APPLICABILITY_REASON_LABELS[reason] ?? reason;
  }

  function groupedByTheme(cards: readonly RuleCardVM[]) {
    for (const theme of model.themes) {
      const themeCards = cards.filter((card) => theme.cards.includes(card));
      if (themeCards.length === 0) continue;
      heading(theme.label);
      doc.y += 4;
      for (const card of themeCards) observation(card);
    }
  }

  /* ------------------------------------------------------------------ document */

  cover();
  doc.addPage();

  sectionHeading(1, "Sintesi esecutiva");
  write(model.overall.message, { size: 10, gap: 4 });
  doc.y += 10;
  for (const note of [
    "Le sette categorie di esito sono esclusive: ogni controllo compare in una sola di esse e la loro somma è il numero di controlli mostrati.",
    "Le assenze di segnali statici sono neutre: non sono esiti positivi e non confermano nulla.",
    "La raccolta parziale, quando presente, prevale su ogni lettura positiva.",
    "Nessun esito di questo documento è un verdetto legale o una certificazione di conformità.",
  ] as const) {
    const height = measure(note, 9, false, width - 16);
    ensureSpace(height + 6);
    const y = doc.y;
    write("·", { size: 9, bold: true, x: left, y, width: 10, lineBreak: false });
    write(note, { size: 9, x: left + 16, y, width: width - 16, gap: 2.5 });
    doc.y += 4;
  }

  const attentionCards = model.orderedCards.filter((card) =>
    ATTENTION.includes(card.presentationOutcome),
  );
  const manualCards = model.orderedCards.filter((card) =>
    MANUAL.includes(card.presentationOutcome),
  );
  const positiveCards = model.orderedCards.filter((card) =>
    POSITIVE.includes(card.presentationOutcome),
  );

  sectionHeading(2, "Aspetti che richiedono attenzione");
  write(
    "Controlli che hanno rilevato un possibile aspetto di attenzione o che non sono stati completati. I numeri rinviano al Report completo.",
    { size: 8.5, color: MUTED },
  );
  doc.y += 8;
  indexTable(attentionCards, "Nessun controllo in questa categoria.");

  sectionHeading(3, "Aspetti tecnici positivi osservati");
  write(
    "Controlli applicati in cui non è stato osservato alcun problema tecnico. Non sono una conferma di conformità.",
    { size: 8.5, color: MUTED },
  );
  doc.y += 8;
  indexTable(positiveCards, "Nessun esito tecnico positivo osservato.");

  sectionHeading(4, "Verifiche manuali e risultati inconclusivi");
  write(
    "Controlli che richiedono una verifica umana o che non hanno prodotto un esito determinato.",
    { size: 8.5, color: MUTED },
  );
  doc.y += 8;
  indexTable(manualCards, "Nessun controllo in questa categoria.");

  sectionHeading(5, "Report completo");
  write(
    `Tutti i ${model.orderedCards.length} controlli, raggruppati per tema. Ogni osservazione riporta esito, giurisdizione, rischio, confidenza, applicabilità, spiegazione, suggerimenti e fonti.`,
    { size: 8.5, color: MUTED },
  );
  doc.y += 12;
  groupedByTheme(model.orderedCards);
  if (model.orderedCards.length === 0) {
    write("Nessun controllo registrato per questa scansione.", { size: 9, color: MUTED });
    doc.y += 8;
  }

  sectionHeading(6, "Suggerimenti");
  if (model.suggestions.length > 0) {
    write(
      "Azioni correttive proposte dai controlli che richiedono attenzione. Restano ipotesi da verificare.",
      { size: 8.5, color: MUTED },
    );
    doc.y += 10;
    drawBlock({ kind: "list", items: model.suggestions });
  } else {
    write("Nessun suggerimento: i controlli applicati non hanno prodotto azioni correttive.", {
      size: 9,
      color: MUTED,
    });
    doc.y += 8;
  }

  sectionHeading(7, "Limitazioni della raccolta");
  if (report.limitazioni.length > 0) {
    drawBlock({ kind: "list", items: report.limitazioni });
  } else {
    write("Nessuna limitazione registrata: non è una garanzia di copertura completa.", {
      size: 9,
      color: MUTED,
    });
    doc.y += 8;
  }

  sectionHeading(8, "Fonti e metadati tecnici");
  const sources: { label: string; url: string }[] = [];
  for (const card of model.orderedCards)
    for (const source of card.sources)
      if (!sources.some((item) => item.url === source.url)) sources.push(source);
  heading("Fonti normative", 9.5);
  if (sources.length > 0) drawBlock({ kind: "sources", items: sources });
  else {
    write("Nessuna fonte registrata per questa scansione.", { size: 8.5, color: MUTED });
    doc.y += 6;
  }
  doc.y += 8;
  heading("Metadati della valutazione", 9.5);
  drawBlock({
    kind: "grid",
    cells: [
      ["Motore", model.technical.engineVersion],
      ["Registro giurisdizioni", model.technical.jurisdictionRegistryVersion],
      ["Valutazione", italianDate(model.technical.evaluatedAt, true)],
    ],
  });
  drawBlock({
    kind: "grid",
    cells: [
      ["Osservazioni raccolte", String(model.technical.evidenceCount)],
      ["Regole considerate", String(model.technical.consideredRules)],
      ["Regole applicate", String(model.technical.appliedRules)],
    ],
  });
  drawBlock({
    kind: "grid",
    cells: [
      ["Regole non applicabili", String(model.technical.notApplicableRules)],
      ["Regole indeterminate", String(model.technical.undeterminedRules)],
      ["Esito complessivo", OVERALL_LEVEL_LABELS[model.overall.level]],
    ],
  });
  doc.y += 8;
  write(AUDIT_DISCLAIMER, { size: 8, color: MUTED, gap: 3 });

  /* ------------------------------------------------------------- page finishes */

  const range = doc.bufferedPageRange();
  for (let page = range.start; page < range.start + range.count; page++) {
    doc.switchToPage(page);
    // The furniture lives inside the bottom margin: with the margin still in force any text
    // written here would be pushed onto a freshly appended page. The content is complete, so
    // releasing the margin for this pass is safe and keeps the document its real page count.
    doc.page.margins.bottom = 0;
    const footerY = doc.page.height - 40;
    doc
      .moveTo(left, footerY - 10)
      .lineTo(right, footerY - 10)
      .lineWidth(0.5)
      .strokeColor(HAIR)
      .stroke();
    write("Osservazioni tecniche — nessuna certificazione", {
      size: 7,
      color: MUTED,
      x: left,
      y: footerY,
      width: width - 60,
      lineBreak: false,
    });
    write(`${page + 1} / ${range.count}`, {
      size: 7,
      color: MUTED,
      x: right - 50,
      y: footerY,
      width: 50,
      align: "right",
      lineBreak: false,
    });
    if (page > range.start) {
      write(PRODUCT_NAME.toUpperCase(), {
        size: 6.5,
        bold: true,
        color: MUTED,
        x: left,
        y: 34,
        width: width / 2,
        lineBreak: false,
        characterSpacing: 1,
      });
      write(model.hostname ?? "Destinazione non disponibile", {
        size: 6.5,
        color: MUTED,
        x: left + width / 2,
        y: 34,
        width: width / 2,
        align: "right",
        lineBreak: false,
        ellipsis: true,
        height: 10,
      });
      doc.moveTo(left, 46).lineTo(right, 46).lineWidth(0.5).strokeColor(HAIR).stroke();
    }
  }
  doc.end();
  return result;
}

/** Never transliterate or substitute report text. Unsupported glyphs fail closed;
 * the endpoint returns its existing sanitized generation error, without a broken PDF. */
function pdfText(value: string): string {
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (
      code === 0xfffd ||
      (character !== "\n" &&
        !FONT_CODE_POINT_RANGES.some(([first, last]) => code >= first && code <= last))
    )
      throw new Error("pdf_unsupported_character");
  }
  return value;
}

function validatePdfValue(value: unknown): void {
  if (typeof value === "string") pdfText(value);
  else if (value && typeof value === "object") {
    for (const child of Object.values(value)) validatePdfValue(child);
  }
}
