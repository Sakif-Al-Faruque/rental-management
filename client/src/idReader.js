// Reads a photo or PDF of an NID card or passport: which of the two it is, the name and the number.
// The reading happens in the browser; no outside service sees the document.
// This module is large, so it is only loaded when a file is chosen.
import { createWorker, OEM, PSM } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import englishUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import { canvasOf, drawPdfPage, loadImage, openPdf } from './pages.js';
import { parseIdText } from './idText.js';

const LONG_SIDE = 2000; // pixels; small text is read badly below this, and larger is only slower

function drawScaled(source, x, y, width, height) {
  const scale = LONG_SIDE / Math.max(width, height);
  return canvasOf(width * scale, height * scale, (context, canvas) => {
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height);
  });
}

const brightness = (data, i) => 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];

// A card is often a small part of a scanned page: cut away the empty paper around it
function trimmed(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (brightness(data, (y * width + x) * 4) > 245) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right <= left || bottom <= top) return canvas; // an empty page
  return drawScaled(canvas, left, top, right - left + 1, bottom - top + 1);
}

// Different ways to prepare the picture. The text is dark on a pale, coloured pattern:
// cut makes everything lighter than that share of the average white, and colour "max" also makes coloured lines pale.
const TRIES = [
  { colour: 'grey', cut: 0.9, mode: PSM.SPARSE_TEXT },
  { colour: 'grey', cut: 0, mode: PSM.SPARSE_TEXT },
  { colour: 'max', cut: 0.9, mode: PSM.SPARSE_TEXT },
  { colour: 'grey', cut: 0.9, mode: PSM.AUTO },
  { colour: 'max', cut: 0, mode: PSM.SPARSE_TEXT },
  { colour: 'grey', cut: 0.75, mode: PSM.AUTO },
];

function prepared(canvas, { colour, cut }) {
  return canvasOf(canvas.width, canvas.height, (context) => {
    context.drawImage(canvas, 0, 0);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = image;
    const valueAt = colour === 'max' ? (i) => Math.max(data[i], data[i + 1], data[i + 2]) : (i) => brightness(data, i);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += valueAt(i);
    const white = cut ? (sum / (data.length / 4)) * cut : 255;
    for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = Math.min(255, (valueAt(i) / white) * 255);
    context.putImageData(image, 0, 0);
  });
}

// The picture that is stored: large enough to read, small enough to send
async function storedImage(canvas) {
  const scale = Math.min(1, 1600 / Math.max(canvas.width, canvas.height));
  const small = await canvasOf(canvas.width * scale, canvas.height * scale, (context, { width, height }) => {
    context.imageSmoothingQuality = 'high';
    context.drawImage(canvas, 0, 0, width, height);
  });
  return small.toDataURL('image/jpeg', 0.85);
}

async function photoPage(file) {
  const image = await loadImage(file);
  return drawScaled(image, 0, 0, image.naturalWidth, image.naturalHeight);
}

// The first two pages: front and back, or a cover letter and the card.
// text is what the page contains as real text; a scan has none, and is read from its picture.
async function* pdfPages(file) {
  const task = await openPdf(file);
  try {
    const pdf = await task.promise;
    for (let n = 1; n <= Math.min(2, pdf.numPages); n++) {
      const page = await pdf.getPage(n);
      yield {
        text: (await page.getTextContent()).items.map((item) => item.str + (item.hasEOL ? '\n' : '')).join(''),
        picture: async () => trimmed(await drawPdfPage(page, LONG_SIDE * 1.5)),
      };
    }
  } finally {
    await task.destroy();
  }
}

function startReader(onProgress) {
  return new Promise((resolve, reject) => {
    createWorker('eng', OEM.LSTM_ONLY, {
      workerPath,
      corePath,
      // The library adds "/eng.traineddata.gz" to this. After a # it is ignored, which leaves the real file address.
      langPath: `${englishUrl}#`,
      cacheMethod: 'none', // the browser's own cache is enough
      logger: (m) => m.status === 'recognizing text' && onProgress(m.progress),
      errorHandler: (err) => reject(new Error(String(err))), // without this, createWorker never ends when loading fails
    }).then(resolve, (err) => reject(new Error(String(err))));
  });
}

// One reading can contain a wrong letter, so a value is accepted when two readings agree
function createVotes() {
  const votes = new Map();
  return {
    add: (value, weight) => value && votes.set(value, (votes.get(value) ?? 0) + weight),
    best: () => [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
    certain: () => Math.max(0, ...votes.values()) >= 2,
  };
}

/**
 * Returns { kind: 'nid' | 'passport' | '', name, number, image }. What could not be read is ''.
 * image is the page with the document, as a JPEG data URL. onProgress gets 0 to 1 for each reading.
 */
export async function readId(file, onProgress) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const pages = isPdf ? pdfPages(file) : [{ text: '', picture: () => photoPage(file) }];
  const [names, numbers] = [createVotes(), createVotes()];
  let kind = '';
  let image = '';
  const add = (text, isRealText) => {
    const found = parseIdText(text, kind);
    kind = found.kind;
    names.add(found.name, isRealText ? 2 : found.unsure ? 0.5 : 1);
    numbers.add(found.number, isRealText || found.checked ? 2 : 1);
    return names.certain() && numbers.certain();
  };

  let reader;
  try {
    for await (const page of pages) {
      const knownBefore = kind;
      let done = add(page.text, true);
      const picture = await page.picture();
      image ||= await storedImage(picture);
      try {
        if (!done) reader ??= await startReader(onProgress);
        for (const way of TRIES) {
          if (done) break;
          await reader.setParameters({ tessedit_pageseg_mode: way.mode });
          done = add((await reader.recognize(await prepared(picture, way))).data.text);
        }
      } catch (err) {
        console.error(err); // the picture can still be stored, and the details typed
        done = true;
      }
      if (kind && !knownBefore) image = await storedImage(picture); // not the cover letter before it
      if (done) break;
    }
    return { kind, name: names.best(), number: numbers.best(), image };
  } finally {
    await reader?.terminate();
  }
}
