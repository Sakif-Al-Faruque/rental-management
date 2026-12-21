// Makes the PDF of a rental deed or cash memo that is stored: one file, small enough for the database.
// Only loaded when a file is chosen.
import { canvasOf, drawPdfPage, loadImage, openPdf } from './pages.js';
import { jpegOf, pdfOf } from './pdf.js';

const MAX_BYTES = 1024 * 1024; // the server has the same limit (server/src/validate.js)
const MAX_PAGES = 30; // with more, the pages would have to become too small to read
// Size of the longer side in pixels, and JPEG quality. The first that fits is used; the last is still readable.
const SIZES = [[2000, 0.75], [1800, 0.65], [1600, 0.55], [1400, 0.5], [1200, 0.45], [1100, 0.35], [1000, 0.3]];

/** An error whose message is meant for the user */
class DeedError extends Error {
  forUser = true;
}

async function fittingPage(canvas, maxBytes, noun) {
  const longSide = Math.max(canvas.width, canvas.height);
  for (const [size, quality] of SIZES) {
    const scale = Math.min(1, size / longSide);
    const small = await canvasOf(canvas.width * scale, canvas.height * scale, (context, { width, height }) => {
      context.imageSmoothingQuality = 'high';
      context.drawImage(canvas, 0, 0, width, height);
    });
    const jpeg = await jpegOf(small, quality);
    if (jpeg.length <= maxBytes) return { jpeg, width: small.width, height: small.height };
  }
  throw new DeedError(`This ${noun} is too long to fit in 1 MB and stay readable. Upload a file with fewer pages.`);
}

async function pagesOf(count, noun, draw) {
  if (count > MAX_PAGES) throw new DeedError(`This ${noun} has ${count} pages. The most that can be stored is ${MAX_PAGES}.`);
  const maxBytes = Math.floor((MAX_BYTES - 2000) / count) - 600; // leaves room for the PDF's own structure
  const pages = [];
  for (let i = 0; i < count; i++) pages.push(await fittingPage(await draw(i), maxBytes, noun)); // one at a time, to save memory
  return pages;
}

const dataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.replace(/^data:[^;]*/, 'data:application/pdf'));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/**
 * noun: what messages call the document. files: one PDF, or one or more photos, which become the pages in this order.
 * Returns { url, bytes, pages }; url is the PDF as a data URL. A PDF that already fits is kept as it is.
 */
export async function makeDeed(files, noun = 'deed') {
  if (!isPdf(files[0])) {
    const pages = await pagesOf(files.length, noun, async (i) => {
      const image = await loadImage(files[i]);
      const scale = Math.min(1, SIZES[0][0] / Math.max(image.naturalWidth, image.naturalHeight));
      return canvasOf(image.naturalWidth * scale, image.naturalHeight * scale, (context, { width, height }) => {
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, width, height);
      });
    });
    const blob = pdfOf(pages);
    return { url: await dataUrl(blob), bytes: blob.size, pages: pages.length };
  }
  const task = await openPdf(files[0]);
  try {
    const pdf = await task.promise.catch((err) => {
      if (err.name === 'PasswordException') throw new DeedError('This PDF is protected with a password. Remove the password first.');
      throw err;
    });
    const count = pdf.numPages;
    const blob =
      files[0].size <= MAX_BYTES
        ? files[0]
        : pdfOf(await pagesOf(count, noun, async (i) => drawPdfPage(await pdf.getPage(i + 1), SIZES[0][0])));
    return { url: await dataUrl(blob), bytes: blob.size, pages: count };
  } finally {
    await task.destroy();
  }
}
