# Local Document Form Helper

I built this because I kept having to register the same person in a few different systems at work. I already had their details in a PDF, so most of the job was finding the right line and typing it all over again.

The first version only worked with that PDF and one particular form. Now you can pick which fields to use and where they go. You can even get someone's name from a PDF and their email from a spreadsheet for the same form.

## Try it out

I put a sample form and a couple of files in `demo`. I'm using Node 24 and npm.

```sh
npm ci
npm run build
npm run demo
```

1. Open `chrome://extensions`, turn on **Developer mode** and click **Load unpacked**.
2. Select the `dist` folder created by the build.
3. Open the [sample form](http://127.0.0.1:4177/) and click the extension icon in that tab.
4. The panel is in Portuguese. Click **Usar site atual** to select the site and choose `demo/sample-registration.pdf`.
5. Click **Usar outro arquivo junto** to add `demo/sample-contact.txt`.
6. Click **Usar campos do exemplo** to load the sample mapping. Click **Revisar preenchimento** to check the values, then **Preencher** to fill the form.

To set it up yourself, skip step 6. Click **Adicionar campo**, pick `Employee`, click **Selecionar campo no site** and then click **Full name** on the form. Do the same for `Email` from the TXT file. You can edit the values during review.

## Using it on another site

Open the site over HTTPS, click the extension icon and choose **Usar site atual**. If you can already see the form, you can start picking fields.

On some sites I have to click **New** and then **Fornecedor** just to get to the form. Here's how I set that up.

1. Click **Selecionar botão de abertura** and pick **New** on the site.
2. Click **Abrir formulário**. If that opens the form, you're done with this part.
3. If you get a menu instead, click **Selecionar segundo botão** and pick **Fornecedor**. Click **Abrir formulário** again to open the form.

For spreadsheets, check the sheet, the header row and the record you want to use. You can move columns around. The extension looks them up by header, so if you rename `Email` to `Contact`, you'll have to pick that column again.

### Dates and amounts

I ran into this when I tried filling in a hire date in Odoo. The PDF said `05/01/2026`. I meant January 5, but the form was in English and I got May 1.

If the site expects the month first, choose **Data dos EUA** under **Formato no site** for that field. You'll see `01/05/2026` when you review it.

For a text box that expects `3450.00` instead of `3.450,00`, pick **Número com ponto decimal**. The extension does this automatically for number inputs. If the site starts the field at zero, you can let the extension replace it just this once. It leaves other existing values alone.

## Files I've tried

- PDFs with fillable text fields, columns and labels like `Name: Ana`. You can also pick a whole line and edit it before filling the form.
- Scanned PDFs, up to three scanned pages per file. The extension runs [Tesseract](https://github.com/naptha/tesseract.js-core) locally with [Portuguese language data](https://github.com/naptha/tessdata). I'd double-check names, dates and amounts.
- XLSX, CSV, TSV and TXT files. Excel formulas need a cached result in the workbook.

The limit is 15 MB per file. OCR results, lines without labels and columns with duplicate headers have to be picked again when you change files.

I've tested standard text, date and number fields and simple dropdowns. Passwords, forms inside iframes and custom dropdowns aren't supported. The extension doesn't click Save or submit the form, but the site can read the values as soon as they're filled in.

## What gets saved

To reuse a setup, open **Perfis salvos**, create a password and go to **Salvar configuração**. Give the profile a name and click **Salvar perfil**. Next time, unlock your profiles, pick one and load the files. If you're combining files, check that each file is in the right slot and the records belong to the same person.

Files are read locally. A saved profile contains the site, field names and mapping rules. It's encrypted and stored in your browser. The files and the values you fill in aren't saved in the profile. Keep personal information out of profile names and column headers. There's no password recovery.

**Encerrar** clears the panel and locks your profiles. This also happens after 10 minutes of inactivity. Anything already filled in stays on the site.

## Tests

Run `npm test` for the file readers and profiles. To try the full flow in Chromium, run `npx playwright-core install chromium` once, then `npm run test:browser`. The browser test uses a temporary profile and a local form.
