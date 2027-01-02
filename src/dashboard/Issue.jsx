import { useEffect, useRef, useState } from "react";
import { MotionConfig } from "framer-motion";
import { Artwork, Movement, TrackRow } from "./parts";
import { Forecast, Suggestions, Vibe } from "./Ahead";
import Sidekick from "./Sidekick";
import WrappedSlides from "../WrappedSlides";
import { RANGES } from "../lib/spotify";
import { sampleColor, toInk } from "../lib/palette";
import { formatHour, formatLength, plural } from "../lib/format";
import "../Styles/Issue.css";

const CHART_PREVIEW = 10;

// ── Cover color ─────────────────────────────────────────────────────────────
// The issue is printed in a color from the cover star's photo.
function useCoverInk(image) {
  const [ink, setInk] = useState(null);
  useEffect(() => {
    let active = true;
    sampleColor(image).then((rgb) => {
      const color = rgb && toInk(rgb);
      if (active) setInk(color ? `rgb(${color.join(" ")})` : null);
    });
    return () => { active = false; };
  }, [image]);
  return ink ? { "--ink": ink } : undefined;
}

// ── Column chart ────────────────────────────────────────────────────────────
// The `peak` key filled in; `bars` is [{ key, value, tick, title }]
function Columns({ bars, peak, summary }) {
  const max = Math.max(...bars.map((b) => b.value));
  return (
    <div className="columns" role="img" aria-label={summary}>
      {bars.map((b) => (
        <div key={b.key} className="column" title={b.title}>
          <div className="column-space">
            <div className={b.key === peak ? "bar bar-peak" : "bar"} style={{ height: `${(b.value / max) * 100}%` }} />
          </div>
          <span>{b.tick}</span>
        </div>
      ))}
    </div>
  );
}

// ── Masthead ────────────────────────────────────────────────────────────────
function Masthead({ range, positions, onRangeChange, onPlay }) {
  return (
    <header className="masthead">
      <p className="wordmark">
        {positions && <a href="#sidekick" aria-label="Meet your sidekick"><Sidekick positions={positions} /></a>}
        Personify
      </p>
      <div className="ranges" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button key={r.id} aria-pressed={r.id === range.id} onClick={() => onRangeChange(r.id)}>{r.label}</button>
        ))}
      </div>
      <button className="play" onClick={onPlay}>Play as story</button>
    </header>
  );
}

// ── Cover ───────────────────────────────────────────────────────────────────
function Cover({ report, range, name }) {
  const [star] = report.artists;
  const { focus } = report;
  // Lets CSS size the name: the longest word must fit, and long names run to
  // about three lines instead of filling the page
  const longestWord = Math.max(...star.name.split(/\s+/).map((word) => word.length));
  const letters = Math.max(longestWord, star.name.length / 2.5, 4);
  return (
    <section className="cover">
      <div className="cover-text">
        <p className="cover-intro">{name ? `${name}'s` : "Your"} number one of {range.phrase}</p>
        <h1 style={{ "--letters": letters }}>{star.name}</h1>
        <p className="standfirst">
          {report.tracks[0] && `The song on top is “${report.tracks[0].name}”. `}
          {focus && `${plural(focus.artistCount, "artist")} share your top ${plural(focus.trackCount, "track")}`}
          {focus && (focus.leader.count > 1 ? `, and ${focus.leader.name} holds ${focus.leader.count} of them.` : ".")}
        </p>
        {star.url && <a href={star.url} target="_blank" rel="noreferrer">Open {star.name} in Spotify</a>}
      </div>
      <Artwork src={star.image} className="cover-photo" />
    </section>
  );
}

// ── Artists two to ten ──────────────────────────────────────────────────────
function Artists({ artists, movement }) {
  const runnersUp = artists.slice(1, CHART_PREVIEW);
  if (!runnersUp.length) return null;
  return (
    <section>
      <h2>Close behind</h2>
      <ol className="artists" start={2}>
        {runnersUp.map((a, i) => (
          <li key={a.id}>
            <a href={a.url} target="_blank" rel="noreferrer">
              <Artwork src={a.image} className="artist-photo" />
              <span className="rank">{i + 2}</span>
              <span className="artist-name">{a.name}</span>
              <Movement value={movement?.get(a.id)} />
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ── Track chart ─────────────────────────────────────────────────────────────
function Chart({ tracks, movement }) {
  const [open, setOpen] = useState(false);
  if (!tracks.length) return null;
  return (
    <section>
      <h2>The chart</h2>
      {movement && <p className="note">Arrows show places moved against your chart for the year.</p>}
      <ol className="chart">
        {(open ? tracks : tracks.slice(0, CHART_PREVIEW)).map((t, i) => (
          <TrackRow key={t.id} track={t} rank={i + 1}>
            <Movement value={movement?.get(t.id)} />
            <span className="length">{formatLength(t.durationMs)}</span>
          </TrackRow>
        ))}
      </ol>
      {tracks.length > CHART_PREVIEW && (
        <button className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? `Show the top ${CHART_PREVIEW}` : `Show all ${tracks.length}`}
        </button>
      )}
    </section>
  );
}

// ── Album feature ───────────────────────────────────────────────────────────
function Album({ album }) {
  return (
    <section className="album">
      <Artwork src={album.image} className="album-art" />
      <div>
        <h2>{album.name}</h2>
        <p className="prose">
          The album you lived in. {album.count} of your top tracks come from this one record by {album.artist}.
        </p>
        {album.url && <a href={album.url} target="_blank" rel="noreferrer">Open the album in Spotify</a>}
      </div>
    </section>
  );
}

// ── Eras ────────────────────────────────────────────────────────────────────
function Eras({ eras, averageMs, explicitPercent }) {
  return (
    <section>
      <h2>You live in the {eras.favourite}s</h2>
      <Columns
        peak={eras.favourite}
        summary={`Top tracks by decade: ${eras.decades.map((d) => `${d.decade}s, ${d.count}`).join("; ")}`}
        bars={eras.decades.map((d) => ({
          key: d.decade, value: d.count, tick: `${d.decade}s`, title: plural(d.count, "track"),
        }))}
      />
      <p className="prose">
        Your oldest favorite is “{eras.oldest.name}”, from {eras.oldest.album.year}. A typical pick
        runs {formatLength(averageMs)}, and {explicitPercent}% are explicit.
      </p>
    </section>
  );
}

// ── Listening hours ─────────────────────────────────────────────────────────
function Hours({ clock }) {
  return (
    <section>
      <h2>{formatHour(clock.peak)} is your hour</h2>
      <Columns
        peak={clock.peak}
        summary={`Plays by hour of day, peaking at ${formatHour(clock.peak)}`}
        bars={clock.hours.map((value, h) => ({
          key: h, value, tick: h % 6 === 0 ? formatHour(h) : "", title: `${formatHour(h)}: ${plural(value, "play")}`,
        }))}
      />
      <p className="prose">
        From your last {clock.playCount} plays, whichever range you pick above.
        {clock.onRepeat && ` “${clock.onRepeat.name}” came up ${clock.onRepeat.count} times.`}
      </p>
    </section>
  );
}

// ── Arrivals and constants ──────────────────────────────────────────────────
function Roster({ title, note, artists }) {
  return (
    <section>
      <h2>{title}</h2>
      <p className="prose">{note}</p>
      <ul className="roster">
        {artists.slice(0, 8).map((a) => (
          <li key={a.id}><a href={a.url} target="_blank" rel="noreferrer">{a.name}</a></li>
        ))}
      </ul>
    </section>
  );
}

// ── Story mode ──────────────────────────────────────────────────────────────
// A native modal dialog gives us Escape, focus trapping, and focus return.
function StoryDialog({ onClose, ...story }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
      dialog.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="story-dialog" aria-label="Your music story" onCancel={onClose}>
      <MotionConfig reducedMotion="user">
        <WrappedSlides {...story} onClose={onClose} />
      </MotionConfig>
    </dialog>
  );
}

// ── The issue ───────────────────────────────────────────────────────────────
export default function Issue({ report, profile, range, suggestions, onRangeChange, onRefresh, onLogout }) {
  const [playing, setPlaying] = useState(false);
  const ink = useCoverInk(report.artists[0]?.image);
  const name = profile.name?.split(" ")[0];
  const { album, eras, clock, shift, genres, vibe, forecast } = report;

  const positions = vibe && Object.fromEntries(vibe.traits.map((t) => [t.id, t.position]));

  return (
    <div className="issue" style={ink}>
      <Masthead positions={positions} range={range} onRangeChange={onRangeChange} onPlay={() => setPlaying(true)} />

      <main>
        {report.artists.length ? (
          <Cover report={report} range={range} name={name} />
        ) : (
          <section className="blank">
            <h1>Nothing to print yet</h1>
            <p className="prose">Spotify needs more listening from {range.phrase}. Try a longer range, or come back soon.</p>
          </section>
        )}

        {vibe && <Vibe key={`vibe-${range.id}`} vibe={vibe} report={report} />}

        {/* Remounting on range change closes the expanded chart */}
        <div className="spread spread-chart" key={range.id}>
          <Chart tracks={report.tracks} movement={report.movement.tracks} />
          <Artists artists={report.artists} movement={report.movement.artists} />
        </div>

        {album && <Album album={album} />}

        <div className="spread">
          {eras && <Eras eras={eras} averageMs={report.averageMs} explicitPercent={report.explicitPercent} />}
          {clock && <Hours clock={clock} />}
        </div>

        <div className="spread">
          {shift?.fresh.length > 0 && (
            <Roster
              title="Just arrived"
              note={`${shift.freshPercent}% of your artists from the last 4 weeks weren't in your charts before.`}
              artists={shift.fresh}
            />
          )}
          {shift?.constant.length > 0 && (
            <Roster
              title="Never left"
              note="In your top 50 this month, this half-year, and all year."
              artists={shift.constant}
            />
          )}
          {genres.length > 0 && (
            <section>
              <h2>Your sounds</h2>
              <ul className="roster">{genres.slice(0, 8).map((g) => <li key={g}>{g}</li>)}</ul>
            </section>
          )}
        </div>

        {forecast.artists && <Forecast artists={forecast.artists} tracks={forecast.tracks} positions={positions ?? undefined} />}
        <Suggestions ink={ink?.["--ink"]} suggestions={suggestions} positions={positions ?? undefined} />
      </main>

      <footer className="colophon">
        <p>Listening data from Spotify{profile.name ? `, for ${profile.name}` : ""}.</p>
        <button onClick={onRefresh}>Refresh data</button>
        <button onClick={onLogout}>Log out</button>
      </footer>

      {playing && <StoryDialog report={report} profile={profile} range={range} onClose={() => setPlaying(false)} />}
    </div>
  );
}
