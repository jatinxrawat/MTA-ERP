import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import "@/shared/styles/global.css";

// Automatically recover once when a new Vercel deployment invalidates old lazy-loaded JS chunks.
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  try {
    const key = "mta_chunk_reload_once";
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

// Clear the one-shot reload flag once the page loads cleanly.
window.addEventListener("load", () => {
  try {
    sessionStorage.removeItem("mta_chunk_reload_once");
  } catch {
    // ignore
  }
});

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
