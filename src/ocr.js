// Classic worker. The engine and Portuguese data ship with the extension.
importScripts("tesseract-core-lstm.js");
self.onmessage = async ({ data: { width, height, pixels, extra } }) => {
  try {
    const core = await TesseractCore({ printErr: () => {} });
    const model = await fetch("por.traineddata");
    core.FS.writeFile("/por.traineddata", new Uint8Array(await model.arrayBuffer()));
    const api = new core.TessBaseAPI();
    if (api.Init("/", "por", 1)) throw new Error();
    api.SetPageSegMode(11);
    const ptr = core._malloc(pixels.length);
    const words = [];
    for (const layer of extra ? [pixels, extra] : [pixels]) {
      core.HEAPU8.set(layer, ptr);
      api.SetImage(ptr, width, height, 1, width);
      if (api.Recognize(null)) throw new Error();
      for (const line of api.GetTSVText(0).split("\n")) {
        const [level, , block, para, row, , x, y, w, h, , text] = line.split("\t");
        if (level !== "5" || !text?.trim()) continue;
        words.push({ line: (layer === extra ? "ink" : "") + [block, para, row].join("."), x: +x, y: +y, w: +w, h: +h, text });
      }
      api.Clear();
    }
    self.postMessage(words);
  } catch {
    self.postMessage(null);
  }
};
