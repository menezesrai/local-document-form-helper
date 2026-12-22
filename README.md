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

Open the site over HTTPS and click the extension icon. If you usually have to click something like **New** before you can see the form, use **Selecionar botão de abertura** to pick that button first. Click **Abrir formulário** to open the form and start picking fields. Next time, if the form is closed, the extension will try to open it and wait for the fields to show up.

For spreadsheets, check the sheet, the header row and the record you want to use. You can move columns around. The extension looks them up by header, so if you rename `Email` to `Contact`, you'll have to pick that column again.

If you use the same form often, you can save the setup. Open **Perfis salvos**, create a password and use **Salvar configuração** to save the mapping. Next time, unlock your profiles, pick one and load the files. If you're combining files, double-check that each file is in the right slot and the records belong to the same person.

## A few limitations

- PDFs need a text layer. The extension reads fillable fields and looks for labels like `Name: Ana`. For plain text you can pick a line and trim it during review. Lines without labels and columns with duplicate headers only work for the current session.
- It also reads XLSX, CSV, TSV and TXT files. The limit is 15 MB per file. Excel formulas need a cached result in the workbook.
- I've tested standard text, date and number fields and simple dropdowns. Passwords, forms inside iframes and custom dropdown widgets aren't supported.
- The extension stops if a field already has a different value. It doesn't click Save or submit the form. The site can read the values as soon as they're filled in.

## What gets saved

Files are read locally. A saved profile contains the site, field names and mapping rules. It's encrypted and stored in your browser. The files and the values you fill in aren't saved in the profile. Keep personal information out of profile names and column headers. There's no password recovery.

**Encerrar** clears the panel and locks your profiles. This also happens after 10 minutes of inactivity. Anything already filled in stays on the site.

## Tests

Run `npm test` for the file readers and profiles. To try the full flow in Chromium, run `npx playwright-core install chromium` once, then `npm run test:browser`. The browser test uses a temporary profile and a local form.
