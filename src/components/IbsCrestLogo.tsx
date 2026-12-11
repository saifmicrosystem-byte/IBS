interface IbsCrestLogoProps {
  size?: 'sm' | 'lg';
}

export function IbsCrestLogo({ size = 'sm' }: IbsCrestLogoProps) {
  const isLg = size === 'lg';
  const uid = isLg ? 'lg' : 'sm';

  return (
    <svg
      viewBox="0 0 220 150"
      aria-label="IBS India's Best Scholarship Crest"
      className={
        isLg
          ? 'w-[175px] sm:w-[232px] h-auto drop-shadow-[0_0_24px_rgba(251,191,36,0.88)] filter'
          : 'w-[54px] sm:w-[62px] h-auto drop-shadow-[0_0_12px_rgba(251,191,36,0.72)] shrink-0'
      }
    >
      <defs>
        {/* Volumetric Golden Lighting Halo */}
        <radialGradient id={`ibs-aura-${uid}`} cx="50%" cy="54%" r="50%">
          <stop offset="0%" stopColor="#fef08a" stopOpacity={isLg ? '0.62' : '0.45'} />
          <stop offset="42%" stopColor="#f59e0b" stopOpacity={isLg ? '0.34' : '0.22'} />
          <stop offset="78%" stopColor="#d97706" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#d97706" stopOpacity="0" />
        </radialGradient>

        {/* Rich 3D Metallic Chrome-Gold Gradient */}
        <linearGradient id={`ibs-gold-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="18%" stopColor="#fef08a" />
          <stop offset="48%" stopColor="#facc15" />
          <stop offset="56%" stopColor="#d97706" />
          <stop offset="82%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#78350f" />
        </linearGradient>

        {/* Beveled Laurel Metallic Gold */}
        <linearGradient id={`ibs-laurel-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fffbeb" />
          <stop offset="35%" stopColor="#fde047" />
          <stop offset="75%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#78350f" />
        </linearGradient>

        {/* 3D Extruded Deep Bronze Side Face */}
        <linearGradient id={`ibs-extrude-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#78350f" />
          <stop offset="100%" stopColor="#2d1100" />
        </linearGradient>

        {/* 3D Cap Gradient */}
        <linearGradient id={`ibs-cap-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="45%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#172554" />
        </linearGradient>

        {/* Golden Bloom Glow Filter */}
        <filter id={`ibs-glow-${uid}`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation={isLg ? '3.5' : '1.8'} result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Behind-Crest Golden Volumetric Lighting Glow */}
      <ellipse cx="110" cy="82" rx="102" ry="64" fill={`url(#ibs-aura-${uid})`} />
      {isLg && (
        <g opacity="0.24" stroke="#fef08a" strokeLinecap="round">
          <line x1="110" y1="82" x2="26" y2="30" strokeWidth="3" />
          <line x1="110" y1="82" x2="194" y2="30" strokeWidth="3" />
          <line x1="110" y1="82" x2="14" y2="82" strokeWidth="2.5" />
          <line x1="110" y1="82" x2="206" y2="82" strokeWidth="2.5" />
          <line x1="110" y1="82" x2="36" y2="132" strokeWidth="2" />
          <line x1="110" y1="82" x2="184" y2="132" strokeWidth="2" />
        </g>
      )}

      {/* Left Laurel Branch with Subtle Dark Rim + Gold Face */}
      <g fill={`url(#ibs-laurel-${uid})`} stroke="#78350f" strokeWidth="0.8">
        <ellipse cx="44" cy="112" rx="11" ry="4.5" transform="rotate(28 44 112)" />
        <ellipse cx="32" cy="98" rx="11" ry="4.5" transform="rotate(14 32 98)" />
        <ellipse cx="26" cy="82" rx="11" ry="4.5" transform="rotate(-4 26 82)" />
        <ellipse cx="28" cy="65" rx="11" ry="4.5" transform="rotate(-22 28 65)" />
        <ellipse cx="36" cy="49" rx="10.5" ry="4.2" transform="rotate(-40 36 49)" />
        <ellipse cx="49" cy="36" rx="9.5" ry="4" transform="rotate(-55 49 36)" />
        <path d="M98,132 Q50,124 32,78" fill="none" stroke={`url(#ibs-laurel-${uid})`} strokeWidth="3.4" strokeLinecap="round" />
      </g>

      {/* Right Laurel Branch */}
      <g fill={`url(#ibs-laurel-${uid})`} stroke="#78350f" strokeWidth="0.8">
        <ellipse cx="176" cy="112" rx="11" ry="4.5" transform="rotate(-28 176 112)" />
        <ellipse cx="188" cy="98" rx="11" ry="4.5" transform="rotate(-14 188 98)" />
        <ellipse cx="194" cy="82" rx="11" ry="4.5" transform="rotate(4 194 82)" />
        <ellipse cx="192" cy="65" rx="11" ry="4.5" transform="rotate(22 192 65)" />
        <ellipse cx="184" cy="49" rx="10.5" ry="4.2" transform="rotate(40 184 49)" />
        <ellipse cx="171" cy="36" rx="9.5" ry="4" transform="rotate(55 171 36)" />
        <path d="M122,132 Q170,124 188,78" fill="none" stroke={`url(#ibs-laurel-${uid})`} strokeWidth="3.4" strokeLinecap="round" />
      </g>

      {/* 3D Beveled Graduation Cap Sitting Above IBS */}
      <g>
        {/* Cap Bottom Extrusion Depth */}
        <polygon
          points="110,13 156,30 110,47 64,30"
          fill="#0f172a"
          opacity="0.85"
        />
        <polygon
          points="110,9 156,26 110,43 64,26"
          fill={isLg ? `url(#ibs-cap-${uid})` : `url(#ibs-gold-${uid})`}
          stroke="#fef08a"
          strokeWidth="1.6"
        />
        {/* Specular Edge Highlight on Cap */}
        <line x1="67" y1="26" x2="110" y2="10" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1.2" />
        <path
          d="M84,34 L84,48 Q110,59 136,48 L136,34"
          fill={isLg ? '#1e3a8a' : '#92400e'}
          stroke="#fde047"
          strokeWidth="1.5"
        />
        <line x1="146" y1="30" x2="146" y2="52" stroke="#fde047" strokeWidth="2.3" />
        <circle cx="146" cy="54" r="3.4" fill="#fef08a" stroke="#b45309" strokeWidth="0.9" />
      </g>

      {/* Stacked 3D Extrusion Layers Behind "IBS" */}
      <g fontFamily="Plus Jakarta Sans, Georgia, serif" fontWeight="900" fontStyle="italic" fontSize="60" letterSpacing="2" textAnchor="middle">
        {/* Deepest 3D Shadow Layer */}
        <text x="112" y="114.5" fill="#1e0b00" opacity="0.95">
          IBS
        </text>
        {/* Middle Bronze 3D Extruded Wall */}
        <text
          x="111"
          y="112"
          fill={`url(#ibs-extrude-${uid})`}
          stroke="#451a03"
          strokeWidth="4.5"
          paintOrder="stroke"
        >
          IBS
        </text>
        <text
          x="110.5"
          y="110"
          fill="#92400e"
          stroke="#5c2803"
          strokeWidth="3.2"
          paintOrder="stroke"
        >
          IBS
        </text>

        {/* Front Lit 3D Metallic Gold Face */}
        <text
          x="110"
          y="107.5"
          fill={`url(#ibs-gold-${uid})`}
          stroke="#fffbeb"
          strokeOpacity="0.88"
          strokeWidth="1.4"
          paintOrder="stroke"
          filter={`url(#ibs-glow-${uid})`}
        >
          IBS
        </text>
      </g>

      {/* Crisp Golden Star Sparkles */}
      {isLg && (
        <g fill="#ffffff">
          <path d="M52,58 L54,63 L59,65 L54,67 L52,72 L50,67 L45,65 L50,63 Z" opacity="0.92" />
          <path d="M168,54 L170,58 L174,60 L170,62 L168,66 L166,62 L162,60 L166,58 Z" opacity="0.92" />
          <path d="M110,2 L111.5,5.5 L115,7 L111.5,8.5 L110,12 L108.5,8.5 L105,7 L108.5,5.5 Z" fill="#fef08a" />
          <path d="M148,108 L149.5,111.5 L153,113 L149.5,114.5 L148,118 L146.5,114.5 L143,113 L146.5,111.5 Z" fill="#fef08a" opacity="0.85" />
        </g>
      )}
    </svg>
  );
}
