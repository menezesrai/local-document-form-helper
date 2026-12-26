import test from "node:test";
import assert from "node:assert/strict";
import { columns, pdfSheet } from "../src/source.js";
import { formatForSite } from "../src/format.js";

const line = (y, height, values, page = 1) => ({
  y, page, text: values.join(" "),
  items: values.map((text, i) => ({ text, height, width: 40, x: i * 100 })),
});
const read = (...rows) => columns(pdfSheet({ rows }), 0, 1);

test("valores de grade são associados à coluna acima", () => {
  const fields = read(line(80, 7, ["Município", "UF"]), line(60, 9, ["Santos", "SP"]));
  assert.deepEqual(fields.map(x => [x.key, x.value]), [["município", "Santos"], ["uf", "SP"]]);
});

test("grade incompleta ou em outra página não cria vínculo", () => {
  for (const row of [line(60, 9, ["SP"]), line(60, 9, ["Santos", "SP"], 2)])
    assert.ok(read(line(80, 7, ["Cidade", "UF"]), row).every(c => !c.key));
});

test("valores escritos sobre guias não viram regras por posição", () => {
  const fields = read(line(150, 10, ["Nome: ______ CPF: ______", "Ana", "000.000.000-00"]));
  assert.deepEqual(fields.map(c => [c.value, c.key]), [["Ana", null], ["000.000.000-00", null]]);
});

test("OCR com rótulo continua exigindo seleção manual", () => {
  const [item] = read({ ocr: true, page: 1, text: "Nome: Ana" });
  assert.equal(item.value, "Ana");
  assert.equal(item.key, null);
});

test("instrução de endereço separada do valor", () => {
  assert.equal(read(line(150, 10, ["Endereço: (Rua, n.º)", "Rua Dois, 1"]))[0].value, "Rua Dois, 1");
});

test("converte valores monetários sem arredondar e rejeita separadores malformados", () => {
  assert.equal(formatForSite("R$ 3.450,00", "decimal"), "3450.00");
  assert.equal(formatForSite("-1.234.567,89", "decimal"), "-1234567.89");
  assert.equal(formatForSite("0,01", "decimal"), "0.01");
  assert.equal(formatForSite("3450.00", "decimal"), "3450.00");
  for (const value of ["1.2.34,90", "3,450.00", "1e3", "1,2,3", ""]) {
    assert.equal(formatForSite(value, "decimal"), null);
  }
});

test("a troca de dia e mês é explícita e valida o calendário", () => {
  assert.equal(formatForSite("05/01/2026"), "05/01/2026");
  assert.equal(formatForSite("05/01/2026", "usDate"), "01/05/2026");
  assert.equal(formatForSite("29/02/2024", "usDate"), "02/29/2024");
  assert.equal(formatForSite("29/02/2025", "usDate"), null);
  assert.equal(formatForSite("31/04/2026", "usDate"), null);
});
