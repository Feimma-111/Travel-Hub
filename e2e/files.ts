import type { Page } from '@playwright/test';

/**
 * A ticket PDF with no embedded fonts, one line in Latin and one in Japanese.
 * It only draws if PDF.js can load its own fonts and character maps.
 */
export function ticketPdf(): Buffer {
  const text = 'BT /F1 28 Tf 40 340 Td (TICKET SMPL01) Tj ET\nBT /F2 28 Tf 40 280 Td <93 8c 8b 9e> Tj ET\n40 40 120 120 re f';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiMin-W3 /Encoding /90ms-RKSJ-H /DescendantFonts [7 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiMin-W3 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> /FontDescriptor 8 0 R >>',
    '<< /Type /FontDescriptor /FontName /HeiseiMin-W3 /Flags 6 /FontBBox [-123 -257 1001 910] /ItalicAngle 0 /Ascent 709 /Descent -241 /CapHeight 709 /StemV 69 >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

/** A real browser-made PDF with several pages, like an insurance policy. */
export async function policyPdf(page: Page): Promise<Buffer> {
  const maker = await page.context().newPage();
  await maker.setContent([1, 2, 3, 4, 5, 6].map((n) => `<h1 style="font-size:80px;break-after:page">Policy page ${n}</h1>`).join(''));
  const pdf = await maker.pdf({ format: 'A4' });
  await maker.close();
  return pdf;
}

/** A checkerboard standing in for a QR code. */
export async function qrPng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 210, height: 210 });
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 210, 210);
    ctx.fillStyle = '#000';
    for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if ((x * 7 + y * 13) % 3 === 0) ctx.fillRect(x * 10, y * 10, 10, 10);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return Buffer.from(base64, 'base64');
}
