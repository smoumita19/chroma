/** Three flat arcs forming a C: one shape, many colours. Same artwork as the toolbar icon. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
      <rect width="128" height="128" rx="30" fill="#1b1a22" />
      <g fill="none" strokeWidth="20">
        <path d="M90.9 37.1A38 38 0 0 0 45 31.1" stroke="#a88be8" />
        <path d="M45 31.1A38 38 0 0 0 45 96.9" stroke="#f0926a" />
        <path d="M45 96.9A38 38 0 0 0 90.9 90.9" stroke="#86b67b" />
      </g>
    </svg>
  );
}
