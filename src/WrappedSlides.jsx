import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RANGES } from "./lib/spotify";
import "./Styles/Wrapped.css";

// ── Static themes for non-content slides ────────────────────────────────────
const STATIC_THEMES = [
  { bg: "#0d0d0d", accent: "#1DB954", text: "#ffffff" },
  { bg: "#1a0a1e", accent: "#c084fc", text: "#ffffff" },
  { bg: "#0a1628", accent: "#60a5fa", text: "#ffffff" },
  { bg: "#1a0c06", accent: "#fb923c", text: "#ffffff" },
  { bg: "#0a1a0e", accent: "#34d399", text: "#ffffff" },
  { bg: "#1a0a0a", accent: "#f87171", text: "#ffffff" },
];

// ── Genre → color mapping ────────────────────────────────────────────────────
const GENRE_PALETTES = [
  { keywords: ["pop", "dance pop", "teen pop", "synth-pop"], bg: "#1a0520", accent: "#f472b6", text: "#ffffff" },
  { keywords: ["hip hop", "rap", "trap", "drill", "gangsta"], bg: "#1a1400", accent: "#facc15", text: "#ffffff" },
  { keywords: ["rock", "alternative", "indie rock", "grunge", "punk"], bg: "#1a0600", accent: "#f97316", text: "#ffffff" },
  { keywords: ["electronic", "edm", "house", "techno", "electro", "dance", "dubstep"], bg: "#000d1a", accent: "#22d3ee", text: "#ffffff" },
  { keywords: ["jazz", "blues", "soul", "gospel"], bg: "#050d1a", accent: "#818cf8", text: "#ffffff" },
  { keywords: ["r&b", "neo soul", "funk", "rhythm"], bg: "#1a0018", accent: "#a78bfa", text: "#ffffff" },
  { keywords: ["classical", "orchestra", "opera", "chamber"], bg: "#0d0a1a", accent: "#c4b5fd", text: "#ffffff" },
  { keywords: ["country", "folk", "americana", "bluegrass"], bg: "#1a0e00", accent: "#fbbf24", text: "#ffffff" },
  { keywords: ["metal", "heavy", "death", "black metal", "thrash"], bg: "#0d0000", accent: "#ef4444", text: "#ffffff" },
  { keywords: ["indie", "lo-fi", "shoegaze", "dream pop"], bg: "#001a18", accent: "#2dd4bf", text: "#ffffff" },
  { keywords: ["latin", "reggaeton", "salsa", "cumbia", "bossa"], bg: "#1a0800", accent: "#fb923c", text: "#ffffff" },
  { keywords: ["k-pop", "j-pop", "anime", "j-rock"], bg: "#10001a", accent: "#e879f9", text: "#ffffff" },
];

function themeForGenre(genreName) {
  if (!genreName) return STATIC_THEMES[0];
  const lower = genreName.toLowerCase();
  for (const p of GENRE_PALETTES) {
    if (p.keywords.some((k) => lower.includes(k))) return p;
  }
  // hash-based fallback
  let h = 0;
  for (let i = 0; i < lower.length; i++) h = (h * 31 + lower.charCodeAt(i)) >>> 0;
  return STATIC_THEMES[h % STATIC_THEMES.length];
}

// ── Extract dominant palette from an image via Canvas ───────────────────────
function useImagePalette(imgUrl, fallback) {
  const [palette, setPalette] = useState(fallback);

  useEffect(() => {
    if (!imgUrl) { setPalette(fallback); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let totalR = 0, totalG = 0, totalB = 0, totalW = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const brightness = (r + g + b) / 3;
          // skip near-black and near-white
          if (brightness < 25 || brightness > 230) continue;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const saturation = max === 0 ? 0 : (max - min) / max;
          // weight by saturation so muted greys don't dominate
          const w = saturation * saturation + 0.1;
          totalR += r * w; totalG += g * w; totalB += b * w; totalW += w;
        }
        if (totalW === 0) { setPalette(fallback); return; }

        const dr = totalR / totalW;
        const dg = totalG / totalW;
        const db = totalB / totalW;

        // dark background — very muted version
        const bg = `rgb(${Math.round(dr * 0.18)},${Math.round(dg * 0.18)},${Math.round(db * 0.18)})`;
        // vivid accent — boosted saturation
        const accentR = Math.min(255, Math.round(dr * 1.5));
        const accentG = Math.min(255, Math.round(dg * 1.5));
        const accentB = Math.min(255, Math.round(db * 1.5));
        const accent = `rgb(${accentR},${accentG},${accentB})`;
        // the background is always dark, so text is always white
        setPalette({ bg, accent, text: "#ffffff" });
      } catch {
        setPalette(fallback);
      }
    };
    img.onerror = () => setPalette(fallback);
    img.src = imgUrl;
  }, [imgUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  return palette;
}

// ── Animation definitions ────────────────────────────────────────────────────
function useCountUp(target, active, duration = 1400) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) { setValue(0); return; }
    setValue(0);
    let start = null;
    let raf;
    const step = (ts) => {
      if (!start) start = ts;
      const p = Math.min((ts - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(eased * target));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, active, duration]);
  return value;
}

const slideVariants = {
  enter: (dir) => ({ x: dir > 0 ? "100%" : "-100%", opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir) => ({ x: dir > 0 ? "-100%" : "100%", opacity: 0 }),
};

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.12, delayChildren: 0.05 } },
};

const fadeUp = {
  hidden: { y: 48, opacity: 0 },
  show: { y: 0, opacity: 1, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } },
};

// ── Shared slide pieces ──────────────────────────────────────────────────────

const ordinal = (n) => `${n}${["st", "nd", "rd"][n - 1] || "th"}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const formatHour = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
const formatLength = (ms) => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

// Stops a control's click from also turning the page
const stop = (e) => e.stopPropagation();

function SpotifyLink({ href }) {
  if (!href) return null;
  return (
    <motion.a className="ws-link" variants={fadeUp} href={href} target="_blank" rel="noreferrer" onClick={stop}>
      Open in Spotify
    </motion.a>
  );
}

// Glow background + centred, staggered text: the base of every non-photo slide
function TextSlide({ theme, label, children }) {
  return (
    <div className="ws-slide" style={{ background: theme.bg, color: theme.text }}>
      <div className="ws-glow" style={{ background: theme.accent }} />
      <motion.div className="ws-content ws-center" variants={stagger} initial="hidden" animate="show">
        <motion.p className="ws-label" variants={fadeUp} style={{ color: theme.accent }}>{label}</motion.p>
        {children}
      </motion.div>
    </div>
  );
}

// Full-bleed artwork with text at the bottom: artists, tracks, and albums
function PhotoSlide({ fallbackTheme, image, label, title, subtitle, detail, url }) {
  const theme = useImagePalette(image, fallbackTheme);
  return (
    <div className="ws-slide" style={{ background: theme.bg, color: theme.text }}>
      {image && (
        <motion.div
          className="ws-artist-bg"
          initial={{ scale: 1.12, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        >
          <img src={image} alt={title} />
          <div
            className="ws-artist-overlay"
            style={{ background: `linear-gradient(to top, ${theme.bg} 20%, transparent 80%)` }}
          />
        </motion.div>
      )}
      <motion.div className="ws-artist-content" variants={stagger} initial="hidden" animate="show">
        <motion.p className="ws-label" variants={fadeUp} style={{ color: theme.accent }}>{label}</motion.p>
        <motion.h2 className="ws-artist-name" variants={fadeUp}>{title}</motion.h2>
        {subtitle && (
          <motion.p className="ws-artist-genre" variants={fadeUp} style={{ color: theme.accent }}>{subtitle}</motion.p>
        )}
        {detail && <motion.p className="ws-track-album" variants={fadeUp} style={{ opacity: 0.6 }}>{detail}</motion.p>}
        <SpotifyLink href={url} />
      </motion.div>
    </div>
  );
}

// Small bar chart; `bars` is [{ key, value, tick }] and the peak is highlighted
function Bars({ bars, theme, summary }) {
  const max = Math.max(...bars.map((b) => b.value));
  return (
    <motion.div className="ws-bars" variants={fadeUp} role="img" aria-label={summary}>
      {bars.map((b) => (
        <div key={b.key} className="ws-bar-col">
          <div className="ws-bar-track">
            <motion.div
              className="ws-bar"
              style={{ background: theme.accent, opacity: b.value === max ? 1 : 0.4 }}
              initial={{ height: 0 }}
              animate={{ height: `${(b.value / max) * 100}%` }}
              transition={{ duration: 0.7, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          <span className="ws-bar-tick">{b.tick}</span>
        </div>
      ))}
    </motion.div>
  );
}

// ── Slides ───────────────────────────────────────────────────────────────────

function IntroSlide({ theme, profile, range, onRangeChange, onLogout }) {
  const name = profile.name?.split(" ")[0];
  return (
    <>
      <TextSlide theme={theme} label="Personify">
        {profile.image && (
          <motion.img
            src={profile.image}
            alt=""
            className="ws-avatar"
            variants={fadeUp}
            style={{ borderColor: theme.accent }}
          />
        )}
        <motion.h1 className="ws-headline" variants={fadeUp}>
          {name ? `${name}'s` : "Your"} Music Story
        </motion.h1>
        <motion.div className="ws-ranges" variants={fadeUp} role="group" aria-label="Time range" onClick={stop}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              className="ws-range"
              aria-pressed={r.id === range.id}
              onClick={() => onRangeChange(r.id)}
            >
              {r.label}
            </button>
          ))}
        </motion.div>
        <motion.p className="ws-body" variants={fadeUp} style={{ opacity: 0.65 }}>
          Pick a time range, then tap to continue.
        </motion.p>
      </TextSlide>
      <button className="ws-logout" onClick={(e) => { stop(e); onLogout(); }}>Log out</button>
    </>
  );
}

function ErasSlide({ theme, eras }) {
  return (
    <TextSlide theme={theme} label="Your era">
      <motion.h2 className="ws-title" variants={fadeUp}>The {eras.favourite}s</motion.h2>
      {eras.decades.length > 1 && (
        <Bars
          theme={theme}
          summary={`Top tracks by decade: ${eras.decades.map((d) => `${d.decade}s, ${d.count}`).join("; ")}`}
          bars={eras.decades.map((d) => ({
            key: d.decade, value: d.count, tick: `${String(d.decade).slice(2)}s`,
          }))}
        />
      )}
      <motion.p className="ws-body" variants={fadeUp} style={{ opacity: 0.65 }}>
        Your furthest trip back: {eras.oldest.name} ({eras.oldest.album.year}).
      </motion.p>
    </TextSlide>
  );
}

function FocusSlide({ theme, focus, averageMs, explicitPercent }) {
  const count = useCountUp(focus.artistCount, true);
  return (
    <TextSlide theme={theme} label="Your rotation">
      <motion.div className="ws-big-number" variants={fadeUp} style={{ color: theme.accent }}>{count}</motion.div>
      <motion.p className="ws-unit" variants={fadeUp}>
        {focus.artistCount === 1 ? "artist" : "artists"} in your top {plural(focus.trackCount, "track")}
      </motion.p>
      <motion.p className="ws-body" variants={fadeUp} style={{ opacity: 0.65, marginTop: "1.5rem" }}>
        {focus.leader.count > 1 && `${focus.leader.name} takes ${focus.leader.count} of those spots. `}
        Your average song runs {formatLength(averageMs)}, and {explicitPercent}% are explicit.
      </motion.p>
    </TextSlide>
  );
}

function ShiftSlide({ theme, shift }) {
  const count = useCountUp(shift.freshPercent, true);
  const names = shift.fresh.slice(0, 3).map((a) => a.name).join(", ");
  return (
    <TextSlide theme={theme} label="New in the last 4 weeks">
      <motion.div className="ws-big-number" variants={fadeUp} style={{ color: theme.accent }}>{count}%</motion.div>
      <motion.p className="ws-unit" variants={fadeUp}>of your recent artists are new</motion.p>
      <motion.p className="ws-body" variants={fadeUp} style={{ opacity: 0.65, marginTop: "1.5rem" }}>
        {names ? `Fresh arrivals: ${names}.` : "You know what you like, and you're sticking with it."}
      </motion.p>
    </TextSlide>
  );
}

function ConstantSlide({ theme, artists }) {
  return (
    <TextSlide theme={theme} label="Always there">
      {artists.slice(0, 4).map((a, i) => (
        <motion.p key={a.id} className={`ws-list-item ws-g${i + 2}`} variants={fadeUp}>{a.name}</motion.p>
      ))}
      <motion.p className="ws-body" variants={fadeUp} style={{ opacity: 0.65, marginTop: "1.5rem" }}>
        On repeat this month, this half-year, and all year.
      </motion.p>
    </TextSlide>
  );
}

function ClockSlide({ theme, clock }) {
  return (
    <TextSlide theme={theme} label={`Your last ${clock.playCount} plays`}>
      <motion.h2 className="ws-title" variants={fadeUp}>{formatHour(clock.peak)} is your hour</motion.h2>
      <Bars
        theme={theme}
        summary={`Plays by hour of day, peaking at ${formatHour(clock.peak)}`}
        bars={clock.hours.map((value, h) => ({ key: h, value, tick: h % 6 === 0 ? formatHour(h) : "" }))}
      />
      {clock.onRepeat && (
        <motion.p className="ws-body" variants={fadeUp} style={{ opacity: 0.65 }}>
          You played {clock.onRepeat.name} {clock.onRepeat.count} times.
        </motion.p>
      )}
    </TextSlide>
  );
}

function TopGenresSlide({ genres }) {
  const topGenre = genres[0];
  const theme = themeForGenre(topGenre);
  const sizes = ["ws-g1", "ws-g2", "ws-g3", "ws-g4", "ws-g5"];

  return (
    <div className="ws-slide" style={{ background: theme.bg, color: theme.text }}>
      <div className="ws-glow" style={{ background: theme.accent }} />
      <motion.div className="ws-content ws-genres-content" variants={stagger} initial="hidden" animate="show">
        <motion.p className="ws-label" variants={fadeUp} style={{ color: theme.accent }}>
          Your top sounds
        </motion.p>
        <div className="ws-genre-list">
          {genres.slice(0, 5).map((g, i) => {
            const gt = themeForGenre(g);
            return (
              <motion.p
                key={g}
                className={`ws-genre-item ${sizes[i]}`}
                variants={fadeUp}
                style={{ color: i === 0 ? gt.accent : theme.text, opacity: 1 - i * 0.14 }}
              >
                {g}
              </motion.p>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

function SummarySlide({ theme, report, range, onRefresh, onLogout }) {
  const columns = [["Artists", report.artists], ["Tracks", report.tracks]].filter(([, items]) => items.length);
  return (
    <TextSlide theme={theme} label={`That's a wrap on ${range.phrase}`}>
      {columns.length ? (
        <motion.div className="ws-summary" variants={fadeUp}>
          {columns.map(([heading, items]) => (
            <div key={heading}>
              <h3 style={{ color: theme.accent }}>{heading}</h3>
              <ol>{items.map((item) => <li key={item.id}>{item.name}</li>)}</ol>
            </div>
          ))}
        </motion.div>
      ) : (
        <motion.p className="ws-body" variants={fadeUp}>
          Spotify doesn&apos;t have enough listening history for this range yet.
        </motion.p>
      )}
      <motion.div className="ws-actions" variants={fadeUp} onClick={stop}>
        <button className="ws-range" onClick={onRefresh}>Refresh data</button>
        <button className="ws-range" onClick={onLogout}>Log out</button>
      </motion.div>
    </TextSlide>
  );
}

// ── Slide order ──────────────────────────────────────────────────────────────
// Each entry renders one slide; slides without enough data are left out.
function buildSlides({ report, profile, range, onRangeChange, onRefresh, onLogout }) {
  const { artists, tracks, genres, eras, album, focus, shift, clock } = report;
  const theme = (i) => STATIC_THEMES[i % STATIC_THEMES.length];

  return [
    <IntroSlide theme={theme(0)} profile={profile} range={range} onRangeChange={onRangeChange} onLogout={onLogout} />,
    ...artists.map((a, i) => (
      <PhotoSlide
        fallbackTheme={theme(i + 2)} image={a.image} url={a.url} title={a.name}
        label={`Your ${i ? `${ordinal(i + 1)} ` : ""}top artist of ${range.phrase}`}
        subtitle={a.genres.slice(0, 2).join(" · ")}
      />
    )),
    genres.length > 0 && <TopGenresSlide genres={genres} />,
    focus && (
      <FocusSlide theme={theme(1)} focus={focus} averageMs={report.averageMs} explicitPercent={report.explicitPercent} />
    ),
    ...tracks.map((t, i) => (
      <PhotoSlide
        fallbackTheme={theme(i + 2)} image={t.album.image} url={t.url} title={t.name}
        label={`Your ${i ? `${ordinal(i + 1)} ` : ""}top song of ${range.phrase}`}
        subtitle={t.artists.map((a) => a.name).join(", ")} detail={t.album.name}
      />
    )),
    album && (
      <PhotoSlide
        fallbackTheme={theme(3)} image={album.image} url={album.url} title={album.name}
        label="The album you lived in" subtitle={album.artist}
        detail={`${album.count} of your top tracks`}
      />
    ),
    eras && <ErasSlide theme={theme(3)} eras={eras} />,
    shift && <ShiftSlide theme={theme(4)} shift={shift} />,
    shift?.constant.length > 0 && <ConstantSlide theme={theme(2)} artists={shift.constant} />,
    clock && <ClockSlide theme={theme(5)} clock={clock} />,
    <SummarySlide theme={theme(0)} report={report} range={range} onRefresh={onRefresh} onLogout={onLogout} />,
  ].filter(Boolean);
}

// ── Main component ───────────────────────────────────────────────────────────

export default function WrappedSlides(props) {
  const slides = buildSlides(props);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  const go = useCallback(
    (dir) => {
      const next = index + dir;
      if (next < 0 || next >= slides.length) return;
      setDirection(dir);
      setIndex(next);
    },
    [index, slides.length]
  );

  useEffect(() => {
    const onKey = (e) => {
      // Space on a focused button or link belongs to that control
      if (e.key === "ArrowRight" || (e.key === " " && !e.target.closest?.("button, a"))) go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  // Touch swipe detection
  const touchStartX = useRef(null);
  const touchStartY = useRef(null);
  const didSwipe = useRef(false);

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    didSwipe.current = false;
  };

  const handleTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    // only count as swipe if horizontal movement dominates and exceeds threshold
    if (Math.abs(dx) > Math.abs(dy) * 1.3 && Math.abs(dx) > 48) {
      didSwipe.current = true;
      go(dx < 0 ? 1 : -1);
    }
    touchStartX.current = null;
  };

  const handleClick = (e) => {
    // ignore click that was the end of a swipe
    if (didSwipe.current) { didSwipe.current = false; return; }
    const x = e.clientX;
    const w = window.innerWidth;
    go(x > w / 2 ? 1 : -1);
  };

  return (
    <div
      className="ws-root"
      onClick={handleClick}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Progress segments */}
      <div className="ws-progress">
        {slides.map((_, i) => (
          <div key={i} className="ws-progress-seg">
            <motion.div
              className="ws-progress-fill"
              animate={{ scaleX: i <= index ? 1 : 0 }}
              transition={{ duration: 0.2 }}
            />
          </div>
        ))}
      </div>

      {/* Slides */}
      <AnimatePresence custom={direction} mode="wait">
        <motion.div
          key={index}
          custom={direction}
          variants={slideVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.38, ease: [0.32, 0.72, 0, 1] }}
          style={{ position: "absolute", inset: 0 }}
        >
          {slides[index]}
        </motion.div>
      </AnimatePresence>

      {/* Arrow hints */}
      <div className="ws-nav-hint">
        <span style={{ opacity: index > 0 ? 0.4 : 0 }}>◀</span>
        <span style={{ opacity: index < slides.length - 1 ? 0.4 : 0 }}>▶</span>
      </div>
    </div>
  );
}
