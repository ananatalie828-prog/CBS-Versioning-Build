/**
 * The hub's mark: the CBS eye in black, as in the WBZ News and CBS News Boston
 * logos. `Logo` adds the "MSJ Hub / CBS News Boston" lockup.
 */
export function LogoMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={`shrink-0 text-ink ${className}`}>
      <circle cx="32" cy="32" r="32" fill="currentColor" />
      <path d="M5.5 32C11.6 22.2 21 16.6 32 16.6S52.4 22.2 58.5 32C52.4 41.8 43 47.4 32 47.4S11.6 41.8 5.5 32z" fill="var(--bg)" />
      <circle cx="32" cy="32" r="13.5" fill="currentColor" />
    </svg>
  );
}

export function Logo({ project }: { project?: string | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LogoMark size={34} />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="font-display text-[1.375rem] font-bold tracking-tight">MSJ Hub</span>
        <span className="mt-1 text-[0.625rem] font-bold tracking-[0.12em] text-ink-2 uppercase">CBS News Boston</span>
        {project && <span className="mt-1.5 truncate text-xs font-medium text-ink-2">{project}</span>}
      </span>
    </span>
  );
}
