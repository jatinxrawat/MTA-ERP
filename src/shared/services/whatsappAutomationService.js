const DEFAULT_SERVICE_URL = "http://127.0.0.1:4050";
const AUTO_SEND_STORAGE_KEY = "mta-erp:whatsapp-auto-reminders";

export function getWhatsAppServiceUrl() {
  const configured = import.meta.env?.VITE_WHATSAPP_SERVICE_URL;
  return String(configured || DEFAULT_SERVICE_URL).replace(/\/+$/, "");
}

function getHeaders() {
  const headers = { "Content-Type": "application/json" };
  const apiKey = import.meta.env?.VITE_WHATSAPP_API_KEY;
  if (apiKey) headers["x-whatsapp-api-key"] = apiKey;
  return headers;
}

async function request(path, options = {}) {
  const url = `${getWhatsAppServiceUrl()}${path}`;
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...getHeaders(),
        ...(options.headers || {}),
      },
    });
  } catch {
    const baseUrl = getWhatsAppServiceUrl();
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(baseUrl);
    throw new Error(
      isLocal
        ? `WhatsApp service is not reachable at ${baseUrl}. Start it with: npm run whatsapp:service`
        : `WhatsApp service at ${baseUrl} could not be reached from the browser. Check that the service is awake and ALLOWED_ORIGIN on Render matches ${window.location.origin} (no trailing slash).`,
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || data?.success === false) {
    throw new Error(
      data?.message || `WhatsApp service error (HTTP ${response.status}).`,
    );
  }
  return data;
}

export async function getWhatsAppStatus(sessionKey = "school-main") {
  const res = await request(
    `/api/whatsapp/status?sessionKey=${encodeURIComponent(sessionKey)}`,
    { method: "GET" },
  );
  return res.data;
}

export async function connectWhatsAppDevice(sessionKey = "school-main") {
  const res = await request("/api/whatsapp/connect", {
    method: "POST",
    body: JSON.stringify({ sessionKey }),
  });
  return res.data;
}

export async function disconnectWhatsAppDevice(sessionKey = "school-main") {
  return request("/api/whatsapp/disconnect", {
    method: "POST",
    body: JSON.stringify({ sessionKey }),
  });
}

export async function sendWhatsAppTestMessage(
  targetPhone,
  sessionKey = "school-main",
) {
  return request("/api/whatsapp/test-send", {
    method: "POST",
    body: JSON.stringify({ sessionKey, targetPhone }),
  });
}

export async function sendWhatsAppDirectMessage(
  phone,
  message,
  sessionKey = "school-main",
) {
  return request("/api/whatsapp/send-message", {
    method: "POST",
    body: JSON.stringify({ sessionKey, phone, message }),
  });
}

export async function sendWhatsAppReminderBatch(
  messages,
  sessionKey = "school-main",
) {
  return request("/api/whatsapp/send-batch", {
    method: "POST",
    body: JSON.stringify({ sessionKey, messages }),
  });
}

export async function fetchWhatsAppReminderLog() {
  const res = await request("/api/whatsapp/reminders/log", { method: "GET" });
  return Array.isArray(res.data) ? res.data : [];
}

export function isAutoReminderEnabled() {
  try {
    return window.localStorage.getItem(AUTO_SEND_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function setAutoReminderEnabled(enabled) {
  try {
    window.localStorage.setItem(
      AUTO_SEND_STORAGE_KEY,
      enabled ? "true" : "false",
    );
  } catch {
    // Ignore storage errors
  }
}
