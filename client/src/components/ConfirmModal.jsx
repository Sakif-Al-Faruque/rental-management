import { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';

/** A warning with a yes and a no. onYes does the work; if it fails, the reason is shown here. */
export default function ConfirmModal({ title, yes, no, onYes, onNo, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const noButton = useRef(null);

  // Start on "no", and go back to where the user was afterwards
  useEffect(() => {
    const opener = document.activeElement;
    noButton.current.focus();
    return () => opener?.focus?.();
  }, []);

  async function proceed() {
    setBusy(true);
    setError('');
    try {
      await onYes();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={() => !busy && onNo()}>
      <div className="confirm">
        {children}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button ref={noButton} type="button" className="btn" onClick={onNo} disabled={busy}>
            {no}
          </button>
          <button type="button" className="btn btn-danger" onClick={proceed} disabled={busy}>
            {busy ? 'Please wait…' : yes}
          </button>
        </div>
      </div>
    </Modal>
  );
}
