import test from "node:test";
import assert from "node:assert/strict";
import { columns, pdfSheet, csvSheet, headerGuess, readSource } from "../src/source.js";
import { unlock } from "../src/vault.js";

const fields = (...lines) =>
  columns(pdfSheet({ rows: lines.map((text) => ({ page: 1, text })) }), 0, 1);

test("PDF com o valor na outra linha e acentos", () => {
  const data = fields("Nome:", "Conceição", "Cidade: São José", "Hora: 12:30");
  assert.deepEqual(
    data.map((c) => c.value),
    ["Conceição", "São José", "12:30"],
  );
});

test("dois campos na mesma linha e um campo editável do PDF", () => {
  const items = ["Nome:", "Lia", "UF:", "SP"].map((text, i) => ({ text, x: i * 100, width: 42 }));
  const sheet = pdfSheet({
    rows: [{ items, text: "Nome: Lia UF: SP", page: 1 }],
    formFields: [["Equipe", "Loja"]],
  });
  assert.deepEqual(
    columns(sheet, 0, 1).map((c) => c.value),
    ["Loja", "Lia", "SP"],
  );
});

test("texto solto e rótulo duplicado não viram regra salva", () => {
  assert.ok(fields("sem título", "Cidade: Rio", "CIDADE: Santos").every((c) => c.key === null));
});

test("um rótulo vazio não leva o texto da outra página", () => {
  const sheet = pdfSheet({
    rows: [
      { page: 1, text: "Contato:" },
      { page: 2, text: "Rodapé" },
    ],
  });
  assert.deepEqual(
    columns(sheet, 0, 1).map((c) => c.key),
    [null],
  );
});

test("PDF sem texto pede OCR", () => {
  assert.throws(() => pdfSheet({ rows: [] }), /OCR/);
});

test("CSV com título antes do cabeçalho, aspas, lacunas e zero à esquerda", () => {
  const sheet = csvSheet('\ufeffPessoas;;\nNome;Bairro;Código\n"Morais; Ana";;0007');
  assert.equal(headerGuess(sheet), 1);
  assert.deepEqual(
    columns(sheet, 1, 2).map((c) => c.value),
    ["Morais; Ana", "", "0007"],
  );
});

test("TSV com coluna sem título e duas com o mesmo nome", () => {
  const sheet = csvSheet("Id\t\tId\tSetor\n0\tB\t2\tTI", true);
  assert.deepEqual(
    columns(sheet, 0, 1).map((c) => c.key),
    [null, null, null, "setor"],
  );
});

test("aspas incompletas e arquivo acima do limite", async () => {
  assert.throws(() => csvSheet('A,B\n"abc,def'), /aspas/);
  await assert.rejects(readSource({ size: 15 * 1024 * 1024 + 1 }), /15 MB/);
});

test("duas gravações do perfil geram pacotes diferentes e abrem com a mesma senha", async () => {
  const password = "exemplo de teste";
  const profile = [{ origin: "https://example.org", maps: [{ key: "cidade" }] }];
  const vault = await unlock(password);
  const first = await vault.pack(profile),
    second = await vault.pack(profile);
  assert.notEqual(first, second);
  assert.ok(!first.includes("cidade"));
  assert.deepEqual((await unlock(password, first)).profiles, profile);
});
