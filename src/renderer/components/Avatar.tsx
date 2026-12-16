import { useId } from 'react';

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface Props {
  state: AvatarState;
  size?: number;
}

// A small friendly robot face drawn fully in SVG. Motion is done with CSS
// transforms and opacity only, so it stays light on the CPU.
export default function Avatar({ state, size = 148 }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const shellId = 'av-shell-' + uid;
  const eyeId = 'av-eye-' + uid;
  const auraId = 'av-aura-' + uid;

  return (
    <div
      className={'avatar avatar-' + state}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 200 200" width={size} height={size}>
        <defs>
          <linearGradient id={shellId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1c5152" />
            <stop offset="55%" stopColor="#123840" />
            <stop offset="100%" stopColor="#0a2230" />
          </linearGradient>
          <radialGradient id={eyeId} cx="50%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#ccfbf1" />
            <stop offset="55%" stopColor="#5eead4" />
            <stop offset="100%" stopColor="#14b8a6" />
          </radialGradient>
          <radialGradient id={auraId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.5" />
            <stop offset="65%" stopColor="#14b8a6" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle className="av-aura" cx="100" cy="104" r="96" fill={'url(#' + auraId + ')'} />

        {/* Rings that pulse while listening */}
        <circle
          className="av-ring av-ring-1"
          cx="100"
          cy="104"
          r="66"
          fill="none"
          stroke="#2dd4bf"
          strokeWidth="2"
        />
        <circle
          className="av-ring av-ring-2"
          cx="100"
          cy="104"
          r="66"
          fill="none"
          stroke="#2dd4bf"
          strokeWidth="2"
        />

        {/* Antenna */}
        <g className="av-antenna">
          <line
            x1="100"
            y1="48"
            x2="100"
            y2="25"
            stroke="#2dd4bf"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle className="av-antenna-dot" cx="100" cy="21" r="8" fill="#5eead4" />
        </g>

        {/* Ear pods */}
        <rect className="av-ear av-ear-l" x="16" y="82" width="20" height="42" rx="10" />
        <rect className="av-ear av-ear-r" x="164" y="82" width="20" height="42" rx="10" />

        <g className="av-head">
          <rect
            x="34"
            y="44"
            width="132"
            height="118"
            rx="42"
            fill={'url(#' + shellId + ')'}
            stroke="#2dd4bf"
            strokeOpacity="0.55"
            strokeWidth="3"
          />
          <rect
            x="50"
            y="64"
            width="100"
            height="70"
            rx="30"
            fill="#041a1f"
            stroke="#14b8a6"
            strokeOpacity="0.35"
            strokeWidth="2"
          />

          <g className="av-eyes">
            <ellipse className="av-eye" cx="80" cy="97" rx="11" ry="15" fill={'url(#' + eyeId + ')'} />
            <ellipse className="av-eye" cx="120" cy="97" rx="11" ry="15" fill={'url(#' + eyeId + ')'} />
          </g>

          <g className="av-mouth">
            <rect className="av-bar" x="82" y="113" width="5" height="12" rx="2.5" />
            <rect className="av-bar" x="90" y="113" width="5" height="12" rx="2.5" />
            <rect className="av-bar" x="97.5" y="113" width="5" height="12" rx="2.5" />
            <rect className="av-bar" x="105" y="113" width="5" height="12" rx="2.5" />
            <rect className="av-bar" x="113" y="113" width="5" height="12" rx="2.5" />
          </g>

          <g className="av-think">
            <circle cx="84" cy="119" r="4.5" />
            <circle cx="100" cy="119" r="4.5" />
            <circle cx="116" cy="119" r="4.5" />
          </g>
        </g>
      </svg>
    </div>
  );
}
