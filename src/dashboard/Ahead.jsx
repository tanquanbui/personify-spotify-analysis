// The playful sections: meet the sidekick, ask it about next month, and open
// boxes of suggestions. Spotify's policy bans games and quizzes,
// so nothing here keeps score or asks trivia.
import { useEffect, useRef, useState } from "react";
import MysteryBox from "./MysteryBox";
import Sidekick from "./Sidekick";
import { Artwork } from "./parts";
import { chatter } from "../lib/chatter";
import { plural } from "../lib/format";
import { nameVibe } from "../lib/taste";
import { buildDeck } from "../lib/suggest";
import { PILE_KEY, readCache, writeCache } from "../lib/session";

// A mood plus a counter that replays its movement each time
function useMood() {
  const [state, setState] = useState({ mood: "happy", beat: 0 });
  return [state, (mood) => setState(({ beat }) => ({ mood, beat: beat + 1 }))];
}

const positionsOf = (traits) => Object.fromEntries(traits.map((t) => [t.id, t.position]));

// ── Meet your sidekick ──────────────────────────────────────────────────────
export function Vibe({ vibe, report }) {
  const [traits, setTraits] = useState(vibe.traits);
  const [act, perform] = useMood();
  const [line, setLine] = useState(-1);
  const lines = chatter(report);
  const changed = traits.some((t, i) => t.position !== vibe.traits[i].position);

  const poke = () => {
    setLine((line + 1) % lines.length);
    perform("cheer");
  };
  const move = (id, position) => setTraits(traits.map((t) => (t.id === id ? { ...t, position } : t)));

  return (
    <section className="vibe" id="sidekick">
      <div className="vibe-stage">
        <p className="bubble" aria-live="polite">{line < 0 ? "Hi, I'm your taste with legs. Poke me." : lines[line]}</p>
        <button className="poke" onClick={poke} aria-label="Poke your sidekick">
          <Sidekick positions={positionsOf(traits)} {...act} />
        </button>
      </div>
      <div className="vibe-text">
        <h2>{changed ? "You’d be" : "You’re"} {nameVibe(traits)}</h2>
        <p className="prose">
          {changed
            ? "That's someone else's taste. Keep dragging to see who you could have been."
            : `We can tell because ${vibe.evidence.join(", and ")}. Drag a line to try on another personality.`}
        </p>
        <ul className="traits">
          {traits.map(({ id, ends, position }) => (
            <li key={id}>
              <span className={position < 50 ? "trait-on" : ""}>{ends[0]}</span>
              <span className={position > 50 ? "trait-on" : ""}>{ends[1]}</span>
              <input
                type="range" min="0" max="100" value={position}
                aria-label={`${ends[0]} to ${ends[1]}`}
                onChange={(e) => move(id, Number(e.target.value))}
              />
            </li>
          ))}
        </ul>
        <button className="chip" disabled={!changed} onClick={() => setTraits(vibe.traits)}>Back to the real me</button>
      </div>
    </section>
  );
}

// ── Ask about next month ────────────────────────────────────────────────────
const THINKING_MS = 1300;

function describeTrend({ trend, now, before }) {
  if (trend === "new") return `New this month, already at ${now}`;
  if (trend === "rising") return `Climbing, from ${before} to ${now}`;
  if (trend === "easing") return `Slipping, from ${before} to ${now}`;
  return `Holding steady at ${now}`;
}

export function Forecast({ artists, tracks, positions }) {
  const [stage, setStage] = useState("waiting"); // waiting → thinking → told
  const [act, perform] = useMood();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const ask = () => {
    if (stage !== "waiting") return;
    setStage("thinking");
    perform("think");
    timer.current = setTimeout(() => {
      setStage("told");
      perform("cheer");
    }, THINKING_MS);
  };

  const told = stage === "told";
  const [song] = tracks?.next ?? [];
  const fading = artists.fading.slice(0, 3).map((a) => a.name);
  return (
    <section className="forecast">
      <div className="forecast-ask">
        <Sidekick positions={positions} {...act} />
        <div aria-live="polite">
          <h2>{told ? `Next month looks like ${artists.next[0].item.name}` : "Who’s on top next month?"}</h2>
          <p className="prose">
            {told
              ? `${song ? `The song to beat is “${song.item.name}”. ` : ""}${fading.length ? `Fading out: ${fading.join(", ")}. ` : ""}It's a guess, from how your last 4 weeks compare with your last 6 months.`
              : "Your sidekick has been watching your charts move, and it has opinions."}
          </p>
        </div>
        {!told && (
          <button className="chip chip-pop" onClick={ask} aria-disabled={stage === "thinking"}>
            {stage === "thinking" ? "Hmm…" : "Ask your sidekick"}
          </button>
        )}
      </div>
      <ol key={stage === "told"} className={told ? "told" : ""}>
        {artists.next.slice(0, 5).map((entry, i) => (
          <li key={entry.item.id} style={{ "--turn": i }}>
            {told ? (
              <a href={entry.item.url} target="_blank" rel="noreferrer">
                <span className="rank">{i + 1}</span>
                <span className="track">
                  <strong>{entry.item.name}</strong>
                  <span>{describeTrend(entry)}</span>
                </span>
              </a>
            ) : (
              <span className="unknown"><span className="rank">{i + 1}</span><span className="sr-only">Not revealed yet</span></span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

// ── The mystery box: three suggestions at a time ────────────────────────────
// Every box is free and no song is "rarer" than another: a surprise, not a bet.
const PER_BOX = 3;
const EMPTY_PILE = { kept: [], skipped: [] };

function Find({ card, choice, onKeep, onSkip }) {
  return (
    <li className={`find ${choice ? `find-${choice}` : ""}`}>
      <a href={card.url} target="_blank" rel="noreferrer">
        <Artwork src={card.image} className="find-art" />
        <strong>{card.name}</strong>
        <span>{card.artists}</span>
      </a>
      <p>{card.reason}</p>
      {choice ? (
        <p className="find-choice">{choice === "kept" ? "Kept" : "Skipped"}</p>
      ) : (
        <div className="find-buttons">
          <button className="chip" onClick={onSkip} aria-label={`Skip ${card.name}`}>Skip</button>
          <button className="chip chip-ink" onClick={onKeep} aria-label={`Keep ${card.name}`}>Keep</button>
        </div>
      )}
    </li>
  );
}

function Crate({ deck, positions, ink }) {
  const [pile, setPile] = useState(() => readCache(Infinity, PILE_KEY) || EMPTY_PILE);
  const [stage, setStage] = useState("closed"); // closed → opening → open
  const [finds, setFinds] = useState([]);
  const [act, perform] = useMood();
  const box = useRef(null);
  const heading = useRef(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const choiceFor = (id) => {
    if (pile.kept.some((c) => c.id === id)) return "kept";
    return pile.skipped.includes(id) ? "skipped" : null;
  };
  const left = deck.filter((card) => !choiceFor(card.id));
  const boxes = Math.ceil(left.length / PER_BOX);
  const undecided = finds.some((card) => !choiceFor(card.id));
  const ready = stage === "closed" && boxes > 0;

  // ── Opening and closing ───────────────────────────────────────────────────
  const open = async () => {
    if (!ready) return;
    setStage("opening");
    perform("think");
    await box.current.open();
    if (!mounted.current) return;
    setFinds(left.slice(0, PER_BOX));
    setStage("open");
    perform("cheer");
  };
  const close = () => {
    box.current.close();
    setFinds([]);
    setStage("closed");
    heading.current.focus(); // the button that had focus is gone
  };

  // ── Keeping and skipping ──────────────────────────────────────────────────
  const save = (next) => {
    setPile(next);
    writeCache(next, PILE_KEY);
  };
  const keep = (card) => {
    save({ ...pile, kept: [card, ...pile.kept] });
    perform("cheer");
  };
  const skip = (card) => {
    save({ ...pile, skipped: [...pile.skipped, card.id] });
    perform("shrug");
  };

  return (
    <section className="crate">
      <MysteryBox ref={box} ink={ink} onTap={open} />

      <div className="crate-side" aria-live="polite">
        <h2 ref={heading} tabIndex={-1}>
          {stage === "open" ? "Look what fell out" : boxes > 0 ? "Crack one open" : "All boxed out"}
        </h2>
        {stage === "open" ? (
          <>
            <ul className="finds">
              {finds.map((card) => (
                <Find
                  key={card.id} card={card} choice={choiceFor(card.id)}
                  onKeep={() => keep(card)} onSkip={() => skip(card)}
                />
              ))}
            </ul>
            {!undecided && (
              <button className="chip chip-pop" onClick={close}>{boxes ? "Next box" : "Close the box"}</button>
            )}
          </>
        ) : boxes > 0 ? (
          <>
            <p className="prose">
              Three songs you haven&apos;t been playing, picked from your own listening. Squash the box, spin it
              around, then tap to open. {boxes === 1 ? "One box" : `${boxes} boxes`} left today.
            </p>
            <button className="chip chip-pop" onClick={open} aria-disabled={!ready}>
              {stage === "opening" ? "Here it comes…" : "Open the box"}
            </button>
          </>
        ) : (
          <>
            <p className="prose">Your sidekick packs more tomorrow.</p>
            {deck.some((c) => pile.skipped.includes(c.id)) && (
              <button className="chip" onClick={() => save({ ...pile, skipped: [] })}>Bring back the skipped ones</button>
            )}
          </>
        )}
      </div>

      <div className="crate-pile">
        <Sidekick positions={positions} {...act} />
        <div>
          <h3>{pile.kept.length ? `You kept ${plural(pile.kept.length, "record")}` : "Your keep pile"}</h3>
          {pile.kept.length ? (
            <ul>
              {pile.kept.map((c) => (
                <li key={c.id}>
                  <a href={c.url} target="_blank" rel="noreferrer"><strong>{c.name}</strong> {c.artists}</a>
                  <button
                    aria-label={`Put back ${c.name}`}
                    onClick={() => save({ ...pile, kept: pile.kept.filter((k) => k.id !== c.id) })}
                  >
                    Put back
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="prose">Keep something and it waits here, with a link to play it.</p>
          )}
        </div>
      </div>
    </section>
  );
}

export function Suggestions({ suggestions, positions, ink }) {
  const { status } = suggestions;
  if (status === "none") return null;
  const deck = status === "ready" ? buildDeck(suggestions) : [];
  if (deck.length) return <Crate deck={deck} positions={positions} ink={ink} />;
  return (
    <section className="crate-note">
      <h2>Packing your box</h2>
      <p className="prose" role="status">
        {status === "loading" && "Your sidekick is out looking for music you haven't played…"}
        {status === "failed" && "Suggestions are temporarily unavailable. Please try again later."}
        {status === "ready" && "Nothing new turned up this time. Check back tomorrow."}
      </p>
    </section>
  );
}
