export function Logo({
  className = "size-8",
  src,
  alt = "Anjar AI",
}: {
  className?: string;
  src?: string | null;
  alt?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        className={`${className} inline-flex shrink-0 rounded-md object-cover`}
      />
    );
  }
  return (
    <span
      className={`${className} inline-flex shrink-0 items-center justify-center logo-a3d text-foreground`}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-[85%]" fill="none" stroke="currentColor" strokeWidth="2.6">
        <path d="M4 20 L12 4 L20 20" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M8 15 H16" strokeLinecap="round" />
      </svg>
    </span>
  );
}