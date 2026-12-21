// The invoice of a withdrawal, as a PDF. It is drawn as a picture, so ৳ and notes in Bangla look right everywhere.
import { canvasOf } from './pages.js';
import { jpegOf, pdfOf } from './pdf.js';
import { money } from './utils.js';

const [WIDTH, HEIGHT, MARGIN] = [1654, 2339, 150]; // A4 at 200 dots per inch
const RIGHT = WIDTH - MARGIN;
const [INK, MUTED, LINE, BLUE] = ['#1c2333', '#6b7489', '#d5dbe6', '#3b5bdb'];

export const invoiceNumber = (w) => `WD-${w.spent_on.replaceAll('-', '')}-${w.id}`;

// Splits a text into lines that fit, also when a single word is too long
function linesOf(context, text, width) {
  const lines = [''];
  for (let word of text.split(/\s+/)) {
    const joined = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (context.measureText(joined).width <= width) {
      lines[lines.length - 1] = joined;
      continue;
    }
    if (lines.at(-1)) lines.push('');
    for (const char of word) {
      if (context.measureText(lines.at(-1) + char).width > width) lines.push('');
      lines[lines.length - 1] += char;
    }
  }
  return lines;
}

function draw(context, w, username) {
  const text = (value, x, y, { size = 34, weight = 400, color = INK, align = 'left' } = {}) => {
    context.font = `${weight} ${size}px system-ui, 'Segoe UI', 'Nirmala UI', sans-serif`;
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  };
  const line = (y, color = LINE, height = 2) => {
    context.fillStyle = color;
    context.fillRect(MARGIN, y, RIGHT - MARGIN, height);
  };
  const [y, m, d] = w.spent_on.split('-').map(Number);
  const date = new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  text('Rental Manager', MARGIN, 220, { size: 46, weight: 700 });
  text('Withdrawal invoice', RIGHT, 220, { size: 46, weight: 700, color: BLUE, align: 'right' });
  line(270, BLUE, 5);

  [
    ['Invoice no.', invoiceNumber(w)],
    ['Date', date],
    ['Withdrawn by', username],
  ].forEach(([label, value], i) => {
    text(label, MARGIN, 370 + i * 62, { color: MUTED });
    text(value, MARGIN + 300, 370 + i * 62, { weight: 600 });
  });

  text('Description', MARGIN, 660, { size: 28, weight: 600, color: MUTED });
  text('Amount', RIGHT, 660, { size: 28, weight: 600, color: MUTED, align: 'right' });
  line(685);
  text(money(w.amount), RIGHT, 750, { align: 'right' }); // also sets the font the lines are measured with
  const lines = linesOf(context, w.description, 920);
  lines.forEach((value, i) => text(value, MARGIN, 750 + i * 52));
  const end = 750 + (lines.length - 1) * 52 + 45;
  line(end);
  text('Total withdrawn', MARGIN, end + 90, { size: 42, weight: 700 });
  text(money(w.amount), RIGHT, end + 90, { size: 42, weight: 700, align: 'right' });

  line(HEIGHT - 210);
  text('Recorded as an expense in the category Withdrawal.', MARGIN, HEIGHT - 150, { size: 28, color: MUTED });
}

/** withdrawal: the saved expense. Makes its invoice and downloads it. */
export async function downloadInvoice(withdrawal, username) {
  const canvas = await canvasOf(WIDTH, HEIGHT, (context) => draw(context, withdrawal, username));
  const pdf = pdfOf([{ jpeg: await jpegOf(canvas, 0.92), width: WIDTH, height: HEIGHT }]);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(pdf);
  link.download = `withdrawal-invoice-${invoiceNumber(withdrawal)}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // some phones start the download late
}
