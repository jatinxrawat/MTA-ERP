import {
  AlertTriangle,
  FileSpreadsheet,
  IndianRupee,
  Megaphone,
  Sun,
  Users,
} from "lucide-react";

export const NOTICE_TYPES = [
  {
    key: "Holiday",
    label: "Holiday",
    icon: Sun,
    color: "#15803d",
    bg: "rgba(22, 163, 74, 0.1)",
    border: "rgba(22, 163, 74, 0.35)",
    tone: "green",
  },
  {
    key: "Examination",
    label: "Examination",
    icon: FileSpreadsheet,
    color: "#2563eb",
    bg: "rgba(37, 99, 235, 0.1)",
    border: "rgba(37, 99, 235, 0.35)",
    tone: "blue",
  },
  {
    key: "Meeting",
    label: "Meeting",
    icon: Users,
    color: "#7c3aed",
    bg: "rgba(124, 58, 237, 0.1)",
    border: "rgba(124, 58, 237, 0.35)",
    tone: "blue",
  },
  {
    key: "Urgent Alert",
    label: "Urgent Alert",
    icon: AlertTriangle,
    color: "#dc2626",
    bg: "rgba(220, 38, 38, 0.1)",
    border: "rgba(220, 38, 38, 0.35)",
    tone: "red",
  },
  {
    key: "Fee / Accounts",
    label: "Fee / Accounts",
    icon: IndianRupee,
    color: "#b45309",
    bg: "rgba(217, 119, 6, 0.1)",
    border: "rgba(217, 119, 6, 0.35)",
    tone: "amber",
  },
  {
    key: "General Notice",
    label: "General Notice",
    icon: Megaphone,
    color: "#475569",
    bg: "rgba(100, 116, 139, 0.1)",
    border: "rgba(100, 116, 139, 0.3)",
    tone: "neutral",
  },
];

export function noticeTypeMeta(category) {
  const txt = String(category || "").toLowerCase();
  if (txt.includes("holiday") || txt.includes("vacation")) return NOTICE_TYPES[0];
  if (txt.includes("exam") || txt.includes("test") || txt.includes("result")) return NOTICE_TYPES[1];
  if (txt.includes("meeting") || txt.includes("ptm")) return NOTICE_TYPES[2];
  if (txt.includes("urgent") || txt.includes("emergency") || txt.includes("deadline")) return NOTICE_TYPES[3];
  if (txt.includes("fee") || txt.includes("account") || txt.includes("payroll") || txt.includes("salary")) return NOTICE_TYPES[4];
  return NOTICE_TYPES[5];
}
