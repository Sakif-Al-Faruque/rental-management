import { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';

/**
 * A settings row whose button changes all data: it asks for the admin password, shows the work as a progress bar,
 * then says it is done. tone: 'danger' (red) or 'caution' (yellow). run(password) does the work.
 * The server does it in one step, so the bar moves on its own while waiting and fills up when it is done.
 */
export default function DangerAction({ tone, title, text, button, verb, run, doneTitle, doneText }) {
  const [step, setStep] = useState(null); // null | 'password' | 'working' | 'done'
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const timer = useRef(null);
  useEffect(() => () => clearInterval(timer.current), []);

  async function proceed(e) {
    e.preventDefault();
    setError('');
    setProgress(0);
    setStep('working');
    timer.current = setInterval(() => setProgress((p) => Math.min(90, p + Math.max(1, (90 - p) / 8))), 120);
    try {
      await run(password);
      clearInterval(timer.current);
      setProgress(100);
      setTimeout(() => setStep('done'), 500);
    } catch (err) {
      clearInterval(timer.current);
      setError(err.message);
      setStep('password');
    }
  }

  const close = () => {
    setStep(null);
    setPassword('');
    setError('');
  };

  return (
    <div className={`settings-row ${tone}`}>
      <div>
        <div className="strong">{title}</div>
        <p className="hint small">{text}</p>
      </div>
      <button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-caution'}`} onClick={() => setStep('password')}>
        {button}
      </button>

      {step === 'password' && (
        <Modal title={button} onClose={close}>
          <form className="form" onSubmit={proceed}>
            <p className={`${tone}-note small`}>{text}</p>
            <label>
              Your admin password
              <input type="password" autoComplete="current-password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="form-actions">
              <button type="button" className="btn" onClick={close}>
                Cancel
              </button>
              <button type="submit" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-caution'}`} disabled={!password}>
                Proceed
              </button>
            </div>
          </form>
        </Modal>
      )}
      {step === 'working' && (
        <Modal title={`${verb}…`} onClose={() => {}}>
          <div className="work-progress">
            <div className={`progress big ${tone}`} role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${progress}%` }} />
            </div>
            <p className="muted small">{Math.round(progress)}% · please keep this page open</p>
          </div>
        </Modal>
      )}
      {step === 'done' && (
        <Modal title={doneTitle} onClose={() => window.location.reload()}>
          <div className="form">
            <p className="done-mark">✓</p>
            <p>{doneText}</p>
            <div className="form-actions">
              <button type="button" className="btn btn-primary" autoFocus onClick={() => window.location.reload()}>
                OK
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
