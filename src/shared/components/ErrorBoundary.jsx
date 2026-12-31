import { Component } from "react";

function isChunkLoadError(error) {
  const msg = String(error?.message || error || "");
  return (
    msg.includes("Failed to fetch dynamically imported module") ||
    msg.includes("Importing a module script failed") ||
    msg.includes("Loading chunk") ||
    msg.includes("ChunkLoadError") ||
    error?.name === "ChunkLoadError"
  );
}

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, isChunkError: false };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      error,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error, info) {
    console.error("[ErrorBoundary]", error, info);
    if (isChunkLoadError(error)) {
      try {
        const key = "mta_chunk_reload_once";
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          window.location.reload();
        }
      } catch {
        // Ignore storage errors
      }
    }
  }

  componentDidUpdate(prevProps) {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== prevProps.resetKey
    ) {
      this.setState({ hasError: false, error: null, isChunkError: false });
    }
  }

  handleReload = () => {
    try {
      sessionStorage.removeItem("mta_chunk_reload_once");
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div
        role="alert"
        style={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 20,
          background: "var(--page, #f4f7fb)",
          color: "var(--text, #0f172a)",
        }}
      >
        <div
          style={{
            width: "min(440px, 100%)",
            background: "var(--card, #ffffff)",
            border: "1px solid var(--border, #dbe2ea)",
            borderRadius: 14,
            padding: 24,
            display: "grid",
            gap: 12,
            textAlign: "center",
            boxShadow: "0 12px 32px rgba(15, 23, 42, 0.08)",
          }}
        >
          <h2 style={{ margin: 0, fontSize: 19 }}>
            {this.state.isChunkError
              ? "App updated — please reload"
              : "Something went wrong loading this view"}
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted, #64748b)" }}>
            {this.state.isChunkError
              ? "A newer version of Mother Teresa Academy ERP was deployed. Reload to load the latest files."
              : "The page hit an unexpected error. Reloading will restore your session safely."}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 4 }}>
            <button
              type="button"
              className="btn primary"
              onClick={this.handleReload}
            >
              Reload page
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                this.setState({ hasError: false, error: null, isChunkError: false });
                window.location.assign("/");
              }}
            >
              Go to home
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
