import { useEffect, useState } from "react";
import {
  CHANGE_EVENT,
  STORE_KEY,
  hydrateDatabaseFromFirestore,
} from "../../shared/database/database.js";
import { isFirebaseConfigured } from "../../config/firebase/index.js";
import { AUTH_EVENT } from "../../shared/services/authService.js";
import { readClerkWorkspace } from "../../shared/services/clerkOperationsService.js";
import { hasClerkPermission } from "../../shared/utils/clerkPermissions.js";
import { useAuth } from "../../shared/context/AuthContext.jsx";

export function useClerkWorkspace() {
  const { session } = useAuth();
  const [tick, setTick] = useState(0);
  const [selectedSessionId, setSelectedSessionId] = useState("");

  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    if (isFirebaseConfigured()) {
      hydrateDatabaseFromFirestore()
        .then(refresh)
        .catch(() => {});
    }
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
  const db = readClerkWorkspace();
  const allSessions = Array.isArray(db.academicSessions) ? db.academicSessions : [];
  const activeSession = [...allSessions]
    .filter((s) => s.status === "Active")
    .sort((a, b) => {
      const ay = /^session-(\d{4})/.exec(a.id || "")?.[1] || "";
      const by = /^session-(\d{4})/.exec(b.id || "")?.[1] || "";
      if (ay !== by) return by.localeCompare(ay);
      return String(b.name || "").localeCompare(String(a.name || ""));
    })[0];
  const sessionId =
    selectedSessionId ||
    (db.sessionId && allSessions.some((s) => s.id === db.sessionId && s.status === "Active")
      ? db.sessionId
      : "") ||
    activeSession?.id ||
    (db.sessionId && allSessions.some((s) => s.id === db.sessionId)
      ? db.sessionId
      : "") ||
    allSessions[0]?.id ||
    "";

  const isPreview = session?.mode === "Preview";
  const can = (perm) => hasClerkPermission(db, session, perm);

  return {
    db,
    session,
    sessionId,
    setSessionId: setSelectedSessionId,
    isPreview,
    can,
    clerkProfile: db.clerkProfile,
    permissions: db.clerkPermissions || [],
  };
}

export function classLabel(db, classId) {
  const cls = (db?.classes || []).find((c) => c.id === classId);
  if (!cls) return "—";
  const sec = (db?.sections || []).find((s) => s.id === cls.sectionId)?.name;
  return sec ? `${cls.name} · ${sec}` : cls.name;
}

export function sessionLabel(db, sessionId) {
  return (
    (db?.academicSessions || []).find((s) => s.id === sessionId)?.name || "—"
  );
}
