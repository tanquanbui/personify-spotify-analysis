import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Issue from "./dashboard/Issue";
import { buildReport } from "./lib/analysis";
import { loadCandidates, pickSuggestions } from "./lib/suggest";
import { loadListeningData, RANGES } from "./lib/spotify";
import { logout, onLogoutElsewhere, startLogin } from "./lib/session";
import "./Styles/Login.css";

// ── Error wording ───────────────────────────────────────────────────────────
function describeError(error) {
  if (error.code === "session_revoked") {
    return { text: "Spotify ended this connection. Please connect again.", reconnect: true };
  }
  if (error.code === "misconfigured") {
    return { text: "This site's Spotify settings are wrong. Your login is safe; the site owner needs to fix them." };
  }
  if (error.reason === "QUOTA_EXCEEDED" || error.status === 429) {
    return { text: "Spotify is limiting requests right now. You're still logged in; try again later." };
  }
  if (error.status === 403) {
    return { text: "Spotify refused access. The site owner may need to add your account to the app's user list." };
  }
  return { text: "Couldn't reach Spotify. You're still logged in; try again in a moment." };
}

const Dashboard = () => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [rangeId, setRangeId] = useState("long_term");

  // ── Load listening data ───────────────────────────────────────────────────
  const load = useCallback(
    async (options) => {
      setData(null);
      setError(null);
      try {
        setData(await loadListeningData(options));
      } catch (err) {
        if (err.code === "no_session") return navigate("/", { replace: true });
        // Spotify ends every login after 180 days. The user never logged out, so
        // renew it; Spotify normally sends them straight back without a prompt.
        if (err.code === "session_aged_out") return startLogin();
        console.error("Loading Spotify data failed:", err);
        setError(describeError(err));
      }
    },
    [navigate]
  );

  useEffect(() => { load(); }, [load]);

  // ── Suggestions load after the page, which works without them ─────────────
  const [suggestions, setSuggestions] = useState({ status: "loading" });
  useEffect(() => {
    if (!data) return;
    const stop = new AbortController();
    setSuggestions({ status: "loading" });
    loadCandidates(data, { signal: stop.signal })
      .then((found) => {
        if (stop.signal.aborted) return;
        setSuggestions(found ? { status: "ready", ...pickSuggestions(data, found) } : { status: "none" });
      })
      .catch((err) => {
        if (stop.signal.aborted) return;
        console.error("Loading suggestions failed:", err);
        setSuggestions({ status: "failed" });
      });
    return () => stop.abort();
  }, [data]);

  // ── Logout, here or in another tab ────────────────────────────────────────
  useEffect(() => onLogoutElsewhere(() => navigate("/", { replace: true })), [navigate]);

  const handleLogout = useCallback(async () => {
    try {
      await logout();
      navigate("/", { replace: true });
    } catch {
      setError({ text: "Couldn't log you out. Check your connection and try again.", logout: true });
    }
  }, [navigate]);

  const report = useMemo(() => data && buildReport(data, rangeId), [data, rangeId]);

  // ── Render ────────────────────────────────────────────────────────────────
  if (error) {
    const [label, action] = error.reconnect
      ? ["Reconnect", startLogin]
      : ["Try again", error.logout ? handleLogout : () => load()];
    return (
      <main className="front">
        <h1>Personify</h1>
        <div>
          <p role="alert">{error.text}</p>
          <button onClick={action}>{label}</button>
        </div>
      </main>
    );
  }

  if (!report) {
    return (
      <main className="front">
        <h1>Personify</h1>
        <p role="status">Setting your issue…</p>
      </main>
    );
  }

  return (
    <Issue
      report={report}
      profile={data.profile}
      range={RANGES.find((r) => r.id === rangeId)}
      suggestions={suggestions}
      onRangeChange={setRangeId}
      onRefresh={() => load({ force: true })}
      onLogout={handleLogout}
    />
  );
};

export default Dashboard;
