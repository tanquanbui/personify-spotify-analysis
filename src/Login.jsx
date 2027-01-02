import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./Styles/Login.css";
import { getAccessToken, removeLegacyTokens, startLogin } from "./lib/session";

// Codes set by the server's /callback handler
const AUTH_ERRORS = {
  access_denied: "You declined the Spotify connection. Connect whenever you're ready.",
  state_mismatch: "That login link expired. Please try again.",
  misconfigured: "This site's Spotify settings are wrong. The site owner needs to fix them.",
  login_failed: "Couldn't complete the Spotify login. Please try again.",
};

const Login = () => {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [errorCode] = useState(() => new URLSearchParams(window.location.search).get("auth_error"));

  // Anyone who hasn't logged out goes straight to their story
  useEffect(() => {
    removeLegacyTokens();
    window.history.replaceState(null, "", "/"); // don't repeat the error on reload
    let active = true;
    getAccessToken().then(
      () => active && navigate("/wrapped", { replace: true }),
      (err) => {
        if (!active) return;
        // Spotify's 180-day limit, not a logout: renew without asking
        if (err.code === "session_aged_out") startLogin();
        else setChecking(false);
      }
    );
    return () => { active = false; };
  }, [navigate]);

  return (
    <main className="front">
      <h1>Personify</h1>
      <div>
        {errorCode
          ? <p role="alert">{AUTH_ERRORS[errorCode] || AUTH_ERRORS.login_failed}</p>
          : <p>A magazine about one listener: you. Your top artists, songs, eras and hours, straight from Spotify.</p>}
        <button onClick={startLogin} disabled={checking}>
          {checking ? "Checking login…" : "Connect with Spotify"}
        </button>
      </div>
    </main>
  );
};

export default Login;
