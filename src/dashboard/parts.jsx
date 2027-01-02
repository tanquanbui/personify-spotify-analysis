// Small pieces shared by the dashboard sections.

// ── Artwork ─────────────────────────────────────────────────────────────────
export function Artwork({ src, className }) {
  return src
    ? <img className={className} src={src} alt="" loading="lazy" />
    : <span className={`${className} no-art`} aria-hidden="true" />;
}

export function Movement({ value }) {
  if (value === undefined) return null;
  if (value === "new") return <span className="move move-new">New</span>;
  if (value === 0) return <span className="move" aria-label="No change">–</span>;
  const up = value > 0;
  return (
    <span className={`move ${up ? "move-up" : ""}`}>
      <span aria-hidden="true">{up ? "▲" : "▼"} {Math.abs(value)}</span>
      <span className="sr-only">{up ? "up" : "down"} {Math.abs(value)}</span>
    </span>
  );
}

// ── Song row ────────────────────────────────────────────────────────────────
// `children` go at the end of the row; `reason` adds a line saying why it's here.
export function TrackRow({ track, rank, reason, children }) {
  return (
    <li>
      <a href={track.url} target="_blank" rel="noreferrer">
        {rank && <span className="rank">{rank}</span>}
        <Artwork src={track.album.image} className="sleeve" />
        <span className="track">
          <strong>{track.name}</strong>
          <span>{track.artists.map((a) => a.name).join(", ")}</span>
          {reason && <span className="reason">{reason}</span>}
        </span>
        {children}
      </a>
    </li>
  );
}
