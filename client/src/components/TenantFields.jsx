import { useEffect, useRef, useState } from 'react';
import FilePicker from './FilePicker.jsx';
import PdfUpload from './PdfUpload.jsx';
import { todayInBangladesh } from '../utils.js';

// files: new documents to save, { nid?, passport?, deed? } as data URLs
const EMPTY = { name: '', nid: '', passport: '', phone: '', family_members: '', company_name: '', company_type: '', onboarded_on: '', advance_rent: '' };
const MAX_FILE_BYTES = 15 * 1024 * 1024;

export const newTenant = () => ({ ...EMPTY, onboarded_on: todayInBangladesh(), files: {} });
/** The form values of a saved tenant */
export const tenantValues = (row) => ({ ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, row[k] ?? ''])), files: {} });

const KINDS = [
  ['nid', 'NID card'],
  ['passport', 'Passport'],
];

// Reads a photo or PDF of an NID card or passport: fills in the name and number, and keeps the picture to be
// saved with the tenant.
function DocumentUpload({ onRead }) {
  const [progress, setProgress] = useState(null); // 0-1 while reading
  const [message, setMessage] = useState(null); // { ok, text }
  const [image, setImage] = useState('');
  const [kind, setKind] = useState('');
  const [chosen, setChosen] = useState(''); // the name of the chosen file
  const run = useRef(0); // a newer file, or closing the form, makes an older result void

  useEffect(() => () => void run.current++, []);

  // The pictures to save, with this one in its place. One chosen earlier for the other kind stays.
  const filesWith = (newImage, newKind) => (files) => {
    const others = Object.fromEntries(Object.entries(files).filter(([, x]) => x !== image));
    return newImage && newKind ? { ...others, [newKind]: newImage } : others;
  };

  async function choose(e) {
    const input = e.target;
    const file = input.files[0];
    const id = ++run.current;
    const isCurrent = () => run.current === id;
    setMessage(null);
    setProgress(null);
    input.setCustomValidity('');
    setChosen(file?.name ?? '');
    if (!file) return;
    if (!/^(image\/|application\/pdf$)/.test(file.type) && !/\.pdf$/i.test(file.name)) {
      return setMessage({ text: 'Choose a photo (JPG, PNG or WebP) or a PDF.' });
    }
    if (file.size > MAX_FILE_BYTES) return setMessage({ text: 'This file is too large. Choose one under 15 MB.' });
    setProgress(0);
    input.setCustomValidity('Wait until the document has been read'); // saving now would leave it out
    try {
      const { readId } = await import('../idReader.js');
      const found = await readId(file, (p) => isCurrent() && setProgress(p));
      if (!isCurrent()) return;
      const { name, number } = found;
      onRead((t) => ({ ...(name && { name }), ...(number && { [found.kind]: number }), files: filesWith(found.image, found.kind)(t.files) }));
      setImage(found.image);
      setKind(found.kind);
      const what = found.kind === 'passport' ? 'passport' : 'NID';
      if (!found.kind) setMessage({ text: 'This could not be recognised as an NID card or a passport. Choose which one it is below and type the details yourself, or try a sharper, upright photo.' });
      else if (name && number) setMessage({ ok: true, text: `Name and ${what} number filled in. Check both against the document before saving.` });
      else if (number) setMessage({ text: `Only the ${what} number could be read. Check it, and type the name yourself.` });
      else if (name) setMessage({ text: `Only the name could be read. Check it, and type the ${what} number yourself.` });
      else setMessage({ text: 'The name and number could not be read. Try a sharp, upright photo, or type them yourself.' });
    } catch (err) {
      console.error(err);
      if (isCurrent()) setMessage({ text: 'This file could not be read. Try another photo or PDF, or type the details yourself.' });
    } finally {
      if (isCurrent()) {
        setProgress(null);
        input.setCustomValidity('');
      }
    }
  }

  function changeKind(value) {
    setKind(value);
    onRead((t) => ({ files: filesWith(image, value)(t.files) }));
  }

  return (
    <div className="id-upload">
      <FilePicker
        label="NID card or passport"
        types="Photo or PDF"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        chosen={chosen}
        state={progress !== null ? 'busy' : message ? (message.ok ? 'done' : 'error') : ''}
        progress={progress}
        onChange={choose}
      />
      <p className="hint small">Fills in the name and number. The picture is saved with the tenant.</p>
      <div role="status" className="small">
        {progress !== null && <>Reading the document… {progress > 0 && `${Math.round(progress * 100)}%`}</>}
        {message && <span className={message.ok ? 'form-success' : 'form-error'}>{message.text}</span>}
      </div>
      {image && progress === null && (
        <div className="id-picture">
          <img src={image} alt="The uploaded document" />
          <div role="radiogroup" aria-label="This document is">
            <span className="small">This document is</span>
            {KINDS.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="document-kind" required checked={kind === value} onChange={() => changeKind(value)} />
                {label}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const FILES = [...KINDS, ['deed', 'deed']];

/** Links to the documents saved with a tenant */
export function TenantFiles({ tenant }) {
  return FILES.filter(([kind]) => tenant[`${kind}_file`]).map(([kind, label]) => (
    <a key={kind} className="file-link small" href={`/api/tenants/${tenant.id}/files/${kind}`} target="_blank" rel="noreferrer" title={tenant[`${kind}_file`]}>
      View {label}
    </a>
  ));
}

/** shop: the property is a shop, so the company is asked for instead of the family.
 * saved: the tenant as stored, if there is one. onChange gets the values that changed,
 * or a function that makes them from the form as it is by then. */
export default function TenantFields({ value, shop, saved, onChange }) {
  const set = (k) => (e) => onChange({ [k]: e.target.value });

  const hasFile = saved && FILES.some(([kind]) => saved[`${kind}_file`]);

  return (
    <>
      <DocumentUpload onRead={onChange} />
      {hasFile && (
        <div className="saved-files small">
          Saved: <TenantFiles tenant={saved} />
        </div>
      )}
      <label>
        Tenant&apos;s name
        <input required maxLength="120" value={value.name} onChange={set('name')} />
      </label>
      <div className="row">
        <label>
          NID number
          <input
            required={!value.passport.trim()}
            inputMode="numeric"
            pattern="[ \-]*([0-9][ \-]*){10}|[ \-]*([0-9][ \-]*){13}|[ \-]*([0-9][ \-]*){17}"
            title="10, 13 or 17 digits"
            placeholder="10, 13 or 17 digits"
            value={value.nid}
            onChange={set('nid')}
          />
        </label>
        <label>
          Passport number
          <input
            required={!value.nid.trim()}
            autoCapitalize="characters"
            pattern="(?=.*[0-9])[ \-]*([A-Za-z0-9][ \-]*){6,15}"
            title="6 to 15 letters and digits"
            placeholder="e.g. A01234567"
            value={value.passport}
            onChange={set('passport')}
          />
        </label>
      </div>
      <p className="hint small">Fill in the NID number, the passport number, or both.</p>
      <label>
        Phone number
        <input required type="tel" maxLength="25" value={value.phone} onChange={set('phone')} />
      </label>
      <div className="row">
        <label>
          Onboarding day
          <input required type="date" value={value.onboarded_on} onChange={set('onboarded_on')} />
        </label>
        {!shop && (
          <label>
            <span>
              Family members <span className="hint">(optional)</span>
            </span>
            <input type="number" min="0" max="99" value={value.family_members} onChange={set('family_members')} />
          </label>
        )}
      </div>
      {shop && (
        <div className="row">
          <label>
            <span>
              Company name <span className="hint">(optional)</span>
            </span>
            <input maxLength="120" value={value.company_name} onChange={set('company_name')} />
          </label>
          <label>
            <span>
              Company type <span className="hint">(optional)</span>
            </span>
            <input maxLength="60" placeholder="e.g. Grocery, Pharmacy" value={value.company_type} onChange={set('company_type')} />
          </label>
        </div>
      )}
      <label>
        <span>
          Advance rent <span className="hint">(optional)</span>
        </span>
        <input type="number" min="0" step="0.01" value={value.advance_rent} onChange={set('advance_rent')} />
      </label>
      {!saved?.left_on && (
        <PdfUpload
          className="deed-upload"
          label="Rental agreement deed"
          noun="deed"
          hint="Saved as one PDF of at most 1 MB, and deleted when the tenant is archived."
          onChange={(deed) => onChange((t) => ({ files: { ...t.files, deed } }))}
        />
      )}
    </>
  );
}
