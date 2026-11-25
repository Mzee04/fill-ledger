export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#0e7c6b" />
      <path d="M9 9h14M9 15h10M9 21h6" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="22.5" cy="21" r="3.2" fill="#9fe3d3" />
    </svg>
  );
}
