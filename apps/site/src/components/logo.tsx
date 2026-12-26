/**
 * Cirqlu's mark: the ring from the app's wordmark (the circle of verified classmates), with
 * a coral dot riding on it like the tail of the "q". The same shapes make the app icon.
 */
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <circle cx="32" cy="32" r="20" fill="none" stroke="var(--primary)" strokeWidth="9" />
      <circle cx="46.1" cy="46.1" r="8.5" fill="var(--bg)" />
      <circle cx="46.1" cy="46.1" r="6.5" fill="var(--accent)" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <span className="logo-word">cirqlu</span>
    </span>
  );
}
