import React from 'react';

export function AppStoreIcon({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="nexoraAppStoreGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="28" fill="url(#nexoraAppStoreGrad)" />
      <path
        d="M60 27 L34 78 M60 27 L86 78 M28 69 L92 69"
        stroke="#ffffff"
        strokeWidth="9.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="34" cy="78" r="2" fill="#ffffff" />
      <circle cx="86" cy="78" r="2" fill="#ffffff" />
    </svg>
  );
}

export function MessagesIcon({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="nexoraMessagesGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4ade80" />
          <stop offset="100%" stopColor="#16a34a" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="28" fill="url(#nexoraMessagesGrad)" />
      <path
        d="M60 30C40.1 30 24 43.3 24 59.8C24 68.7 28.7 76.7 36.2 82.1L31.4 93.4C30.8 94.8 32.3 96.1 33.6 95.3L47.3 87.3C51.3 88.5 55.6 89.2 60 89.2C79.9 89.2 96 75.9 96 59.4C96 42.9 79.9 30 60 30Z"
        fill="#ffffff"
      />
    </svg>
  );
}

export function SettingsIcon({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="nexoraSettingsGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d4d4d8" />
          <stop offset="100%" stopColor="#71717a" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="28" fill="url(#nexoraSettingsGrad)" />
      <circle cx="60" cy="60" r="28" fill="#27272a" />
      <circle cx="60" cy="60" r="19" fill="none" stroke="#e4e4e7" strokeWidth="6" strokeDasharray="8 6" />
      <circle cx="60" cy="60" r="9" fill="#f4f4f5" />
    </svg>
  );
}

export function SafeAppIcon({
  src,
  name,
  className = 'w-14 h-14 rounded-[22%] object-cover',
}: {
  src: string;
  name: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center text-white font-display font-bold text-lg select-none`}
        aria-label={name}
      >
        {name.slice(0, 2).toUpperCase()}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
