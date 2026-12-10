// Extract text from a PDF one page at a time, reconstructing lines and rough
// column structure from the text-item coordinates. This keeps tables readable
// instead of collapsing every cell into one run-on paragraph.

export interface PdfPage {
  page: number;
  text: string;
}

interface Item {
  str: string;
  x: number;
  y: number;
  w: number;
}

// pdfjs ships as ESM; load it lazily so this CommonJS build stays simple.
async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return pdfjs;
}

function rowsToText(items: Item[]): string {
  if (items.length === 0) return "";

  // Group items into lines by y-position (PDF y grows upward).
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Item[][] = [];
  const yTolerance = 3;
  for (const item of items) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - item.y) <= yTolerance) line.push(item);
    else lines.push([item]);
  }

  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x);
      let text = "";
      let prevEnd = line[0].x;
      for (const item of line) {
        const gap = item.x - prevEnd;
        // A wide horizontal gap between items usually means a column break in a
        // table; mark it so the structure survives into the chunk text.
        if (text && gap > 20) text += "   |   ";
        else if (text && gap > 2) text += " ";
        text += item.str;
        prevEnd = item.x + item.w;
      }
      return text.trimEnd();
    })
    .filter((l) => l.trim().length > 0)
    .join("\n");
}

export async function extractPdf(data: Buffer): Promise<PdfPage[]> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: true }).promise;
  const pages: PdfPage[] = [];

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();
    const items: Item[] = content.items
      .map((raw: any) => ({
        str: raw.str as string,
        x: raw.transform[4] as number,
        y: raw.transform[5] as number,
        w: (raw.width as number) ?? 0,
      }))
      .filter((it: Item) => it.str.length > 0);
    pages.push({ page: pageNum, text: rowsToText(items) });
  }

  await doc.destroy();
  return pages;
}
