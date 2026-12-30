import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import pino from "pino";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SESSIONS_DIR = path.resolve(__dirname, "storage/whatsapp_sessions");
const REMINDER_LOG_PATH = path.resolve(__dirname, "storage/reminder_log.json");

const MAX_RECONNECT_ATTEMPTS = 5;
const logger = pino({ level: "silent" });

function sanitizeSessionKey(rawKey = "school-main") {
  const clean = String(rawKey || "school-main")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  return clean || "school-main";
}

function formatDisplayPhone(userJid = "") {
  const rawNum = (userJid.split(":")[0] || userJid.split("@")[0] || "").replace(
    /\D/g,
    "",
  );
  if (!rawNum) return "";
  if (rawNum.startsWith("91") && rawNum.length === 12) {
    return `+91 ${rawNum.slice(2, 7)} ${rawNum.slice(7)}`;
  }
  return `+${rawNum}`;
}

export function formatPhoneToJid(phone) {
  let clean = String(phone || "").replace(/\D/g, "");
  if (clean.startsWith("0")) {
    clean = clean.replace(/^0+/, "");
  }
  if (clean.length === 10) {
    clean = `91${clean}`;
  }
  return `${clean}@s.whatsapp.net`;
}

function ensureStorageDir() {
  const dir = path.dirname(REMINDER_LOG_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function readReminderLog() {
  try {
    if (!fs.existsSync(REMINDER_LOG_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(REMINDER_LOG_PATH, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendReminderLog(entries = []) {
  if (!entries.length) return readReminderLog();
  ensureStorageDir();
  const current = readReminderLog();
  const next = [...entries, ...current].slice(0, 500);
  fs.writeFileSync(REMINDER_LOG_PATH, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export class WhatsAppManager {
  static sessions = new Map();
  static batchInFlight = new Set();

  static getSessionDir(sessionKey) {
    const safeKey = sanitizeSessionKey(sessionKey);
    const dir = path.join(SESSIONS_DIR, safeKey);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  static async autoResumeAllSessions() {
    try {
      if (!fs.existsSync(SESSIONS_DIR)) return;
      const entries = fs.readdirSync(SESSIONS_DIR, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const credsPath = path.join(SESSIONS_DIR, entry.name, "creds.json");
        if (fs.existsSync(credsPath)) {
          console.log(`[WhatsApp] Auto-resuming session: ${entry.name}`);
          await this.initSession(entry.name).catch((err) => {
            console.warn(
              `[WhatsApp] Failed to auto-resume ${entry.name}:`,
              err?.message || err,
            );
          });
        }
      }
    } catch (err) {
      console.error("[WhatsApp] autoResumeAllSessions error:", err);
    }
  }

  static getStatus(sessionKey = "school-main") {
    const safeKey = sanitizeSessionKey(sessionKey);
    const session = this.sessions.get(safeKey);
    if (!session) {
      const credsPath = path.join(SESSIONS_DIR, safeKey, "creds.json");
      if (fs.existsSync(credsPath)) {
        this.initSession(safeKey).catch((err) => {
          console.warn(
            `[WhatsApp] Auto-init failed for ${safeKey}:`,
            err?.message || err,
          );
        });
        return { status: "INITIALIZING", sessionKey: safeKey };
      }
      return { status: "DISCONNECTED", sessionKey: safeKey };
    }
    return {
      ...session.state,
      sessionKey: safeKey,
      sendingBatch: this.batchInFlight.has(safeKey),
    };
  }

  static async initSession(sessionKey = "school-main") {
    const safeKey = sanitizeSessionKey(sessionKey);
    const existing = this.sessions.get(safeKey);
    if (
      existing &&
      existing.sock &&
      ["CONNECTED", "QR_READY", "INITIALIZING"].includes(existing.state.status)
    ) {
      return { ...existing.state, sessionKey: safeKey };
    }

    const sessionDir = this.getSessionDir(safeKey);
    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

    const activeSession = {
      sock: null,
      state: { status: "INITIALIZING" },
      reconnectAttempts: existing?.reconnectAttempts || 0,
      manualDisconnect: false,
    };
    this.sessions.set(safeKey, activeSession);

    try {
      const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        logger,
        browser: ["MTA-ERP Fee Reminders", "Chrome", "1.0.0"],
      });

      activeSession.sock = sock;

      sock.ev.on("creds.update", saveCreds);

      sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            const qrCodeDataUrl = await QRCode.toDataURL(qr, {
              margin: 2,
              scale: 8,
              color: { dark: "#0f172a", light: "#ffffff" },
            });
            activeSession.state = {
              status: "QR_READY",
              qrCodeDataUrl,
            };
          } catch (qrErr) {
            console.error("[WhatsApp] QR generation failed:", qrErr);
          }
        }

        if (connection === "open") {
          const formattedPhone = formatDisplayPhone(sock.user?.id || "");
          activeSession.state = {
            status: "CONNECTED",
            phoneNumber: formattedPhone,
            connectedAt: new Date().toISOString(),
          };
          activeSession.reconnectAttempts = 0;
          console.log(
            `[WhatsApp] Session "${safeKey}" connected as ${formattedPhone}`,
          );
        }

        if (connection === "close") {
          if (activeSession.manualDisconnect) {
            activeSession.state = { status: "DISCONNECTED" };
            return;
          }
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

          console.log(
            `[WhatsApp] Connection closed for "${safeKey}". Code: ${statusCode}, reconnect: ${shouldReconnect}`,
          );

          if (
            shouldReconnect &&
            activeSession.reconnectAttempts < MAX_RECONNECT_ATTEMPTS
          ) {
            activeSession.reconnectAttempts += 1;
            activeSession.state = { status: "INITIALIZING" };
            setTimeout(() => {
              this.sessions.delete(safeKey);
              this.initSession(safeKey).catch(console.error);
            }, 3000);
          } else {
            this.sessions.delete(safeKey);
            if (statusCode === DisconnectReason.loggedOut) {
              const dir = path.join(SESSIONS_DIR, safeKey);
              if (fs.existsSync(dir)) {
                fs.rmSync(dir, { recursive: true, force: true });
              }
            }
            activeSession.state = {
              status: "DISCONNECTED",
              lastError:
                statusCode === DisconnectReason.loggedOut
                  ? "Logged out from phone"
                  : "Connection closed. Please generate a new QR code.",
            };
          }
        }
      });

      return { ...activeSession.state, sessionKey: safeKey };
    } catch (err) {
      console.error(`[WhatsApp] Init error for "${safeKey}":`, err);
      activeSession.state = {
        status: "DISCONNECTED",
        lastError: err?.message || "Failed to start WhatsApp session",
      };
      this.sessions.delete(safeKey);
      return { ...activeSession.state, sessionKey: safeKey };
    }
  }

  static async sendTextMessage(sessionKey, recipientPhone, messageText) {
    const safeKey = sanitizeSessionKey(sessionKey);
    const session = this.sessions.get(safeKey);

    if (!session || !session.sock || session.state.status !== "CONNECTED") {
      return {
        success: false,
        error:
          "WhatsApp is not connected. Please scan the QR code in Admin or Clerk Settings.",
      };
    }

    const digits = String(recipientPhone || "").replace(/\D/g, "");
    if (digits.length < 10) {
      return {
        success: false,
        error: "Invalid parent WhatsApp phone number.",
      };
    }

    const jid = formatPhoneToJid(recipientPhone);
    let targetJid = jid;

    try {
      const [contact] = await session.sock.onWhatsApp(jid);
      if (contact?.exists && contact?.jid) {
        targetJid = contact.jid;
      }
    } catch {
      // Fallback to formatted JID
    }

    try {
      const res = await session.sock.sendMessage(targetJid, {
        text: String(messageText || ""),
      });
      return {
        success: true,
        messageId: res?.key?.id || null,
      };
    } catch (err) {
      console.error(
        `[WhatsApp] Failed to send message to ${recipientPhone}:`,
        err?.message || err,
      );
      return {
        success: false,
        error: err?.message || "Failed to dispatch WhatsApp message.",
      };
    }
  }

  static async sendBatchWithDelay(sessionKey, messages = []) {
    const safeKey = sanitizeSessionKey(sessionKey);
    if (this.batchInFlight.has(safeKey)) {
      throw new Error(
        "A reminder batch is already sending. Please wait for it to finish.",
      );
    }

    const existingKeys = new Set(
      readReminderLog()
        .filter((e) => e.status === "sent" && e.dedupeKey)
        .map((e) => e.dedupeKey),
    );

    this.batchInFlight.add(safeKey);
    const results = [];
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    try {
      for (let i = 0; i < messages.length; i += 1) {
        const item = messages[i];
        if (item.dedupeKey && existingKeys.has(item.dedupeKey)) {
          skipped += 1;
          results.push({
            ...item,
            status: "skipped",
            reason: "Already sent for this cycle today",
            timestamp: new Date().toISOString(),
          });
          continue;
        }

        const res = await this.sendTextMessage(
          safeKey,
          item.phone,
          item.message,
        );
        const entry = {
          id: `${Date.now()}-${i}`,
          studentId: item.studentId || "",
          studentName: item.studentName || "",
          admission: item.admission || "",
          phone: item.phone || "",
          dueDate: item.dueDate || "",
          daysOverdue: item.daysOverdue ?? null,
          amountPaise: item.amountPaise ?? null,
          dedupeKey: item.dedupeKey || "",
          status: res.success ? "sent" : "failed",
          messageId: res.messageId || null,
          error: res.error || "",
          timestamp: new Date().toISOString(),
        };

        if (res.success) {
          sent += 1;
          if (item.dedupeKey) existingKeys.add(item.dedupeKey);
        } else {
          failed += 1;
        }
        results.push(entry);

        // Random 6-12s human-like delay between recipients to reduce spam detection
        if (i < messages.length - 1) {
          const delayMs = Math.floor(Math.random() * 6000) + 6000;
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }

      const logEntries = results.filter((r) => r.status !== "skipped");
      appendReminderLog(logEntries);

      return { sent, failed, skipped, results };
    } finally {
      this.batchInFlight.delete(safeKey);
    }
  }

  static async disconnect(sessionKey = "school-main") {
    const safeKey = sanitizeSessionKey(sessionKey);
    const session = this.sessions.get(safeKey);
    if (session) {
      session.manualDisconnect = true;
      if (session.sock) {
        try {
          await session.sock.logout();
        } catch (err) {
          console.warn(`[WhatsApp] Logout warning for "${safeKey}":`, err?.message);
        }
      }
    }

    this.sessions.delete(safeKey);

    const sessionDir = path.join(SESSIONS_DIR, safeKey);
    if (fs.existsSync(sessionDir)) {
      try {
        fs.rmSync(sessionDir, { recursive: true, force: true });
      } catch (err) {
        console.warn(`[WhatsApp] Cleanup warning for "${safeKey}":`, err?.message);
      }
    }

    return true;
  }
}
