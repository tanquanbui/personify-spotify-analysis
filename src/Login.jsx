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

const SpotifyIcon = () => (
  <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
  </svg>
);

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
    <div className="login-page">
      <div className="login-icon">
        <SpotifyIcon />
      </div>
      <h1 className="login-title">Personify</h1>
      <p className="login-subtitle">
        Discover your music identity: top artists, songs, eras, and listening habits from your Spotify history.
      </p>
      {errorCode && (
        <p className="login-error" role="alert">{AUTH_ERRORS[errorCode] || AUTH_ERRORS.login_failed}</p>
      )}
      <button className="login-btn" onClick={startLogin} disabled={checking}>
        {checking ? "Checking login…" : "Connect with Spotify"}
      </button>
    </div>
  );
};

export default Login;
