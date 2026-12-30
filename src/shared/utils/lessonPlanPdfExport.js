import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { ASSETS } from "../../assets/index.js";
import { displayDate, today } from "./dates.js";

function formatMonthTitle(monthStr) {
  if (!/^\d{4}-\d{2}$/.test(String(monthStr || ""))) return "LESSON SCHEDULE";
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt
    .toLocaleDateString("en-IN", { month: "long", year: "numeric" })
    .toUpperCase();
}

function dayShort(dateStr) {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("en-IN", { weekday: "short" });
}

function cleanSlug(value, fallback = "plan") {
  return (
    String(value || fallback)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback
  );
}

async function fetchLogoDataUrl() {
  if (typeof window === "undefined" || typeof fetch !== "function") return null;
  try {
    const res = await fetch(ASSETS.crest);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function classNameFor(db, classId) {
  const cls = (db?.classes || []).find((c) => c.id === classId);
  if (!cls) return "—";
  const sec = (db?.sections || []).find((s) => s.id === cls.sectionId)?.name;
  return sec ? `${cls.name} (${sec})` : cls.name;
}

function subjectNameFor(db, subjectId) {
  return (db?.subjects || []).find((s) => s.id === subjectId)?.name || "—";
}

function teacherNameFor(db, teacherId) {
  return (db?.teachers || []).find((t) => t.id === teacherId)?.name || "—";
}

/**
 * Generate a clean, executive-grade Landscape A4 Monthly Lesson Plan PDF.
 */
export async function downloadLessonPlanPdf({
  db,
  plans = [],
  month = "",
  classId = "",
  subjectId = "",
  teacherId = "",
  title = "Monthly Lesson Plan",
  save = true,
}) {
  if (!plans.length) {
    throw Error("No lesson plans available to export as PDF.");
  }

  const logoDataUrl = await fetchLogoDataUrl();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pw = doc.internal.pageSize.getWidth(); // 297
  const ph = doc.internal.pageSize.getHeight(); // 210
  const m = 12;

  // Deep Navy Header Band
  doc.setFillColor(15, 34, 56);
  doc.rect(0, 0, pw, 29, "F");
  // Emerald accent strip directly below header
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 29, pw, 1.4, "F");

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.circle(m + 8.5, 14.5, 8.8, "F");
    try {
      doc.addImage(logoDataUrl, "PNG", m + 0.5, 6.5, 16, 16);
    } catch {
      // skip if logo fails
    }
  }

  const tx = logoDataUrl ? m + 22 : m;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text("MOTHER TERESA ACADEMY", tx, 13.2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(191, 219, 254);
  doc.text(
    "Chhaprauli Road, Near Tarar Bhatta, Baraut (Baghpat) · CBSE Affiliation No. 2134272",
    tx,
    18.8,
  );
  doc.setTextColor(167, 243, 208);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(title.toUpperCase(), tx, 24.2);

  // Right-side Month Pill Badge
  const monthLabel = month ? formatMonthTitle(month) : "ALL SCHEDULED";
  doc.setFillColor(23, 55, 84);
  doc.setDrawColor(110, 231, 183);
  doc.setLineWidth(0.35);
  doc.roundedRect(pw - m - 54, 8, 54, 13, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(167, 243, 208);
  doc.text("ACADEMIC MONTH", pw - m - 27, 12.8, { align: "center" });
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(monthLabel, pw - m - 27, 18.2, { align: "center" });

  // Meta Summary Strip
  const conductedCount = plans.filter((p) => p.status === "Conducted").length;
  const metaY = 35;
  doc.setFillColor(244, 247, 252);
  doc.setDrawColor(219, 228, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(m, metaY, pw - m * 2, 13, 1.8, 1.8, "FD");

  const metaItems = [
    ["CLASS", classId ? classNameFor(db, classId) : "Multiple / All"],
    ["SUBJECT", subjectId ? subjectNameFor(db, subjectId) : "Multiple / All"],
    ["TEACHER", teacherId ? teacherNameFor(db, teacherId) : "Multiple / All"],
    ["TOTAL LECTURES", String(plans.length)],
    ["CONDUCTED", `${conductedCount} / ${plans.length}`],
    ["GENERATED", displayDate(today())],
  ];
  const colW = (pw - m * 2) / metaItems.length;
  metaItems.forEach(([label, val], idx) => {
    const x = m + idx * colW + 4;
    if (idx > 0) {
      doc.setDrawColor(219, 228, 240);
      doc.line(m + idx * colW, metaY + 2.5, m + idx * colW, metaY + 10.5);
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, metaY + 4.8);
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(String(val).slice(0, 24), x, metaY + 9.8);
  });

  // Sort plans chronologically then by period
  const sorted = [...plans].sort((a, b) => {
    if ((a.date || "") !== (b.date || "")) return String(a.date || "").localeCompare(String(b.date || ""));
    return String(a.period || "1").localeCompare(String(b.period || "1"), undefined, {
      numeric: true,
    });
  });

  const body = sorted.map((p) => [
    displayDate(p.date),
    dayShort(p.date),
    `P${p.period || "1"}`,
    classNameFor(db, p.classId),
    subjectNameFor(db, p.subjectId),
    teacherNameFor(db, p.teacherId),
    p.chapter || "—",
    p.title + (p.content && p.content !== p.title ? `\n${p.content}` : ""),
    p.homeworkNote || "—",
    p.status || "Assigned",
  ]);

  autoTable(doc, {
    startY: 52,
    margin: { left: m, right: m, bottom: 18 },
    theme: "grid",
    head: [
      [
        "Date",
        "Day",
        "Per.",
        "Class",
        "Subject",
        "Teacher",
        "Chapter / Unit",
        "Topic & Teaching Plan",
        "Homework / Note",
        "Status",
      ],
    ],
    body,
    headStyles: {
      fillColor: [20, 42, 68],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 7.8,
      halign: "left",
      valign: "middle",
      cellPadding: { top: 3.2, bottom: 3.2, left: 2.6, right: 2.6 },
    },
    styles: {
      font: "helvetica",
      fontSize: 7.4,
      textColor: [30, 41, 59],
      lineColor: [222, 229, 238],
      lineWidth: 0.2,
      cellPadding: { top: 2.6, bottom: 2.6, left: 2.5, right: 2.5 },
      valign: "middle",
      overflow: "linebreak",
    },
    alternateRowStyles: {
      fillColor: [248, 250, 253],
    },
    columnStyles: {
      0: { cellWidth: 21, fontStyle: "bold" },
      1: { cellWidth: 11, halign: "center" },
      2: { cellWidth: 11, halign: "center", fontStyle: "bold", textColor: [37, 99, 235] },
      3: { cellWidth: 23 },
      4: { cellWidth: 24 },
      5: { cellWidth: 27 },
      6: { cellWidth: 32 },
      7: { cellWidth: 66 },
      8: { cellWidth: 36 },
      9: { cellWidth: 22, halign: "center", fontStyle: "bold" },
    },
    didParseCell(hook) {
      if (hook.section === "body" && hook.column.index === 9) {
        const val = String(hook.cell.raw || "");
        if (val === "Conducted") {
          hook.cell.styles.textColor = [21, 128, 61];
          hook.cell.styles.fillColor = [240, 253, 244];
        } else if (val === "Assigned" || val === "Approved") {
          hook.cell.styles.textColor = [29, 78, 216];
          hook.cell.styles.fillColor = [239, 246, 255];
        }
      }
    },
  });

  // Signature block on last page if space permits
  const finalY = doc.lastAutoTable?.finalY || 120;
  if (finalY < ph - 34) {
    const sy = Math.max(finalY + 14, ph - 26);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.line(m, sy, m + 52, sy);
    doc.line(pw / 2 - 26, sy, pw / 2 + 26, sy);
    doc.line(pw - m - 52, sy, pw - m, sy);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text("Prepared By (Clerk / Coordinator)", m + 26, sy + 4.2, { align: "center" });
    doc.text("Subject Teacher", pw / 2, sy + 4.2, { align: "center" });
    doc.text("Principal / Head of School", pw - m - 26, sy + 4.2, { align: "center" });
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(m, ph - 11, pw - m, ph - 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Mother Teresa Academy · Monthly Lesson Plan · Generated ${displayDate(today())}`,
      m,
      ph - 6.8,
    );
    doc.text(`Page ${i} of ${pageCount}`, pw - m, ph - 6.8, { align: "right" });
  }

  const fileName = `lesson-plan-${cleanSlug(month || "schedule")}-${cleanSlug(classId ? classNameFor(db, classId) : "all")}.pdf`;
  if (save && typeof document !== "undefined") {
    doc.save(fileName);
  }
  return { fileName, blob: doc.output("blob"), doc };
}
