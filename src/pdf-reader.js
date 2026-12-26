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
    row.items.push({ x, width: item.width ?? 0, height: item.height ?? 0, text: item.str.trim() });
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

async function scan(page) {
  const { width, height } = page.getViewport({ scale: 1 });
  const scale = Math.min(4, 3200 / Math.max(width, height), Math.sqrt(6500000 / (width * height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  await page.render({ canvasContext: ctx, viewport }).promise;
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const pixels = new Uint8Array(rgba.length / 4);
  // Separate colored handwriting/overprints from black rules and captions.
  const ink = new Uint8Array(pixels.length).fill(255);
  let colored = 0;
  for (let i = 0; i < pixels.length; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    pixels[i] = (r + 2 * g + b) / 4;
    const saturation = Math.max(r, g, b) - Math.min(r, g, b);
    if (saturation > 38 && pixels[i] < 205) {
      ink[i] = Math.max(0, 230 - 2 * saturation);
      colored++;
    }
  }
  const worker = new Worker(chrome.runtime.getURL("ocr.js"));
  let timer;
  try {
    const words = await new Promise((resolve, reject) => {
      timer = setTimeout(reject, 45000);
      worker.onmessage = (e) => e.data ? resolve(e.data) : reject(new Error());
      worker.onerror = reject;
      const extra = colored > 200 && colored < pixels.length / 10 ? ink : null;
      worker.postMessage({ width: canvas.width, height: canvas.height, pixels, extra }, [pixels.buffer, ink.buffer]);
    });
    const items = [];
    for (const word of words) {
      const prev = items.at(-1);
      if (prev && prev.line === word.line && word.x - prev.right < word.h * 1.5) {
        prev.text += " " + word.text;
        prev.right = word.x + word.w;
      } else items.push({ ...word, right: word.x + word.w });
    }
    return items.filter((item, i) => !item.line.startsWith("ink") || !items.slice(0, i).some(
      other => other.text === item.text && Math.abs(other.y - item.y) < item.h &&
        Math.abs(other.x - item.x) < item.h,
    )).map(({ text }) => ({ text, ocr: true }));
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

export async function extractPdfDocument(file, progress) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loading = getDocument({ data: bytes });
  try {
    const document = await loading.promise;
    if (document.numPages > 100) throw new RangeError();
    const allRows = [];
    const formFields = [];
    const objects = await document.getFieldObjects();
    for (const [name, fields] of objects instanceof Map ? objects : Object.entries(objects || {})) {
      const values = new Set(fields.filter(f => f.type === "text" && !f.password && f.value).map(f => f.value));
      for (const value of values) formFields.push([name, value]);
    }
    let scans = 0;

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      let rows = groupItemsIntoRows(content.items);
      if (!rows.length && !formFields.length) {
        if (++scans > 3) throw new RangeError();
        progress?.("Reconhecendo texto localmente · página " + pageNumber);
        rows = await scan(page);
      }
      allRows.push(...rows.map((row) => ({ ...row, page: pageNumber })));
      if (allRows.length > 5000) throw new RangeError();
    }

    return { rows: allRows, formFields };
  } finally {
    await loading.destroy();
  }
}
