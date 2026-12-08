// Sprinkle's mascot. With face={false} and animate-spin it doubles as a loading spinner.
export default function SprinkleIcon({ className, face = true }: { className?: string; face?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="#f5c078" />
      <circle cx="16" cy="15.5" r="12.5" fill="#fb7185" />
      <circle cx="16" cy="12" r="3.5" fill="#fff7ed" stroke="#f5c078" strokeWidth="1.5" />

      <g strokeWidth="1.8" strokeLinecap="round">
        <path d="M8 11l2-2" stroke="#fde047" />
        <path d="M22 8l2 2" stroke="#67e8f9" />
        <path d="M15 5.5h2.5" stroke="#ffffff" />
        <path d="M6.5 17l1 2" stroke="#a7f3d0" />
        <path d="M25.5 16.5l-1 2" stroke="#fde047" />
      </g>

      {face ? (
        <>
          <circle cx="11.5" cy="18" r="1.6" fill="#3f1d1d" />
          <circle cx="20.5" cy="18" r="1.6" fill="#3f1d1d" />
          <path d="M12.5 21.5q3.5 3.5 7 0" fill="none" stroke="#3f1d1d" strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : (
        <g strokeWidth="1.8" strokeLinecap="round">
          <path d="M11 22l2 1" stroke="#ffffff" />
          <path d="M20 23l2-1.5" stroke="#67e8f9" />
        </g>
      )}
    </svg>
  )
}
