import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { zipSync, strToU8 } from "fflate";
const dist = resolve("dist");
const host = createServer((req, res) => {
  res.setHeader("Content-Type", "text/html;charset=utf-8");
  res.end(
    req.url === "/demo"
      ? readFileSync("demo/index.html")
      : `<!doctype html><button type="button" id="new">Novo cadastro</button>
  <form hidden onsubmit="event.preventDefault(); this.dataset.sent='yes'">
  <label>Nome<input name="nome"></label><label>E-mail<input type="email" id="email"></label>
  <label>Data<input type="date" id="date"></label><label>UF<select id="uf"><option value=""></option><option value="SP">São Paulo</option></select></label>
  <label>Código<input id="cod"></label><label>Senha<input type="password" id="pass"></label>
  <button>Enviar</button></form>
  <script>document.querySelector('#new').onclick=()=>setTimeout(()=>document.querySelector('form').hidden=false,150)</script>`,
  );
});
await new Promise((done) => host.listen(0, "127.0.0.1", done));
const base = "http://127.0.0.1:" + host.address().port;
const context = await chromium.launchPersistentContext("", {
  ignoreDefaultArgs: ["--disable-extensions"],
  headless: true,
  channel: "chromium",
  args: ["--enable-unsafe-extension-debugging"],
});
const errors = [];
try {
  const page = context.pages()[0];
  const browser = await context.browser().newBrowserCDPSession();
  await browser.send("Extensions.loadUnpacked", { path: dist });
  context.setDefaultTimeout(7000);
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"));
  const id = new URL(worker.url()).host;
  const cdp = await context.newCDPSession(page);
  await page.goto(base);
  const { targetId } = (
    await browser.send("Target.getTargets", { filter: [{ type: "tab" }] })
  ).targetInfos.find((t) => t.url.startsWith(base));
  const trigger = () => browser.send("Extensions.triggerAction", { id, targetId });
  context.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 250));
  });
  await trigger();

  // O Chromium headless não expõe o painel lateral como Page. Carrega o mesmo HTML
  // numa aba de fundo e mantém o formulário ativo com a permissão do clique acima.
  const panel = await context.newPage();
  panel.on("pageerror", (err) => {
    errors.push(err.message);
    console.error(err.message);
  });
  await panel.setViewportSize({ width: 340, height: 800 });
  await panel.goto("chrome-extension://" + id + "/popup.html");
  await page.bringToFront();
  const click = (sel) => panel.locator(sel).click();
  const wait = async (text) => {
    try {
      await panel.locator("#status").filter({ hasText: text }).waitFor();
    } catch (e) {
      throw Error("Esperava " + text + " e apareceu " + (await panel.locator("#status").textContent()));
    }
  };
  const load = async (file, n = 0) => {
    await panel.locator("input[type=file]").nth(n).setInputFiles(file);
    await panel.locator(".source").nth(n).getByText("Trocar", { exact: true }).waitFor();
  };
  const map = async (name, dest) => {
    await click("#add");
    const row = panel.locator(".mapping").last();
    const select = row.locator("select");
    const option = select.locator("option").filter({ hasText: name }).first();
    await select.selectOption(await option.getAttribute("value"));
    await row.locator("button.secondary").click();
    await wait("Clique no campo");
    await page.locator(dest).click();
    await wait("Destino selecionado");
  };
  const file = (name, data) => ({
    name,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(data),
  });
  const reset = async () => {
    await page.evaluate(() => {
      const form = document.querySelector("form");
      form.reset();
      form.hidden = true;
    });
  };
  const fill = async () => {
    await click("#fill");
    await click("#accept");
    await wait("Campos preenchidos");
    assert.equal(await page.locator("form").getAttribute("data-sent"), null);
  };
  await click("#bind");
  await panel.locator("#site").filter({ hasText: base }).waitFor();
  await click("#pick-button");
  await wait("Clique no botão");
  await page.click("#new");
  await wait("Botão selecionado");
  await click("#open");
  await page.waitForSelector("form");
  await load("demo/sample-registration.pdf");
  await click("#add");
  await click(".mapping .secondary");
  await wait("Clique no campo");
  await page.click("#pass");
  await wait("campo editável");
  await click(".mapping .link");
  await map(/^Employee —/, "[name=nome]");
  await click("#another");
  await load(
    file(
      "contato.csv",
      "Relatório;;\nNome;E-mail;UF\nAna;ana@example.org;SP\nBeatriz;bia@example.org;SP" +
        "\nOutro;outro@example.org;SP".repeat(12),
    ),
    1,
  );
  await panel.getByLabel("Buscar registro").fill("beatriz");
  assert.equal(
    await panel.locator('.source select[aria-label="Registro"] option:not([hidden])').count(),
    1,
  );
  await panel.getByLabel("Registro", { exact: true }).selectOption("1");
  await map(/^E-mail —/, "#email");
  await map(/^UF —/, "#uf");
  await reset();
  await fill();
  assert.equal(await page.inputValue("#email"), "bia@example.org");
  assert.equal(await page.inputValue("#uf"), "SP");
  assert.ok(await page.inputValue("[name=nome]"));
  console.log("PDF + CSV, linha de títulos, registro, abertura e preenchimento OK");

  const pass = "perfil-de-teste-local";
  await click("#vault summary");
  await panel.fill("#pass", pass);
  await panel.fill("#confirm", pass);
  await click("#unlock");
  await wait("Cofre aberto");
  await click("#saving summary");
  await panel.fill("#name", "Cadastro local");
  await click("#save");
  await wait("Perfil salvo");
  const stored = await panel.evaluate(() => JSON.stringify(localStorage));
  assert.doesNotMatch(stored, /Cadastro local|bia@|Marina|contato.csv/);
  await click("#end");
  assert.equal(await panel.locator(".mapping").count(), 0);
  await click("#vault summary");
  await panel.fill("#pass", pass + "x");
  await click("#unlock");
  await wait("Senha incorreta");
  await panel.fill("#pass", pass);
  await click("#unlock");
  await wait("Cofre aberto");
  await panel.selectOption("#profile", "1");
  await reset();
  const pdf = await context.newPage();
  await pdf.setContent(
    "<style>p{margin:0 0 8px}</style><p>Order: 100</p><p>Employee:</p><p>Clara Santos</p>",
  );
  const bytes = await pdf.pdf();
  await pdf.close();
  await page.bringToFront();
  await load(file("outro.pdf", bytes));
  await load(file("dados.tsv", "UF\tE-mail\tNome\nSP\tclara@example.org\tClara Santos"), 1);
  await click("#fill");
  await click("#cancel");
  assert.equal(await page.inputValue("#email"), "");
  await fill();
  assert.equal(await page.inputValue("[name=nome]"), "Clara Santos");
  assert.equal(await page.inputValue("#email"), "clara@example.org");
  console.log("Perfil, senha incorreta, segundo PDF, TSV reordenado e cancelamento OK");
  await page.fill("#email", "outra@example.org");
  await page.fill("[name=nome]", "");
  await click("#fill");
  await click("#accept");
  await wait("está preenchido");
  assert.equal(await page.inputValue("[name=nome]"), "");
  const [chooser] = await Promise.all([
    panel.waitForEvent("filechooser"),
    panel.getByText("Trocar", { exact: true }).nth(1).click(),
  ]);
  await chooser.setFiles(file("faltou.csv", "Nome;UF\nClara;SP"));
  await panel.getByText("faltou.csv", { exact: true }).first().waitFor();
  await click("#fill");
  await wait("origem presente");
  await reset();
  await click("#end");
  await click("#bind");
  await page.click("#new");
  const zip = (entries) =>
    zipSync(
      Object.fromEntries(Object.entries(entries).map(([name, xml]) => ["xl/" + name, strToU8(xml)])),
    );
  const spreadsheet = zip({
    "workbook.xml":
      '<workbook xmlns:r="urn:r"><sheets><sheet name="Outros" r:id="r1"/><sheet name="Clientes" r:id="r2"/></sheets></workbook>',
    "_rels/workbook.xml.rels":
      '<Relationships><Relationship Id="r1" Target="worksheets/a.xml"/><Relationship Id="r2" Target="/xl/worksheets/b.xml"/></Relationships>',
    "sharedStrings.xml": "<sst><si><t>Data</t></si><si><t>Código</t></si></sst>",
    "styles.xml":
      '<styleSheet><numFmts><numFmt numFmtId="165" formatCode="00000"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="165"/></cellXfs></styleSheet>',
    "worksheets/a.xml":
      '<worksheet><row r="1"><c t="str"><v>Item</v></c></row><row r="2"><c><v>9</v></c></row></worksheet>',
    "worksheets/b.xml":
      '<worksheet><row r="1"><c t="str"><v>Relatório</v></c><c t="str"><v>Mensal</v></c></row><row r="4"><c r="A4" t="s"><v>0</v></c><c r="D4" t="s"><v>1</v></c></row><row r="5"><c r="A5" s="1"><v>45292</v></c><c r="D5" s="2"><v>37</v></c></row></worksheet>',
  });
  await load(file("clientes.xlsx", spreadsheet));
  await panel.getByRole("combobox", { name: "Aba", exact: true }).selectOption("1");
  await panel.getByLabel("Títulos das colunas").selectOption("1");
  await map(/^Código —/, "#cod");
  await map(/^Data —/, "#date");
  await fill();
  assert.equal(await page.inputValue("#cod"), "00037");
  assert.equal(await page.inputValue("#date"), "2024-01-01");
  await page.fill("#cod", "");
  await click("#fill");
  await panel.locator("#review").waitFor();
  await page.reload();
  await click("#accept");
  await panel.locator("#status.warning").waitFor();
  assert.equal(await page.inputValue("#cod"), "");
  console.log("XLSX com duas abas, títulos na linha 4, colunas espaçadas, data e zeros OK");
  await click("#end");
  await page.goto(base + "/demo");
  await click("#bind");
  await load("demo/sample-registration.pdf");
  await click("#another");
  await load("demo/sample-contact.txt", 1);
  await click("#demo");
  await fill();
  assert.match(await page.inputValue('[data-field="email"]'), /@example.com/);
  assert.ok(await page.inputValue('[data-field="city"]'));
  assert.equal(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log("Demonstração original PDF + TXT e largura do painel OK");
} finally {
  await context.close();
  host.close();
}
