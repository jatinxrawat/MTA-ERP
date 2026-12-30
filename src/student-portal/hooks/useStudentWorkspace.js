import { useEffect, useState } from "react";
import { CHANGE_EVENT, STORE_KEY } from "../../shared/database/database.js";
import { AUTH_EVENT } from "../../shared/services/authService.js";
import { readStudentWorkspace } from "../../shared/services/studentPortalService.js";

export function useStudentWorkspace() {
  const [tick, setTick] = useState(0);
  const [selectedSessionId, setSelectedSessionId] = useState("");

  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    const onStorage = (e) => {
      if (!e.key || e.key === STORE_KEY) refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGE_EVENT, refresh);
    window.addEventListener(AUTH_EVENT, refresh);
    window.addEventListener("mta-workspace-change", refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHANGE_EVENT, refresh);
      window.removeEventListener(AUTH_EVENT, refresh);
      window.removeEventListener("mta-workspace-change", refresh);
    };
  }, []);

  void tick;
  let workspace = null;
  let error = "";
  try {
    workspace = readStudentWorkspace(selectedSessionId);
  } catch (err) {
    error = err?.message || "Sign in with an active student account to continue.";
  }

  if (error || !workspace) {
    return {
      error,
      setSessionId: setSelectedSessionId,
    };
  }

  return {
    ...workspace,
    error: "",
    setSessionId: setSelectedSessionId,
  };
}
