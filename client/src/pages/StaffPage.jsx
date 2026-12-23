import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import UserFields, { EMPTY_USER } from '../components/UserFields.jsx';
import FilePicker from '../components/FilePicker.jsx';
import { LOCATION_LABEL, LOCATIONS } from '../utils.js';
import PasswordModal from '../components/PasswordModal.jsx';
import { Avatar } from '../components/UserMenu.jsx';

const MAX_PHOTO_BYTES = 10 * 1024; // the server checks this too
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const readPhoto = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the photo'));
    reader.readAsDataURL(file);
  });

// Admin only: App.jsx hides this page from staff, and the server refuses their requests
export default function StaffPage() {
  const [staff, setStaff] = useState(null);
  const [form, setForm] = useState(EMPTY_USER);
  const [photo, setPhoto] = useState('');
  const [location, setLocation] = useState(''); // where the staff member works
  const [photoName, setPhotoName] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [error, setError] = useState('');
  const [created, setCreated] = useState('');
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState('');
  const [resetting, setResetting] = useState(null);
  const [listNote, setListNote] = useState('');
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setStaff(await api.listStaff());
      setListError('');
    } catch (err) {
      setListError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function pickPhoto(e) {
    const file = e.target.files[0];
    setPhoto('');
    setPhotoName('');
    setPhotoError('');
    if (!file) return;
    try {
      if (!PHOTO_TYPES.includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
      if (file.size >= MAX_PHOTO_BYTES) {
        throw new Error(`This photo is ${(file.size / 1024).toFixed(1)} KB. It must be under 10 KB.`);
      }
      setPhoto(await readPhoto(file));
      setPhotoName(file.name);
    } catch (err) {
      setPhotoError(err.message);
      e.target.value = '';
    }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setCreated('');
    try {
      const user = await api.createStaff({ ...form, photo, location });
      setCreated(user.username);
      setForm(EMPTY_USER);
      setLocation('');
      setPhoto('');
      setPhotoName('');
      fileRef.current.value = '';
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(user) {
    if (!confirm(`Delete the account of ${user.username}? They will be logged out immediately. The records they added stay.`)) return;
    try {
      await api.deleteStaff(user.id);
      setCreated('');
      setListNote('');
      load();
    } catch (err) {
      setListError(err.message);
    }
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Staff</h1>
          <p className="muted">Create accounts for the people who help you. Only the admin can see this page.</p>
        </div>
      </header>

      <div className="staff-layout">
        <section className="panel staff-form">
          <h3>Create staff account</h3>
          <form className="form" onSubmit={submit}>
            <UserFields form={form} setForm={setForm} />
            <label>
              Location
              <select required value={location} onChange={(e) => setLocation(e.target.value)}>
                <option value="" disabled>
                  Select the location
                </option>
                {LOCATIONS.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <FilePicker
              label="Photo"
              types="JPG, PNG or WebP, under 10 KB"
              chosen={photoName}
              state={photoError ? 'error' : photo ? 'done' : ''}
              preview={photo && <img className="avatar" src={photo} alt="" />}
              inputRef={fileRef}
              required
              accept={PHOTO_TYPES.join(',')}
              onChange={pickPhoto}
            />
            {photoError && <p className="form-error" role="alert">{photoError}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            {created && <p className="form-success" role="status">Account created. {created} can now log in.</p>}
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Creating…' : 'Create staff'}
            </button>
          </form>
        </section>

        <section className="panel">
          <div className="panel-title">
            <h3>Staff accounts</h3>
            {staff && <span className="muted small">{staff.length} in total</span>}
          </div>
          {listError && <p className="form-error staff-error" role="alert">{listError}</p>}
          {listNote && <p className="form-success staff-error" role="status">{listNote}</p>}
          {!staff ? (
            !listError && <p className="empty">Loading…</p>
          ) : staff.length === 0 ? (
            <p className="empty">No staff yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table stack">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Phone</th>
                    <th>Location</th>
                    <th className="num">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staff.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="prop">
                          <Avatar user={u} />
                          <div>
                            <div className="strong">{u.username}</div>
                            <div className="muted small">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Phone">{u.phone}</td>
                      <td data-label="Location">{LOCATION_LABEL[u.location] ?? <span className="muted">—</span>}</td>
                      <td className="num actions">
                        <button className="link" onClick={() => setResetting(u)}>
                          New password
                        </button>
                        <button className="link danger" onClick={() => remove(u)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {resetting && (
        <PasswordModal
          user={resetting}
          onClose={() => setResetting(null)}
          onSaved={() => {
            setListNote(`${resetting.username} has a new password.`);
            setResetting(null);
          }}
        />
      )}
    </>
  );
}
