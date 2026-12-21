// Turns photos and PDF pages into canvases, for the document uploaders

export function canvasOf(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return Promise.resolve(draw(context, canvas)).then(() => canvas);
}

export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); // unlike createImageBitmap, this turns phone photos upright in every browser
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Returns a task: await task.promise for the PDF, and call task.destroy() at the end */
export async function openPdf(file) {
  const [pdfjs, { default: workerSrc }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  return pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
}

/** longSide: the size of the longer side of the canvas, in pixels */
export function drawPdfPage(page, longSide) {
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: longSide / Math.max(size.width, size.height) });
  return canvasOf(viewport.width, viewport.height, (canvasContext) => page.render({ canvasContext, viewport }).promise);
}
