// Reads text (nutrition labels, lab reports) and barcodes from photos in the
// browser, so the web app works with an iPhone camera too. Runs entirely in
// this page with Tesseract.js and ZXing: the photo never leaves the device.
// The libraries (about 12 MB) load only the first time a photo is read.
(() => {
  const base = (p) => new URL(p, document.baseURI).href;
  const loaded = {};
  const load = (src) =>
    (loaded[src] ??= new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = base(src);
      s.onload = ok;
      s.onerror = () => fail(new Error('Could not load ' + src));
      document.head.append(s);
    }));

  // Draws the photo upright (iPhone photos carry their rotation separately),
  // no larger than [max] pixels, optionally turned by [turn] degrees.
  async function canvasFor(bytes, max, turn = 0) {
    const bmp = await createImageBitmap(new Blob([bytes]), { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const side = turn % 180 !== 0;
    const c = document.createElement('canvas');
    c.width = side ? h : w;
    c.height = side ? w : h;
    const g = c.getContext('2d');
    g.translate(c.width / 2, c.height / 2);
    g.rotate((turn * Math.PI) / 180);
    g.drawImage(bmp, -w / 2, -h / 2, w, h);
    bmp.close();
    return c;
  }

  let worker;
  async function ocrWorker() {
    await load('foodscan/tesseract.min.js');
    worker ??= Tesseract.createWorker('eng', 1, {
      workerPath: base('foodscan/worker.min.js'),
      corePath: base('foodscan/core'),
      langPath: base('foodscan/lang'),
      workerBlobURL: false,
    });
    return worker;
  }

  // Resolves to the text read, one line per row. Tries sideways too when the
  // first reading is poor, for photos taken with the pack turned.
  window.vitalityOcr = async (bytes) => {
    const w = await ocrWorker();
    let best = null;
    for (const turn of [0, 90, 270]) {
      const c = await canvasFor(bytes, 2000, turn);
      const { data } = await w.recognize(c, { rotateAuto: true });
      if (!best || data.confidence > best.confidence) best = data;
      if (data.confidence >= 60) break;
    }
    return best ? best.text : '';
  };

  // Resolves to the first product barcode's digits, or null.
  window.vitalityBarcode = async (bytes) => {
    await load('foodscan/zxing_reader.js');
    ZXingWASM.prepareZXingModule({
      overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? base('foodscan/zxing_reader.wasm') : prefix + path) },
    });
    for (const turn of [0, 90]) {
      const c = await canvasFor(bytes, 1600, turn);
      const img = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      const found = await ZXingWASM.readBarcodes(img, {
        formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'],
        tryHarder: true,
        tryRotate: true,
        maxNumberOfSymbols: 1,
      });
      const hit = found.find((r) => r.isValid && /^\d{8,14}$/.test(r.text));
      if (hit) return hit.text;
    }
    return null;
  };
})();
