import { useEffect, useRef, useState } from 'react';
import FilePicker from './FilePicker.jsx';

const MAX_INPUT_BYTES = 60 * 1024 * 1024;

/**
 * Takes a document, as a PDF or photos of its pages, and makes one small PDF of it. Always optional.
 * noun: what the messages call it; onChange gets the PDF as a data URL, or undefined while there is none
 */
export default function PdfUpload({ label, noun, hint, className = '', onChange }) {
  const [names, setNames] = useState(''); // of the chosen files
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }
  const run = useRef(0); // a newer file, or closing the form, makes an older result void

  useEffect(() => () => void run.current++, []);

  async function choose(e) {
    const input = e.target;
    const chosen = [...input.files];
    const id = ++run.current;
    const isCurrent = () => run.current === id;
    setMessage(null);
    setBusy(false);
    input.setCustomValidity('');
    onChange(undefined);
    setNames(chosen.length > 1 ? `${chosen.length} files` : (chosen[0]?.name ?? ''));
    if (!chosen.length) return;
    const pdfs = chosen.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)).length;
    if (pdfs + chosen.filter((f) => f.type.startsWith('image/')).length < chosen.length) return setMessage({ text: 'Choose a PDF, or photos (JPG, PNG or WebP).' });
    if (pdfs && chosen.length > 1) return setMessage({ text: 'Choose one PDF, or only photos.' });
    if (chosen.reduce((sum, f) => sum + f.size, 0) > MAX_INPUT_BYTES) return setMessage({ text: 'This is too large. Choose files under 60 MB in total.' });
    setBusy(true);
    input.setCustomValidity(`Wait until the ${noun} is ready`); // saving now would leave it out
    try {
      const { makeDeed } = await import('../deed.js');
      const pdf = await makeDeed(chosen, noun);
      if (!isCurrent()) return;
      onChange(pdf.url);
      setMessage({ ok: true, text: `Ready to save: ${pdf.pages} ${pdf.pages === 1 ? 'page' : 'pages'}, ${Math.ceil(pdf.bytes / 1024)} KB.` });
    } catch (err) {
      console.error(err);
      if (isCurrent()) setMessage({ text: err.forUser ? err.message : 'This file could not be read. Try another PDF or photo.' });
    } finally {
      if (isCurrent()) {
        setBusy(false);
        input.setCustomValidity('');
      }
    }
  }

  return (
    <div className={`id-upload ${className}`}>
      <FilePicker
        label={label}
        optional
        types="PDF, or photos of its pages"
        multiple
        accept="application/pdf,image/jpeg,image/png,image/webp"
        chosen={names}
        state={busy ? 'busy' : message ? (message.ok ? 'done' : 'error') : ''}
        onChange={choose}
      />
      <p className="hint small">{hint}</p>
      <div role="status" className="small">
        {busy && `Preparing the ${noun}…`}
        {message && <span className={message.ok ? 'form-success' : 'form-error'}>{message.text}</span>}
      </div>
    </div>
  );
}
