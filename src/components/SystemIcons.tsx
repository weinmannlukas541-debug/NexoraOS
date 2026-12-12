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

export function ClockIcon({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <rect width="120" height="120" rx="28" fill="#18181b" />
      <circle cx="60" cy="60" r="42" fill="#fafafa" />
      <line x1="60" y1="60" x2="60" y2="33" stroke="#18181b" strokeWidth="5.5" strokeLinecap="round" />
      <line x1="60" y1="60" x2="80" y2="66" stroke="#18181b" strokeWidth="4.5" strokeLinecap="round" />
      <line x1="60" y1="66" x2="46" y2="82" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="60" cy="60" r="4" fill="#f97316" />
    </svg>
  );
}

export function CalendarIcon({
  dayNumber,
  weekdayShort,
  className = 'w-14 h-14',
}: {
  dayNumber?: number;
  weekdayShort?: string;
  className?: string;
}) {
  return (
    <div
      className={`${className} rounded-[22%] bg-white flex flex-col items-center justify-center overflow-hidden shadow-inner select-none`}
    >
      <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-rose-500 leading-none">
        {weekdayShort || 'TAG'}
      </span>
      <span className="text-2xl sm:text-3xl font-display font-bold text-slate-900 leading-tight font-mono-num">
        {dayNumber ?? 12}
      </span>
    </div>
  );
}

export function CalculatorIcon({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <rect width="120" height="120" rx="28" fill="#18181b" />
      <rect x="24" y="20" width="72" height="22" rx="6" fill="#27272a" />
      <circle cx="35" cy="58" r="8" fill="#52525b" />
      <circle cx="60" cy="58" r="8" fill="#52525b" />
      <circle cx="85" cy="58" r="8" fill="#f59e0b" />
      <circle cx="35" cy="80" r="8" fill="#52525b" />
      <circle cx="60" cy="80" r="8" fill="#52525b" />
      <circle cx="85" cy="80" r="8" fill="#f59e0b" />
      <rect x="27" y="94" width="41" height="12" rx="6" fill="#52525b" />
      <circle cx="85" cy="100" r="6" fill="#f59e0b" />
    </svg>
  );
}

export function NotesIcon({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <rect width="120" height="120" rx="28" fill="#ffffff" />
      <path d="M0 28C0 12.5 12.5 0 28 0H92C107.5 0 120 12.5 120 28V38H0V28Z" fill="#f59e0b" />
      <line x1="18" y1="58" x2="102" y2="58" stroke="#e4e4e7" strokeWidth="4" strokeLinecap="round" />
      <line x1="18" y1="76" x2="102" y2="76" stroke="#e4e4e7" strokeWidth="4" strokeLinecap="round" />
      <line x1="18" y1="94" x2="78" y2="94" stroke="#e4e4e7" strokeWidth="4" strokeLinecap="round" />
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
