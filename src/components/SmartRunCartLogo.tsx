import React from 'react';

interface SmartRunCartLogoProps {
  className?: string;
}

/**
 * Crisp geometric SmartRun express cart mark in cool light grey (#E5E7EB)
 * and mid grey (#9CA3AF), designed for dark green (#0B3423) surfaces.
 */
export const SmartRunCartLogo: React.FC<SmartRunCartLogoProps> = ({
  className = 'w-9 h-9',
}) => {
  return (
    <svg
      viewBox="0 0 120 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Cool grey speed trails */}
      <rect x="6" y="34" width="24" height="6.5" rx="3.25" fill="#E5E7EB" />
      <rect x="14" y="46.5" width="44" height="6.5" rx="3.25" fill="#E5E7EB" />
      <rect x="10" y="59" width="22" height="6.5" rx="3.25" fill="#E5E7EB" />

      {/* Light grey express cart frame */}
      <path
        d="M22 18h11c2.8 0 5.2 1.8 6 4.4l10.8 36c.8 2.6 3.2 4.4 6 4.4h35.6c2.9 0 5.5-1.8 6.5-4.5l7.4-21.5c1.1-3.1-1.2-6.4-4.5-6.4H45"
        stroke="#E5E7EB"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Inner structural divider */}
      <line
        x1="78"
        y1="31"
        x2="72"
        y2="62.5"
        stroke="#E5E7EB"
        strokeWidth="7"
        strokeLinecap="round"
      />

      {/* Lower axle curve */}
      <path
        d="M52 62.8c-4.4 0-8 3.6-8 8s3.6 8 8 8h39"
        stroke="#E5E7EB"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Solid mid-grey wheels */}
      <circle cx="55.5" cy="86" r="7.2" fill="#9CA3AF" />
      <circle cx="84.5" cy="86" r="7.2" fill="#9CA3AF" />
    </svg>
  );
};
