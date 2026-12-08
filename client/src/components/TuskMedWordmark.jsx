import React from 'react';

/**
 * MediCore Solutions Clinical Emblem & Wordmark.
 */
export default function TuskMedWordmark({
  className = 'h-10 w-auto',
  primaryColor = '#0F172A',
  accentColor = '#059669',
  showSubtitle = true,
  ...props
}) {
  return (
    <svg
      viewBox="0 0 265 56"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="MediCore Solutions"
      {...props}
    >
      {/* Clinical Cross & Pulse Emblem */}
      <rect x="2" y="4" width="48" height="48" rx="14" fill={accentColor} />
      <rect
        x="6"
        y="8"
        width="40"
        height="40"
        rx="11"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <path
        d="M26 15v26M13 28h7.5l3-6 5 12 3-6H39"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Brand Name: MediCore */}
      <text
        x="62"
        y={showSubtitle ? '30' : '36'}
        fill={primaryColor}
        fontFamily="Sora, Inter, system-ui, -apple-system, sans-serif"
        fontWeight="800"
        fontSize="24"
        letterSpacing="-0.03em"
      >
        Medi
        <tspan fill={accentColor}>Core</tspan>
      </text>

      {/* Subtitle: SOLUTIONS */}
      {showSubtitle && (
        <text
          x="63"
          y="46"
          fill={accentColor}
          fontFamily="Inter, system-ui, -apple-system, sans-serif"
          fontWeight="700"
          fontSize="10.5"
          letterSpacing="0.22em"
        >
          SOLUTIONS
        </text>
      )}
    </svg>
  );
}
