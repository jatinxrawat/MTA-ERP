import { ExternalLink, MessageCircle } from "lucide-react";
import { Panel } from "./ui/index.jsx";
import { getWhatsAppLinks } from "../services/whatsappLinksService.js";

export function WhatsAppJoinBanner({ db, audience }) {
  const { commonUrl, studentUrl, teacherUrl } = getWhatsAppLinks(db);
  const specificUrl = audience === "teacher" ? teacherUrl : studentUrl;
  const specificLabel =
    audience === "teacher"
      ? "Join Teachers WhatsApp Group"
      : "Join Students WhatsApp Group";

  const items = [];
  if (specificUrl) {
    items.push({
      key: "specific",
      label: specificLabel,
      desc:
        audience === "teacher"
          ? "Official group for faculty updates and coordination."
          : "Official group for class updates and announcements.",
      url: specificUrl,
    });
  }
  if (commonUrl && commonUrl !== specificUrl) {
    items.push({
      key: "common",
      label: "Join Common School WhatsApp Group",
      desc: "Shared school community group for students and teachers.",
      url: commonUrl,
    });
  }

  if (!items.length) return null;

  return (
    <Panel title="WhatsApp Groups" icon={MessageCircle}>
      <div
        className="padded"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 12,
        }}
      >
        {items.map((item) => (
          <a
            key={item.key}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <div style={{ display: "grid", gap: 2 }}>
              <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <MessageCircle size={16} />
                {item.label}
              </strong>
              <small className="muted">{item.desc}</small>
            </div>
            <span
              className="btn primary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                whiteSpace: "nowrap",
              }}
            >
              Join <ExternalLink size={14} />
            </span>
          </a>
        ))}
      </div>
    </Panel>
  );
}
