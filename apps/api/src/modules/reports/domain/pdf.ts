import PDFDocument from 'pdfkit';
import type { ReportDocument } from './report-data';

const MARGIN = 48;
const PAGE_BOTTOM = 790;

/** Dessine le rapport en PDF (A4, polices standard, aucun fichier ni réseau). */
export function renderReportPdf(report: ReportDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      bufferPages: true,
      info: { Title: report.title, Producer: 'Salissa' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const width = doc.page.width - MARGIN * 2;

    doc.font('Helvetica-Bold').fontSize(20).text(report.title);
    doc.font('Helvetica').fontSize(11).fillColor('#444444').text(report.subtitle);
    doc.moveDown(0.8).fillColor('#000000');

    for (const section of report.sections) {
      if (doc.y > PAGE_BOTTOM - 80) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(14).text(section.title);
      doc.moveDown(0.2);
      doc.font('Helvetica').fontSize(11);
      for (const line of section.lines) doc.text(line, { width });
      if (section.table) drawTable(doc, section.table, width);
      doc.moveDown(0.8);
    }

    doc.moveDown(0.5);
    if (doc.y > PAGE_BOTTOM - 70) doc.addPage();
    doc.font('Helvetica-Oblique').fontSize(9).fillColor('#444444').text(report.footer, { width });

    // Numéros de page, une fois la mise en page terminée.
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#444444')
        .text(`Page ${i + 1} sur ${range.count}`, MARGIN, 810, {
          width,
          align: 'center',
          lineBreak: false,
        });
    }
    doc.end();
  });
}

function drawTable(doc: PDFKit.PDFDocument, rows: string[][], width: number): void {
  const columns = rows[0]?.length ?? 1;
  const widths = columnWidths(columns, width);
  const [header, ...body] = rows;
  const drawRow = (cells: string[], bold: boolean) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
    const height =
      Math.max(
        ...cells.map((cell, i) => doc.heightOfString(cell || ' ', { width: widths[i]! - 8 })),
      ) + 8;
    if (doc.y + height > PAGE_BOTTOM) {
      doc.addPage();
      if (!bold && header) drawRow(header, true);
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
    }
    const top = doc.y;
    let x = MARGIN;
    cells.forEach((cell, i) => {
      doc.text(cell, x + 4, top + 4, { width: widths[i]! - 8 });
      x += widths[i]!;
    });
    doc
      .moveTo(MARGIN, top + height)
      .lineTo(MARGIN + width, top + height)
      .strokeColor('#BBBBBB')
      .lineWidth(0.5)
      .stroke();
    doc.x = MARGIN;
    doc.y = top + height;
  };
  if (header) drawRow(header, true);
  for (const row of body) drawRow(row, false);
}

function columnWidths(columns: number, width: number): number[] {
  if (columns === 2) return [width * 0.3, width * 0.7];
  if (columns === 3) return [width * 0.28, width * 0.42, width * 0.3];
  if (columns === 4) return [width * 0.28, width * 0.17, width * 0.3, width * 0.25];
  return Array.from({ length: columns }, () => width / columns);
}
