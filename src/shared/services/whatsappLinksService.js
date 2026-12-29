import { audit, transaction } from "../database/database.js";
import { sessionFor } from "./authService.js";
import { getEffectiveClerkPermissions } from "../utils/clerkPermissions.js";

export const WHATSAPP_LINK_DOC_ID = "whatsapp";

const ALLOWED_WHATSAPP_HOSTS = new Set([
  "chat.whatsapp.com",
  "wa.me",
  "whatsapp.com",
  "www.whatsapp.com",
]);

export function normalizeWhatsAppUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw Error(
      "Enter a valid WhatsApp link starting with https://chat.whatsapp.com/ or https://wa.me/.",
    );
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:" || !ALLOWED_WHATSAPP_HOSTS.has(host)) {
    throw Error(
      "Only https://chat.whatsapp.com/, https://wa.me/, or https://whatsapp.com/ links are allowed.",
    );
  }
  return parsed.toString();
}

export function getWhatsAppLinks(db) {
  const doc = (db?.portalLinks || []).find((r) => r.id === WHATSAPP_LINK_DOC_ID);
  return {
    id: WHATSAPP_LINK_DOC_ID,
    commonUrl: doc?.commonUrl || "",
    studentUrl: doc?.studentUrl || "",
    teacherUrl: doc?.teacherUrl || "",
    updatedAt: doc?.updatedAt || "",
    updatedBy: doc?.updatedBy || "",
    updatedByRole: doc?.updatedByRole || "",
  };
}

function authorizeWhatsAppEditor(db) {
  const actor = sessionFor(db);
  if (!actor) throw Error("Sign in to update WhatsApp group links.");
  if (actor.mode === "Preview") {
    throw Error("Preview Mode is read-only. Switch to Administrative mode to save changes.");
  }
  if (actor.role === "admin" && !actor.actingRole) {
    return { actor, role: "admin" };
  }
  const isClerk =
    actor.role === "clerk" ||
    (actor.role === "admin" && actor.actingRole === "clerk");
  if (isClerk) {
    if (actor.role === "clerk") {
      const perms = getEffectiveClerkPermissions(db, actor);
      if (!perms.has("notices.publish")) {
        throw Error("Your clerk account does not have permission to update WhatsApp group links (notices.publish).");
      }
    }
    return { actor, role: actor.actingRole === "clerk" ? "clerk" : "clerk" };
  }
  throw Error("Only Super Admin or authorised Clerks can update WhatsApp group links.");
}

export function saveWhatsAppLinks(input = {}) {
  return transaction((db) => {
    const { actor, role } = authorizeWhatsAppEditor(db);
    const commonUrl = normalizeWhatsAppUrl(input.commonUrl);
    const studentUrl = normalizeWhatsAppUrl(input.studentUrl);
    const teacherUrl = normalizeWhatsAppUrl(input.teacherUrl);

    db.portalLinks ??= [];
    const previous = db.portalLinks.find((r) => r.id === WHATSAPP_LINK_DOC_ID) || null;
    const record = {
      id: WHATSAPP_LINK_DOC_ID,
      commonUrl,
      studentUrl,
      teacherUrl,
      updatedAt: new Date().toISOString(),
      updatedBy: actor.name || actor.loginId || actor.userId || "Staff",
      updatedByRole: actor.role === "admin" ? "admin" : role,
    };

    const next = db.portalLinks.filter((r) => r.id !== WHATSAPP_LINK_DOC_ID);
    next.push(record);
    db.portalLinks = next;

    audit(
      db,
      actor,
      "Updated WhatsApp group links",
      "portalLinks",
      WHATSAPP_LINK_DOC_ID,
      previous,
      record,
    );
    return record;
  });
}
