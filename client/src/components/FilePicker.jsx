import { useState } from 'react';

const ICONS = {
  upload: 'M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  done: 'm5 12.5 4.5 4.5L19 7.5',
  error: 'M12 7v6m0 4h.01',
};

/**
 * A file field drawn as a box to click or drop files on. The real input lies over the box, invisible, so the
 * keyboard, screen readers, dropping and the browser's own messages keep working.
 * state: '' | 'busy' | 'done' | 'error'; progress: 0-1 while busy, if known
 */
export default function FilePicker({ label, optional, types, chosen, state = '', progress, preview, inputRef, ...input }) {
  const [over, setOver] = useState(false);
  const leave = () => setOver(false);
  return (
    <div className={`file-picker ${state} ${over ? 'over' : ''}`}>
      <span className="file-picker-icon" aria-hidden="true">
        {state === 'busy' ? (
          <span className="spinner" />
        ) : (
          preview || (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={ICONS[state] ?? ICONS.upload} />
            </svg>
          )
        )}
      </span>
      <label className="file-picker-text">
        <span className="file-picker-label">
          {label} {optional && <span className="hint">(optional)</span>}
        </span>
        <span className={chosen ? 'file-picker-name' : 'file-picker-types'}>{chosen || types}</span>
        <input type="file" ref={inputRef} {...input} onDragEnter={() => setOver(true)} onDragLeave={leave} onDrop={leave} />
      </label>
      <span className="file-picker-button" aria-hidden="true">
        {chosen ? 'Change' : 'Choose file'}
      </span>
      {state === 'busy' && progress > 0 && <span className="file-picker-bar" style={{ width: `${Math.round(progress * 100)}%` }} />}
    </div>
  );
}
