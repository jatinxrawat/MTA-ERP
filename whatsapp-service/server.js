import "dotenv/config";
import express from "express";
import cors from "cors";
import { WhatsAppManager, readReminderLog } from "./whatsappManager.js";

const PORT = Number(process.env.PORT || process.env.WHATSAPP_SERVICE_PORT || 4050);
const HOST = process.env.HOST || "0.0.0.0";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
const API_KEY = process.env.WHATSAPP_API_KEY || "";

const allowedOrigins = ALLOWED_ORIGIN.split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const app = express();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes("*")) {
        return callback(null, true);
      }
      const cleanOrigin = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(cleanOrigin)) {
        return callback(null, true);
      }
      console.warn(
        `[CORS] Blocked origin "${origin}". Allowed: ${allowedOrigins.join(", ")}`,
      );
      return callback(null, false);
    },
    credentials: false,
  }),
);
app.use(express.json({ limit: "2mb" }));

// Optional API key check if configured in .env
app.use("/api/whatsapp", (req, res, next) => {
  if (!API_KEY) return next();
  const provided = req.headers["x-whatsapp-api-key"];
  if (provided !== API_KEY) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: invalid WhatsApp service API key.",
    });
  }
  return next();
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "mta-erp-whatsapp-service" });
});

app.get("/api/whatsapp/status", (req, res) => {
  try {
    const sessionKey = String(req.query.sessionKey || "school-main");
    const data = WhatsAppManager.getStatus(sessionKey);
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/whatsapp/connect", async (req, res) => {
  try {
    const sessionKey = String(req.body?.sessionKey || "school-main");
    const data = await WhatsAppManager.initSession(sessionKey);
    return res.json({
      success: true,
      message: "WhatsApp pairing session initiated.",
      data,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/whatsapp/disconnect", async (req, res) => {
  try {
    const sessionKey = String(req.body?.sessionKey || "school-main");
    await WhatsAppManager.disconnect(sessionKey);
    return res.json({
      success: true,
      message: "WhatsApp session disconnected.",
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/whatsapp/test-send", async (req, res) => {
  try {
    const { sessionKey = "school-main", targetPhone } = req.body || {};
    if (!targetPhone) {
      return res.status(400).json({
        success: false,
        message: "Enter a recipient WhatsApp phone number for the test message.",
      });
    }
    const text =
      "*Test message from Mother Teresa Academy ERP!*\n\nYour personal WhatsApp is successfully connected for automated fee-due reminders.";
    const result = await WhatsAppManager.sendTextMessage(
      sessionKey,
      targetPhone,
      text,
    );
    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: result.error || "Failed to send test message.",
      });
    }
    return res.json({
      success: true,
      message: `Test message sent to ${targetPhone}.`,
      messageId: result.messageId,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/whatsapp/send-message", async (req, res) => {
  try {
    const { sessionKey = "school-main", phone, message } = req.body || {};
    if (!phone || !message) {
      return res.status(400).json({
        success: false,
        message: "Recipient phone number and message text are required.",
      });
    }
    const result = await WhatsAppManager.sendTextMessage(
      sessionKey,
      phone,
      message,
    );
    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: result.error || "Failed to send WhatsApp message.",
      });
    }
    return res.json({
      success: true,
      message: `Message sent to ${phone}.`,
      messageId: result.messageId,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post("/api/whatsapp/send-batch", async (req, res) => {
  try {
    const { sessionKey = "school-main", messages = [] } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.json({
        success: true,
        sent: 0,
        failed: 0,
        skipped: 0,
        results: [],
      });
    }

    const status = WhatsAppManager.getStatus(sessionKey);
    if (status.status !== "CONNECTED") {
      return res.status(400).json({
        success: false,
        message:
          "WhatsApp device is not connected. Please scan the QR code first.",
      });
    }

    const summary = await WhatsAppManager.sendBatchWithDelay(
      sessionKey,
      messages,
    );
    return res.json({ success: true, ...summary });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get("/api/whatsapp/reminders/log", (_req, res) => {
  try {
    const log = readReminderLog();
    return res.json({ success: true, data: log });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.listen(PORT, HOST, async () => {
  console.log("========================================");
  console.log("  MTA-ERP WhatsApp Automation Service");
  console.log(`  Listening on http://${HOST}:${PORT}`);
  console.log("========================================");
  await WhatsAppManager.autoResumeAllSessions();
});
