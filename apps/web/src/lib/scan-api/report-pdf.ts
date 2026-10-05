import PDFDocument from "pdfkit";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { publicReportDocument } from "../scan-ui/report-export";

/** Node-only local PDF rendering, no browser, remote assets, HTML or raw evidence. */
export async function renderReportPdf(resource: ScanResourceV1): Promise<Uint8Array<ArrayBuffer>> {
  const report = publicReportDocument(resource);
  if (!report) throw new Error("report_unavailable");
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 48, bottom: 52, left: 44, right: 44 },
    bufferPages: true,
    info: {
      Title: "Report tecnico",
      Author: "site-compliance-scanner",
      CreationDate: new Date(resource.updatedAt),
      ModDate: new Date(resource.updatedAt),
    },
  });
  const chunks: Uint8Array[] = [];
  const result = new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    doc.on("data", (chunk: Uint8Array) => chunks.push(chunk));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", () => reject(new Error("pdf_generation_failed")));
  });
  function text(value: string) {
    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor("#171717")
      .text(pdfText(value), { lineGap: 3, paragraphGap: 6 });
  }
  function heading(value: string) {
    if (doc.y > doc.page.height - 130) doc.addPage();
    doc
      .moveDown(0.5)
      .font("Helvetica-Bold")
      .fontSize(16)
      .fillColor("#171717")
      .text(pdfText(value), { paragraphGap: 8 });
  }
  doc.rect(44, 28, 507, 8).fill("#ffe500");
  heading("REPORT TECNICO");
  heading(report.destinazione ?? "Destinazione non disponibile");
  text(
    `Stato: ${report.stato} | Catalogo: ${report.catalogo ?? "-"} | Completata: ${report.completataIl ?? "-"}`,
  );
  if (report.raccoltaParziale) {
    heading("RACCOLTA PARZIALE");
    text(
      "La raccolta delle osservazioni non è completa. Ogni risultato si limita all'ambito osservato.",
    );
  }
  heading("Sintesi");
  text(report.sintesi);
  text(report.avvertenza);
  heading("Conteggi esclusivi");
  for (const section of report.sezioni) text(`${section.titolo}: ${section.controlli.length}`);
  for (const section of report.sezioni) {
    heading(
      section.categoria === "no_concern_observed"
        ? "Aspetti tecnici positivi osservati"
        : section.titolo,
    );
    if (!section.controlli.length) text("Nessun controllo in questa categoria.");
    for (const card of section.controlli) {
      heading(card.titolo);
      text(
        `${card.regola} | ${card.ambito} | Rischio: ${card.rischio ?? "non determinato"} | Confidenza: ${card.confidenza}`,
      );
      if (card.spiegazione) text(card.spiegazione);
      text(card.osservazione);
      if (card.applicabilita)
        text(`Applicabilità: ${card.applicabilita.status} - ${card.applicabilita.reason}`);
      text(`Verifica umana: ${card.verificaUmana ? "richiesta" : "non richiesta dal controllo"}`);
      if (card.nota) text(card.nota);
      for (const suggestion of card.suggerimenti) text(`Suggerimento: ${suggestion}`);
      for (const source of card.fonti) text(`Fonte: ${source.titolo}\n${source.url}`);
    }
  }
  heading("Limitazioni");
  for (const limitation of report.limitazioni) text(limitation);
  if (!report.limitazioni.length)
    text("Nessuna limitazione registrata; non è una garanzia di copertura completa.");
  heading("Metadati pubblici");
  text(
    `Motore: ${report.metadati.engineVersion}\nRegistro giurisdizioni: ${report.metadati.jurisdictionRegistryVersion}\nValutazione: ${report.metadati.evaluatedAt}\nOsservazioni: ${report.metadati.evidenceCount}\nRegole considerate: ${report.metadati.consideredRules}\nApplicate: ${report.metadati.appliedRules}\nNon applicabili: ${report.metadati.notApplicableRules}\nIndeterminate: ${report.metadati.undeterminedRules}`,
  );
  const range = doc.bufferedPageRange();
  for (let page = range.start; page < range.start + range.count; page++) {
    doc.switchToPage(page);
    doc
      .font("Helvetica")
      .fontSize(8)
      .text(
        `${page + 1} / ${range.count} - Osservazioni tecniche, nessuna certificazione`,
        44,
        doc.page.height - 34,
        { lineBreak: false },
      );
  }
  doc.end();
  return result;
}

/** Standard PDF fonts support Latin/Italian. Preserve other scalars as explicit code points,
 * never silently drop them or produce unreadable glyphs; no modification of licensed UI fonts. */
function pdfText(value: string): string {
  return [...value]
    .map((character) => {
      const code = character.codePointAt(0)!;
      if (character === "\n" || (code >= 32 && code <= 126) || (code >= 160 && code <= 255))
        return character;
      if (/['’‘]/.test(character)) return "'";
      if (/[“”]/.test(character)) return '"';
      if (/[–—‑]/.test(character)) return "-";
      if (character === "…") return "...";
      if (character === "€") return "EUR";
      return `[U+${code.toString(16).toUpperCase()}]`;
    })
    .join("");
}
