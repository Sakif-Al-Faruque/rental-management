// The app's logo: a house with a coin, the same as the browser tab icon (public/favicon.svg)
export const APP_NAME = 'Rent Management';

export default function Logo({ size = 26 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4c6ef5" />
          <stop offset="1" stopColor="#3b5bdb" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#logo-g)" />
      <path d="M14 30 32 15l18 15" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 28v20a2 2 0 0 0 2 2h22a2 2 0 0 0 2-2V28" fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" />
      <circle cx="32" cy="38" r="7.5" fill="#ffd43b" />
      <path d="M29.5 34.5h3.6a2.4 2.4 0 0 1 0 4.8h-3.6m0-4.8v7.4" fill="none" stroke="#1c2333" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
