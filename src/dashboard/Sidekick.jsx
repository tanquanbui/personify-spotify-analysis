// The sidekick: a creature drawn from the four vibe scales. Every feature is
// our own artwork; Spotify doesn't allow its images to be animated or altered.
import { useEffect, useId, useRef } from "react";

// ── Eyes that follow the pointer ────────────────────────────────────────────
function useWatchfulEyes(ref) {
  useEffect(() => {
    const look = (event) => {
      const svg = ref.current;
      if (!svg) return;
      const box = svg.getBoundingClientRect();
      const [dx, dy] = [event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2)];
      const distance = Math.hypot(dx, dy) || 1;
      const reach = Math.min(9, distance / 20);
      svg.style.setProperty("--look-x", `${(dx / distance) * reach}px`);
      svg.style.setProperty("--look-y", `${(dy / distance) * reach}px`);
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => window.removeEventListener("pointermove", look);
  }, [ref]);
}

// ── Drawing ─────────────────────────────────────────────────────────────────
const MOUTHS = {
  happy: "M102 163 Q120 180 138 163",
  think: "M112 168 Q120 162 128 168",
  shrug: "M106 168 H134",
  cheer: "M102 158 Q120 186 138 158 Z",
};

// `positions` are the vibe scales, 0–100; a missing one counts as the middle.
// Change `beat` to replay the movement for the current `mood`.
export default function Sidekick({ positions = {}, mood = "happy", beat = 0, className = "" }) {
  const ref = useRef(null);
  const clip = useId();
  useWatchfulEyes(ref);
  const { discovery = 50, era = 50, hours = 50, spread = 50 } = positions;

  const antenna = 50 - (8 + discovery * 0.36); // curious: taller antennae
  const lid = mood === "think" ? 44 : hours * 0.28; // after dark: heavier eyelids
  const legCount = 2 + Math.round(spread / 25); // wide-ranging: more legs
  const legs = Array.from({ length: legCount }, (_, i) => 72 + (96 / (legCount - 1)) * i);

  return (
    <svg ref={ref} className={`sidekick ${className}`} viewBox="0 0 240 260" aria-hidden="true">
      <g key={beat} className={beat ? `act-${mood}` : undefined}>
        {/* Legs */}
        {legs.map((x) => (
          <g key={x} className="sk-body">
            <rect x={x - 6} y="200" width="12" height="44" rx="6" />
            <ellipse cx={x + 3} cy="246" rx="12" ry="7" />
          </g>
        ))}
        {/* Antennae */}
        <g className="sk-trim">
          {[[98, 84], [142, 156]].map(([base, tip]) => (
            <g key={base}>
              <path d={`M${base} 62 Q${base} ${antenna + 10} ${tip} ${antenna}`} fill="none" stroke="currentColor" strokeWidth="5" />
              <circle cx={tip} cy={antenna} r="8" fill="currentColor" />
            </g>
          ))}
        </g>
        {/* Body */}
        <path className="sk-body" d="M40 140C40 80 75 55 120 55S200 80 200 140V172C200 205 175 216 120 216S40 205 40 172Z" />
        {/* Cap: of the moment */}
        {era < 35 && <path className="sk-detail" d="M70 84Q76 42 120 42T170 84L222 88Q224 97 214 97L72 94Z" />}
        {/* Headphones */}
        <g className="sk-trim">
          <path d="M38 135A82 82 0 0 1 202 135" fill="none" stroke="currentColor" strokeWidth="11" />
          <rect x="20" y="116" width="27" height="54" rx="12" fill="currentColor" />
          <rect x="193" y="116" width="27" height="54" rx="12" fill="currentColor" />
        </g>
        {/* Eyes */}
        {[92, 148].map((x, i) => (
          <g key={x}>
            <clipPath id={`${clip}${i}`}><circle cx={x} cy="126" r="22" /></clipPath>
            <circle cx={x} cy="126" r="22" fill="#fff" />
            <circle className="sk-pupil" cx={x} cy="126" r="10" />
            <rect className="sk-body sk-lid" x={x - 23} y="103" width="46" height={lid} clipPath={`url(#${clip}${i})`} />
          </g>
        ))}
        {/* Round glasses and a cassette: nostalgic */}
        {era > 65 && (
          <g className="sk-detail-line">
            <circle cx="92" cy="126" r="25" />
            <circle cx="148" cy="126" r="25" />
            <path d="M117 122Q120 118 123 122" />
          </g>
        )}
        {era > 65 && (
          <g>
            <rect className="sk-detail" x="96" y="188" width="48" height="24" rx="4" />
            <circle cx="109" cy="200" r="4.5" fill="#fff" />
            <circle cx="131" cy="200" r="4.5" fill="#fff" />
          </g>
        )}
        {/* Heart: loyal */}
        {discovery < 35 && (
          <path className="sk-heart" d="M172 198C158 188 160 176 167 176Q171 176 172 180Q173 176 177 176C184 176 186 188 172 198Z" />
        )}
        <path className={mood === "cheer" ? "sk-mouth sk-mouth-open" : "sk-mouth"} d={MOUTHS[mood]} />
      </g>
      {/* Sky: daylight or after dark */}
      {hours < 35 && <circle className="sk-sky" cx="214" cy="30" r="15" />}
      {hours > 65 && <path className="sk-sky" d="M220 12A20 20 0 1 0 234 42A17 17 0 0 1 220 12Z" />}
    </svg>
  );
}
