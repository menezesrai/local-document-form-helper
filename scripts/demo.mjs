import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const files = new Map([
  ["/", ["text/html", readFileSync(new URL("../demo/index.html", import.meta.url))]],
  ["/styles.css", ["text/css", readFileSync(new URL("../demo/styles.css", import.meta.url))]],
]);

const server = createServer((req, res) => {
  const file = files.get(req.url);
  if (!file || req.method !== "GET") {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": file[0] + "; charset=utf-8" });
  res.end(file[1]);
});

server.listen(4177, "127.0.0.1", () => {
  console.log("Abra http://127.0.0.1:4177/ no Chrome. Ctrl+C encerra a demonstração.");
});
