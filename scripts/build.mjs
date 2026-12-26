import { build } from "esbuild";
import { copyFile, mkdir, rm, readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, "src");
const output = resolve(root, "dist");

await mkdir(output, { recursive: true });
// A versão anterior gerava esse script separado.
await rm(resolve(output, "content.js"), { force: true });

await build({
  entryPoints: [resolve(source, "popup.js")],
  outfile: resolve(output, "popup.js"),
  bundle: true,
  format: "esm",
  target: "chrome120",
});

const core = resolve(root, "node_modules/tesseract.js-core");
const model = resolve(root, "node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz");
await Promise.all([
  copyFile(resolve(source, "ocr.js"), resolve(output, "ocr.js")),
  copyFile(resolve(core, "LICENSE"), resolve(output, "tesseract-LICENSE.txt")),
  ...["js", "wasm"].map((ext) => {
    const file = "tesseract-core-lstm." + ext;
    return copyFile(resolve(core, file), resolve(output, file));
  }),
  writeFile(resolve(output, "por.traineddata"), gunzipSync(await readFile(model))),
  copyFile(resolve(source, "panel.js"), resolve(output, "panel.js")),
  copyFile(resolve(source, "manifest.json"), resolve(output, "manifest.json")),
  copyFile(resolve(source, "popup.html"), resolve(output, "popup.html")),
  copyFile(resolve(source, "popup.css"), resolve(output, "popup.css")),
  copyFile(
    resolve(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"),
    resolve(output, "pdf.worker.min.mjs"),
  ),
]);

console.log(`Extension built in ${output}`);
