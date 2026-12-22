import { unzipSync, strFromU8 } from "fflate";

const all = (node, name) => Array.from(node.getElementsByTagNameNS("*", name));
const attr = (node, name) => node.getAttribute(name);
const text = (node) =>
  all(node, "t")
    .map((t) => t.textContent)
    .join("");
const formats = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);

function cellText(cell, strings, styles, epoch) {
  const type = attr(cell, "t");
  if (type === "inlineStr") return text(cell);
  const value = all(cell, "v")[0]?.textContent;
  if (!value || type === "e") return "";
  if (type === "s") return strings[Number(value)] ?? "";
  if (type === "b") return value === "1" ? "Sim" : "Não";
  if (type && type !== "n") return value;
  const style = styles[Number(attr(cell, "s"))];
  if (style?.date) {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n < 0 || n > 2958465 || (n === 60 && epoch === 1900)) return "";
    const start = epoch === 1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, n < 60 ? 31 : 30);
    return new Date(start + n * 86400000).toLocaleDateString("pt-BR", { timeZone: "UTC" });
  }
  return style?.digits ? value.padStart(style.digits, "0") : value;
}

// Só lê os XMLs da planilha. Não executa fórmulas nem segue referências externas.
export function workbook(bytes) {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      if (
        !/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
          file.name,
        )
      )
        return false;
      total += file.originalSize;
      if (total > 24 * 1024 * 1024) throw new RangeError();
      return true;
    },
  });
  function xml(path) {
    const data = files[path];
    if (!data) throw Error();
    const raw = strFromU8(data);
    if (/<!DOCTYPE/i.test(raw)) throw Error();
    const doc = new DOMParser().parseFromString(raw, "application/xml");
    if (all(doc, "parsererror").length) throw Error();
    return doc;
  }
  const book = xml("xl/workbook.xml");
  const epoch = /^(1|true)$/.test(all(book, "workbookPr")[0]?.getAttribute("date1904")) ? 1904 : 1900;
  const relations = new Map(
    all(xml("xl/_rels/workbook.xml.rels"), "Relationship")
      .filter((r) => attr(r, "TargetMode") !== "External")
      .map((r) => [
        attr(r, "Id"),
        new URL(attr(r, "Target"), "https://local.invalid/xl/").pathname.slice(1),
      ]),
  );
  const strings = files["xl/sharedStrings.xml"] ? all(xml("xl/sharedStrings.xml"), "si").map(text) : [];
  const styles = [];
  if (files["xl/styles.xml"]) {
    const doc = xml("xl/styles.xml");
    const custom = new Map(all(doc, "numFmt").map((e) => [attr(e, "numFmtId"), attr(e, "formatCode")]));
    const xfs = all(doc, "cellXfs")[0];
    if (xfs)
      for (const xf of all(xfs, "xf")) {
        const id = attr(xf, "numFmtId"),
          code = custom.get(id) || "";
        styles.push({
          date: formats.has(+id) || /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")),
          digits: /^0{2,32}$/.test(code) ? code.length : 0,
        });
      }
  }
  const sheets = [];
  for (const sheet of all(book, "sheet")) {
    if (["hidden", "veryHidden"].includes(attr(sheet, "state"))) continue;
    const path = relations.get(
      attr(sheet, "r:id") || [...sheet.attributes].find((a) => a.localName === "id")?.value,
    );
    if (!path?.startsWith("xl/worksheets/")) continue;
    const rows = [];
    for (const row of all(xml(path), "row")) {
      if (/^(true|1)$/.test(attr(row, "hidden"))) continue;
      const cells = [];
      for (const cell of all(row, "c")) {
        const letters = attr(cell, "r")?.match(/^[A-Z]+/)?.[0];
        const index = letters
          ? [...letters].reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0) - 1
          : cells.length;
        const value = cellText(cell, strings, styles, epoch).trim();
        if (!value) continue;
        if (index >= 512) throw new RangeError();
        cells[index] = value;
      }
      if (cells.length) rows.push({ line: Number(attr(row, "r")) || rows.length + 1, cells });
    }
    if (rows.length >= 2) sheets.push({ name: attr(sheet, "name"), rows });
  }
  return sheets;
}
