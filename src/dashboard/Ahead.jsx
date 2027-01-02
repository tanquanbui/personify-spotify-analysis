// The sections that interpret and look ahead: vibe, forecast, suggestions.
import { Artwork, TrackRow } from "./parts";

// ── Vibe ────────────────────────────────────────────────────────────────────
export function Vibe({ vibe }) {
  return (
    <section className="vibe">
      <div>
        <h2>You’re {vibe.title}</h2>
        <p className="prose">We can tell because {vibe.evidence.join(", and ")}.</p>
      </div>
      <ul className="traits">
        {vibe.traits.map(({ id, ends, position }) => (
          <li key={id}>
            <span className={position < 50 ? "trait-on" : ""}>{ends[0]}</span>
            <span className={position > 50 ? "trait-on" : ""}>{ends[1]}</span>
            <div className="trait-line" role="img" aria-label={`${position} out of 100 from ${ends[0]} to ${ends[1]}`}>
              <div style={{ left: `${position}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Forecast ────────────────────────────────────────────────────────────────
function describeTrend({ trend, now, before }) {
  if (trend === "new") return `New this month, already at ${now}`;
  if (trend === "rising") return `Climbing, from ${before} to ${now}`;
  if (trend === "easing") return `Slipping, from ${before} to ${now}`;
  return `Holding steady at ${now}`;
}

export function Forecast({ artists, tracks }) {
  const [song] = tracks?.next ?? [];
  const fading = artists.fading.slice(0, 3).map((a) => a.name);
  return (
    <section className="forecast">
      <div>
        <h2>Next month looks like {artists.next[0].item.name}</h2>
        <p className="prose">
          Our guess at your next top five, from how your last 4 weeks compare with your last 6 months.
          {song && ` The song to beat is “${song.item.name}”.`}
          {fading.length > 0 && ` Fading out: ${fading.join(", ")}.`}
        </p>
      </div>
      <ol>
        {artists.next.slice(0, 5).map((entry, i) => (
          <li key={entry.item.id}>
            <a href={entry.item.url} target="_blank" rel="noreferrer">
              <span className="rank">{i + 1}</span>
              <span className="track">
                <strong>{entry.item.name}</strong>
                <span>{describeTrend(entry)}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ── Suggestions ─────────────────────────────────────────────────────────────
function SongList({ title, picks }) {
  if (!picks.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="chart">
        {picks.map(({ track, reason }) => <TrackRow key={track.id} track={track} reason={reason} />)}
      </ul>
    </section>
  );
}

const formatDate = (day) =>
  new Date(`${day}T00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" });

export function Suggestions({ suggestions }) {
  const { status, discover, deeper, releases } = suggestions;
  if (status === "none") return null;
  if (status !== "ready" || !(discover.length + deeper.length + releases.length)) {
    return (
      <section className="suggestions-note">
        <h2>Play these next</h2>
        <p className="prose" role="status">
          {status === "loading" && "Looking for music you haven't played…"}
          {status === "failed" && "Suggestions are temporarily unavailable. Please try again later."}
          {status === "ready" && "Nothing new turned up this time. Check back tomorrow."}
        </p>
      </section>
    );
  }
  return (
    <div className="spread suggestions">
      <SongList title="Meet someone new" picks={discover} />
      <SongList title="Go deeper" picks={deeper} />
      {releases.length > 0 && (
        <section>
          <h2>Fresh from your artists</h2>
          <ul className="chart">
            {releases.map((a) => (
              <li key={a.id}>
                <a href={a.url} target="_blank" rel="noreferrer">
                  <Artwork src={a.image} className="sleeve" />
                  <span className="track">
                    <strong>{a.name}</strong>
                    <span>{a.artists.map((artist) => artist.name).join(", ")}</span>
                    <span className="reason">Out since {formatDate(a.released)}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
