import React from 'react';

/**
 * ArogyaDisha Official Emblem & Horizontal Brand Wordmark.
 * Automatically adapts wordmark contrast for light headers and dark footers.
 */
export default function ArogyaDishaWordmark({
  className = 'h-10 w-auto',
  primaryColor = '#0F172A',
  accentColor, // kept for backward compatibility with callers
  showSubtitle = true,
  ...props
}) {
  const isDarkSurface =
    typeof primaryColor === 'string' &&
    ['#fff', '#ffffff', 'white'].includes(primaryColor.trim().toLowerCase());

  const arogyaColor = isDarkSurface ? '#60A5FA' : '#0056B3';
  const dishaColor = isDarkSurface ? '#F87171' : '#BE0909';
  const subtitleColor = isDarkSurface ? '#34D399' : '#119428';

  return (
    <svg
      viewBox="0 0 286 56"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="ArogyaDisha — Digital Healthcare Platform for the Nation"
      data-accent={accentColor || undefined}
      {...props}
    >
      {/* Subtle light backing on dark surfaces so the official red/blue/green emblem stays vibrant */}
      {isDarkSurface && (
        <rect x="1" y="2" width="52" height="52" rx="13" fill="#FFFFFF" fillOpacity="0.96" />
      )}

      {/* Official ArogyaDisha Emblem Mark */}
      <image
        href="/arogyadisha-mark.png"
        x={isDarkSurface ? '5' : '1'}
        y={isDarkSurface ? '6' : '2'}
        width={isDarkSurface ? '44' : '52'}
        height={isDarkSurface ? '44' : '52'}
        preserveAspectRatio="xMidYMid meet"
      />

      {/* Brand Wordmark: ArogyaDisha */}
      <text
        x="62"
        y={showSubtitle ? '31' : '37'}
        fontFamily="Sora, Inter, system-ui, -apple-system, sans-serif"
        fontWeight="800"
        fontSize="26"
        letterSpacing="-0.03em"
      >
        <tspan fill={arogyaColor}>Arogya</tspan>
        <tspan fill={dishaColor}>Disha</tspan>
      </text>

      {/* Official Tagline */}
      {showSubtitle && (
        <text
          x="63"
          y="46.5"
          fill={subtitleColor}
          fontFamily="Inter, system-ui, -apple-system, sans-serif"
          fontWeight="700"
          fontSize="10.2"
          letterSpacing="0.01em"
        >
          Digital Healthcare Platform for the Nation
        </text>
      )}
    </svg>
  );
}
