import Papa from "papaparse";
import { workbook } from "./workbook.js";
import { parseAddress } from "./parser.js";

export class FileProblem extends Error {}
const clean = (v) =>
  String(v ?? "")
    .trim()
    .normalize("NFC");
const normalized = (v) => clean(v).replace(/\s+/g, " ").toLowerCase();
const labelPattern = /^([^:：=]{1,75}?)\s*[:：=]\s*(.*)$/u;

// Uma linha sem rótulo pode ser escolhida para esta vez, mas nunca vira uma regra por posição.
export function pdfSheet({ rows, formFields = [] }) {
  const fields = [];
  const add = (label, value, page = 1, temporary = false) => {
    if (!clean(value)) return;
    fields.push({ label: clean(label), value: clean(value), page, temporary });
  };
  for (const [name, value] of formFields) add(name, value);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      next = rows[i + 1];
    const chunks = [];
    let end = -Infinity;
    for (const item of row.items || []) {
      if (item.x > end + 24) chunks.push(item.text);
      else chunks[chunks.length - 1] += " " + item.text;
      end = item.x + item.width;
    }
    // Um PDF pode imprimir mais de um par na mesma linha.
    const parts = chunks.filter((s) => labelPattern.test(s)).length > 1 ? chunks : [row.text];
    for (let j = 0; j < parts.length; j++) {
      const part = parts[j];
      const match = part.match(labelPattern);
      if (!match) {
        add("Pág. " + row.page + " · linha " + (i + 1), part, row.page, true);
        continue;
      }
      let [, label, value] = match;
      if (!value && parts[j + 1] && !labelPattern.test(parts[j + 1])) value = parts[++j];
      if (!value && parts.length === 1 && next?.page === row.page && !labelPattern.test(next.text)) {
        value = next.text;
        i++;
      }
      if (!value) continue;
      add(label, value, row.page);
      if (label === "Address" && value.split(",").length >= 6) {
        for (const [key, part] of Object.entries(parseAddress(value))) add(key, part, row.page);
      }
    }
  }
  if (!fields.length)
    throw new FileProblem(
      "Sem texto para selecionar. Se o PDF for uma imagem, use OCR antes de importar.",
    );
  const labels = fields.map((f) => f.label);
  return {
    name: "Documento",
    pdf: true,
    temporary: fields.map((f) => f.temporary),
    rows: [
      { line: 0, cells: labels },
      { line: 1, cells: fields.map((f) => f.value) },
    ],
  };
}

export function csvSheet(text, tsv = false) {
  const parsed = Papa.parse(text, {
    delimiter: tsv ? "\t" : "",
    delimitersToGuess: [",", ";", "\t", "|"],
  });
  if (parsed.errors.some((e) => e.type === "Quotes"))
    throw new FileProblem("Confira as aspas do arquivo.");
  const rows = parsed.data
    .map((r, i) => ({ line: i + 1, cells: r.map(clean) }))
    .filter((r) => r.cells.some(Boolean));
  if (rows.length < 2)
    throw new FileProblem("Inclua uma linha de títulos e pelo menos uma linha de dados.");
  return { name: "Tabela", rows };
}

export function headerGuess(sheet) {
  if (sheet.pdf) return 0;
  const index = sheet.rows
    .slice(0, Math.min(15, sheet.rows.length - 1))
    .findIndex((r) => r.cells.filter(Boolean).length >= 2);
  return Math.max(0, index);
}

export function columns(sheet, header, record) {
  const labels = sheet.rows[header].cells,
    cells = sheet.rows[record].cells;
  const counts = new Map();
  for (const label of labels) counts.set(normalized(label), (counts.get(normalized(label)) || 0) + 1);
  return Array.from({ length: Math.max(labels.length, cells.length) }, (_, i) => {
    const label = clean(labels[i]);
    const temporary = !!sheet.temporary?.[i] || !label || counts.get(normalized(label)) !== 1;
    const name = label || "Sem título";
    return {
      name: temporary ? name + " · " + (i + 1) : name,
      key: temporary ? null : normalized(label),
      value: clean(cells[i]),
      index: i,
    };
  }).filter((c) => c.key || c.value || labels[c.index]);
}

export async function readSource(file) {
  if (file.size > 15 * 1024 * 1024) throw new FileProblem("Use um arquivo de até 15 MB.");
  let sheets;
  if (/\.pdf$/i.test(file.name)) {
    const { extractPdfDocument } = await import("./pdf-reader.js");
    sheets = [pdfSheet(await extractPdfDocument(file))];
  } else if (/\.xlsx$/i.test(file.name)) {
    sheets = workbook(new Uint8Array(await file.arrayBuffer()));
  } else if (/\.(csv|tsv)$/i.test(file.name)) {
    sheets = [csvSheet(await file.text(), /\.tsv$/i.test(file.name))];
  } else if (/\.txt$/i.test(file.name)) {
    sheets = [
      pdfSheet({
        rows: (await file.text())
          .split(/\r?\n/)
          .filter(Boolean)
          .map((text) => ({ text, page: 1 })),
      }),
    ];
  } else throw new FileProblem("Escolha um PDF, XLSX, CSV, TSV ou TXT.");
  if (!sheets.length) throw new FileProblem("Não encontrei abas visíveis com cabeçalho e dados.");
  if (sheets.some((s) => s.rows.length > 10001 || s.rows.some((r) => r.cells.length > 512 && !s.pdf)))
    throw new RangeError();
  return sheets;
}
