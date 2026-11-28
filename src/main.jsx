import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

// Vite fires this when a code file it needs is missing, which is what happens to an
// open tab after a deploy. Reloading fetches the current version. It is limited to
// once a minute so a genuine outage cannot turn into a reload loop; the screen-level
// error boundary in App.jsx covers the case where we do not reload.
window.addEventListener("vite:preloadError", (event) => {
  try {
    const last = Number(sessionStorage.getItem("animevs_reloaded_at") || 0);
    if (Date.now() - last < 60000) return;
    sessionStorage.setItem("animevs_reloaded_at", String(Date.now()));
  } catch (e) { return; }
  event.preventDefault();
  window.location.reload();
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
