// The invoices of a withdrawal and of a rent collection, as PDFs. It is drawn as a picture, so ৳ and notes in Bangla look right everywhere.
import { canvasOf } from './pages.js';
import { jpegOf, pdfOf } from './pdf.js';
import { money, monthLabel, PAYMENT_METHODS } from './utils.js';

const [WIDTH, HEIGHT, MARGIN] = [1654, 2339, 150]; // A4 at 200 dots per inch
const RIGHT = WIDTH - MARGIN;
const [INK, MUTED, LINE, BLUE] = ['#1c2333', '#6b7489', '#d5dbe6', '#3b5bdb'];

export const invoiceNumber = (w) => `WD-${w.spent_on.replaceAll('-', '')}-${w.id}`;
export const collectionNumber = (p) => `CL-${p.paid_on.replaceAll('-', '')}-${p.id}`;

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

function pen(context) {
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
  return { text, line };
}
const longDate = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

function draw(context, w, username) {
  const { text, line } = pen(context);
  const date = longDate(w.spent_on);

  text('Rent Management', MARGIN, 220, { size: 46, weight: 700 });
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

// The summary of one rent collection
function drawCollection(context, p, property, username) {
  const { text, line } = pen(context);
  const method = PAYMENT_METHODS.find(([value]) => value === p.method)?.[1] ?? p.method;
  const STATUS = { collected: 'Collected', pending: 'Sent, waiting to be received', received: 'Received' };

  text('Rent Management', MARGIN, 220, { size: 46, weight: 700 });
  text('Collection invoice', RIGHT, 220, { size: 46, weight: 700, color: BLUE, align: 'right' });
  line(270, BLUE, 5);

  const rows = [
    ['Invoice no.', collectionNumber(p)],
    ['Paid on', longDate(p.paid_on)],
    ['Property', [property.name, property.code].filter(Boolean).join(' · ')],
    ['Tenant', property.tenant_name || '—'],
    ['Method', method],
    ['Collected by', p.collected_by || username],
    ['Status', STATUS[p.status] ?? 'Collected'],
  ];
  rows.forEach(([label, value], i) => {
    text(label, MARGIN, 370 + i * 62, { color: MUTED });
    text(String(value).slice(0, 60), MARGIN + 300, 370 + i * 62, { weight: 600 });
  });

  const top = 370 + rows.length * 62 + 90;
  text('Description', MARGIN, top, { size: 28, weight: 600, color: MUTED });
  text('Amount', RIGHT, top, { size: 28, weight: 600, color: MUTED, align: 'right' });
  line(top + 25);
  text(money(p.amount), RIGHT, top + 90, { align: 'right' }); // also sets the font the lines are measured with
  const lines = linesOf(context, `Rent for ${monthLabel(p.period)}${p.note ? ` · ${p.note}` : ''}`, 920);
  lines.forEach((value, i) => text(value, MARGIN, top + 90 + i * 52));
  const end = top + 90 + (lines.length - 1) * 52 + 45;
  line(end);
  text('Total collected', MARGIN, end + 90, { size: 42, weight: 700 });
  text(money(p.amount), RIGHT, end + 90, { size: 42, weight: 700, align: 'right' });
  if (property.monthly_rent) text(`Monthly rent: ${money(property.monthly_rent)}`, MARGIN, end + 160, { size: 30, color: MUTED });

  line(HEIGHT - 210);
  text('A summary of one rent collection, made by Rent Management.', MARGIN, HEIGHT - 150, { size: 28, color: MUTED });
}

async function download(drawing, fileName) {
  const canvas = await canvasOf(WIDTH, HEIGHT, drawing);
  const pdf = pdfOf([{ jpeg: await jpegOf(canvas, 0.92), width: WIDTH, height: HEIGHT }]);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(pdf);
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // some phones start the download late
}

/** withdrawal: the saved expense. Makes its invoice and downloads it. */
export const downloadInvoice = (withdrawal, username) =>
  download((context) => draw(context, withdrawal, username), `withdrawal-invoice-${invoiceNumber(withdrawal)}.pdf`);

/** payment: a saved collection; property: its property. Makes the collection summary and downloads it. */
export const downloadCollectionInvoice = (payment, property, username) =>
  download((context) => drawCollection(context, payment, property, username), `collection-invoice-${collectionNumber(payment)}.pdf`);
