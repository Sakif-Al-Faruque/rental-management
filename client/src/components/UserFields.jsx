import { useState } from 'react';

// Password box with a show/hide button, so typing mistakes are easy to spot
export function PasswordInput({ value, onChange, isNew = false, required = true, placeholder }) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-input">
      <input
        required={required}
        placeholder={placeholder}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        minLength={isNew ? 8 : undefined}
        maxLength={128}
        autoComplete={isNew ? 'new-password' : 'current-password'}
      />
      <button type="button" className="link" onClick={() => setVisible(!visible)}>
        {visible ? 'Hide' : 'Show'}
      </button>
    </span>
  );
}

export const EMPTY_USER = { username: '', email: '', phone: '', password: '' };

// The fields the admin and staff have in common
export default function UserFields({ form, setForm }) {
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <>
      <label>
        Username
        <input
          required
          value={form.username}
          onChange={set('username')}
          minLength={3}
          maxLength={30}
          pattern="[A-Za-z0-9._\-]+"
          title="Letters, numbers, dots, dashes or underscores"
          autoComplete="off"
          autoCapitalize="none"
        />
      </label>
      <label>
        Email
        <input required type="email" value={form.email} onChange={set('email')} maxLength={190} autoComplete="off" />
      </label>
      <label>
        Phone number
        <input required type="tel" value={form.phone} onChange={set('phone')} maxLength={25} autoComplete="off" />
      </label>
      <label>
        Password <span className="hint">(at least 8 characters)</span>
        <PasswordInput isNew value={form.password} onChange={set('password')} />
      </label>
    </>
  );
}
