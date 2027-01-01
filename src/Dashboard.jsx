import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import WrappedSlides from "./WrappedSlides";
import { buildReport } from "./lib/analysis";
import { loadListeningData, RANGES } from "./lib/spotify";
import { logout, onLogoutElsewhere, startLogin } from "./lib/session";
import "./Styles/Wrapped.css";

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
      <div className="ws-loading">
        <p className="ws-message" role="alert">{error.text}</p>
        <button className="ws-retry" onClick={action}>{label}</button>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="ws-loading" role="status">
        <div className="ws-loading-dots">
          <div className="ws-loading-dot" />
          <div className="ws-loading-dot" />
          <div className="ws-loading-dot" />
        </div>
        <p className="ws-message">Loading your music…</p>
      </div>
    );
  }

  return (
    <WrappedSlides
      report={report}
      profile={data.profile}
      range={RANGES.find((r) => r.id === rangeId)}
      onRangeChange={setRangeId}
      onRefresh={() => load({ force: true })}
      onLogout={handleLogout}
    />
  );
};

export default Dashboard;
