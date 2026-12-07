/**
 * The hub's mark: the CBS eye on the CBS News Boston blue, as on the station's
 * channel avatar. `full` adds the "MSJ Hub / CBS News Boston" lockup.
 */
export function LogoMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id="msj-badge" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f7bf5" />
          <stop offset="1" stopColor="#1546c4" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill="url(#msj-badge)" />
      <path d="M10 32c5.5-8.6 13.2-13 22-13s16.5 4.4 22 13c-5.5 8.6-13.2 13-22 13s-16.5-4.4-22-13z" fill="#fff" />
      <circle cx="32" cy="32" r="10.5" fill="#1a55d6" />
      <circle cx="32" cy="32" r="5" fill="#fff" />
    </svg>
  );
}

export function Logo({ project }: { project?: string | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LogoMark size={36} />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="font-display text-[1.375rem] font-bold tracking-tight uppercase">MSJ Hub</span>
        <span className="mt-1 text-[0.625rem] font-bold tracking-[0.14em] text-ink-2 uppercase">CBS News Boston</span>
        {project && <span className="mt-1.5 truncate text-xs font-medium text-ink-2 normal-case">{project}</span>}
      </span>
    </span>
  );
}
