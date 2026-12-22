import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";

GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("pdf.worker.min.mjs");

function groupItemsIntoRows(items) {
  const rows = [];
  const tolerance = 2.5;

  for (const item of items) {
    if (!item.str?.trim()) continue;
    const x = item.transform?.[4] ?? 0;
    const y = item.transform?.[5] ?? 0;
    let row = rows.find((candidate) => Math.abs(candidate.y - y) <= tolerance);
    if (!row) {
      row = { y, items: [] };
      rows.push(row);
    }
    row.items.push({ x, width: item.width ?? 0, text: item.str.trim() });
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) => {
      const sortedItems = row.items.sort((a, b) => a.x - b.x);
      return {
        y: row.y,
        items: sortedItems,
        text: sortedItems
          .map((item) => item.text)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim(),
      };
    })
    .filter((row) => row.text);
}

export async function extractPdfDocument(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loading = getDocument({ data: bytes });
  try {
    const document = await loading.promise;
    if (document.numPages > 100) throw new RangeError();
    const allRows = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const rows = groupItemsIntoRows(content.items).map((row) => ({ ...row, page: pageNumber }));
      allRows.push(...rows);
      if (allRows.length > 5000) throw new RangeError();
    }

    const formFields = [];
    for (const [name, fields] of Object.entries((await document.getFieldObjects()) || {})) {
      for (const field of fields)
        if (field.type === "text" && !field.password && field.value)
          formFields.push([name, field.value]);
    }
    return { rows: allRows, formFields };
  } finally {
    await loading.destroy();
  }
}
