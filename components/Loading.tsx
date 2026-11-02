export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" data-testid="loading" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="h-4 w-32 animate-pulse rounded-full bg-surface-2" />
      <div aria-hidden className="h-9 w-48 animate-pulse rounded-xl bg-surface-2" />
      <div aria-hidden className="h-28 animate-pulse rounded-2xl bg-surface" />
      <div aria-hidden className="h-28 animate-pulse rounded-2xl bg-surface" />
    </div>
  );
}
