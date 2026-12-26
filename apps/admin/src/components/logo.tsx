/** Cirqlu's ring mark and name, as in the app. */
export function Logo({ label = 'cirqlu' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-brand-600">
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="4" />
      </svg>
      <span className="text-lg font-bold tracking-tight text-zinc-900">{label}</span>
    </span>
  );
}
