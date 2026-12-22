import { build } from "esbuild";
import { copyFile, mkdir, rm } from "node:fs/promises";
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

await Promise.all([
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
