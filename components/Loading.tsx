export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" data-testid="loading">
      {label}
    </p>
  );
}
