import { useId } from 'react';

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-8 w-8 sm:h-9 sm:w-9' }: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradLight = `${uid}-gl`;
  const gradDark = `${uid}-gd`;
  const gridLight = `${uid}-grl`;
  const gridDark = `${uid}-grd`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 108 108"
      aria-hidden="true"
      className={`shrink-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-700/80 dark:bg-slate-900 ${className}`}
    >
      <defs>
        <linearGradient id={gradLight} x1="20%" y1="80%" x2="80%" y2="20%">
          <stop offset="0%" stopColor="#80d1ff" />
          <stop offset="100%" stopColor="#3fa3ff" />
        </linearGradient>
        <linearGradient id={gradDark} x1="20%" y1="80%" x2="80%" y2="20%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#60a5fa" />
        </linearGradient>
        <pattern
          id={gridLight}
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e2e8f0" strokeWidth="1.2" />
        </pattern>
        <pattern
          id={gridDark}
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#1e293b" strokeWidth="1.2" />
        </pattern>
      </defs>

      <rect width="108" height="108" fill={`url(#${gridLight})`} className="dark:hidden" />
      <rect width="108" height="108" fill={`url(#${gridDark})`} className="hidden dark:block" />

      <g
        transform="translate(54 54) scale(1.38) rotate(45) translate(-54 -54)"
        fill={`url(#${gradLight})`}
        className="dark:hidden"
      >
        <path d="M36 43.5H50.5V33.5H57.5V43.5H72V50.5H36Z" />
        <path d="M36 57.5H72V64.5H57.5V74.5H50.5V64.5H36Z" />
      </g>
      <g
        transform="translate(54 54) scale(1.38) rotate(45) translate(-54 -54)"
        fill={`url(#${gradDark})`}
        className="hidden dark:block"
      >
        <path d="M36 43.5H50.5V33.5H57.5V43.5H72V50.5H36Z" />
        <path d="M36 57.5H72V64.5H57.5V74.5H50.5V64.5H36Z" />
      </g>
    </svg>
  );
}
