import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { ASSETS } from "../../assets/index.js";
import { displayDate, today } from "./dates.js";

function cleanCsvCell(value) {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  if (/[",]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

/**
 * Exports payroll data as a UTF-8 BOM CSV that opens cleanly in Microsoft Excel.
 */
export function exportPayrollExcel({ currentRows = [], historyRows = [], fileName = "mta-payroll-report.csv" }) {
  const headers = [
    "Section",
    "Teacher Name",
    "Employee ID",
    "Joining Date",
    "Cycle Start",
    "Cycle End",
    "Month",
    "Base Salary (INR)",
    "Leave Deduction (INR)",
    "Unpaid Leave Days",
    "Net Payable / Paid (INR)",
    "Payment Date",
    "Status",
  ];

  const lines = [headers.map(cleanCsvCell).join(",")];

  for (const r of currentRows) {
    lines.push(
      [
        "Current Cycle",
        r.teacherName,
        r.employeeId,
        r.joiningDate || "1st (default)",
        r.cycleStart,
        r.cycleEnd,
        r.monthKey,
        r.baseSalary,
        r.leaveDeduction,
        r.unpaidLeaveDays,
        r.netSalary,
        r.paymentDate || "",
        r.status,
      ]
        .map(cleanCsvCell)
        .join(","),
    );
  }

  for (const h of historyRows) {
    lines.push(
      [
        "Payment History",
        h.teacherName,
        h.employeeId,
        h.joiningDate || "",
        h.cycleStart || "",
        h.cycleEnd || "",
        h.monthKey,
        h.baseSalary,
        h.leaveDeduction,
        h.unpaidLeaveDays,
        h.netSalary,
        h.paymentDate || "",
        h.status,
      ]
        .map(cleanCsvCell)
        .join(","),
    );
  }

  // UTF-8 BOM ensures Excel opens currency/text cleanly
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

/**
 * Exports an executive-grade Landscape A4 Payroll Report PDF (Current Cycle + Payment History).
 */
export async function exportPayrollPdf({
  currentRows = [],
  historyRows = [],
  summary = {},
  fileName = `mta-payroll-report-${today()}.pdf`,
}) {
  const logoDataUrl = await fetchLogoDataUrl();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 12;

  // Branded Navy Header Band
  doc.setFillColor(15, 34, 56);
  doc.rect(0, 0, pw, 28, "F");
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 28, pw, 1.4, "F");

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.circle(m + 8.5, 14, 8.6, "F");
    try {
      doc.addImage(logoDataUrl, "PNG", m + 0.5, 6, 16, 16);
    } catch {
      // ignore logo failure
    }
  }

  const tx = logoDataUrl ? m + 22 : m;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text("MOTHER TERESA ACADEMY", tx, 12.8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(191, 219, 254);
  doc.text(
    "Chhaprauli Road, Near Tarar Bhatta, Baraut (Baghpat) · CBSE Affiliation No. 2134272",
    tx,
    18.2,
  );
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(167, 243, 208);
  doc.text("STAFF PAYROLL & SALARY PAYMENT REPORT", tx, 23.6);

  doc.setFillColor(23, 55, 84);
  doc.setDrawColor(110, 231, 183);
  doc.setLineWidth(0.35);
  doc.roundedRect(pw - m - 52, 8, 52, 12.5, 2, 2, "FD");
  doc.setFontSize(6.8);
  doc.setTextColor(167, 243, 208);
  doc.text("GENERATED ON", pw - m - 26, 12.6, { align: "center" });
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(displayDate(today()), pw - m - 26, 17.8, { align: "center" });

  // KPI Summary Strip
  const metaY = 34;
  doc.setFillColor(244, 247, 252);
  doc.setDrawColor(219, 228, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(m, metaY, pw - m * 2, 13, 1.8, 1.8, "FD");

  const metaItems = [
    ["ACTIVE STAFF", String(summary.staffCount || currentRows.length)],
    ["CURRENT CYCLE TOTAL", `INR ${Number(summary.cycleTotal || 0).toLocaleString("en-IN")}`],
    ["PENDING APPROVAL", `INR ${Number(summary.pendingTotal || 0).toLocaleString("en-IN")}`],
    ["PUBLISHED / PAID", `INR ${Number(summary.paidTotal || 0).toLocaleString("en-IN")}`],
    ["HISTORY RECORDS", String(historyRows.length)],
  ];
  const colW = (pw - m * 2) / metaItems.length;
  metaItems.forEach(([label, val], idx) => {
    const x = m + idx * colW + 4;
    if (idx > 0) doc.line(m + idx * colW, metaY + 2.5, m + idx * colW, metaY + 10.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, metaY + 4.8);
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text(val, x, metaY + 9.8);
  });

  // Current Cycle Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text("Current Salary Cycle (Joining Date Basis)", m, 54);

  autoTable(doc, {
    startY: 57,
    margin: { left: m, right: m, bottom: 18 },
    theme: "grid",
    head: [
      [
        "Teacher",
        "Emp. ID",
        "Joining Date",
        "Salary Cycle",
        "Base (INR)",
        "Leave Ded. (INR)",
        "Net Payable (INR)",
        "Status",
      ],
    ],
    body: currentRows.map((r) => [
      r.teacherName,
      r.employeeId || "—",
      r.joiningDate ? displayDate(r.joiningDate) : "1st (default)",
      `${displayDate(r.cycleStart)} → ${displayDate(r.cycleEnd)}`,
      Number(r.baseSalary || 0).toLocaleString("en-IN"),
      r.leaveDeduction > 0
        ? `-${Number(r.leaveDeduction).toLocaleString("en-IN")} (${r.unpaidLeaveDays}d)`
        : "0",
      Number(r.netSalary || 0).toLocaleString("en-IN"),
      r.status,
    ]),
    headStyles: {
      fillColor: [20, 42, 68],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    styles: { fontSize: 7.8, cellPadding: 2.8, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 253] },
    didParseCell(hook) {
      if (hook.section === "body" && hook.column.index === 7) {
        const val = String(hook.cell.raw || "");
        if (val === "Published") {
          hook.cell.styles.textColor = [21, 128, 61];
          hook.cell.styles.fillColor = [240, 253, 244];
          hook.cell.styles.fontStyle = "bold";
        } else if (val === "Pending") {
          hook.cell.styles.textColor = [180, 83, 9];
          hook.cell.styles.fillColor = [255, 251, 235];
          hook.cell.styles.fontStyle = "bold";
        }
      }
    },
  });

  // Historical Paid Records Table
  if (historyRows.length > 0) {
    let hy = (doc.lastAutoTable?.finalY || 110) + 10;
    if (hy > ph - 45) {
      doc.addPage();
      hy = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text("Previous Months Payment History", m, hy);

    autoTable(doc, {
      startY: hy + 3,
      margin: { left: m, right: m, bottom: 18 },
      theme: "grid",
      head: [
        [
          "Month",
          "Teacher",
          "Emp. ID",
          "Cycle Period",
          "Base (INR)",
          "Deductions (INR)",
          "Net Paid (INR)",
          "Paid Date",
          "Status",
        ],
      ],
      body: historyRows.map((h) => [
        h.monthKey || "—",
        h.teacherName,
        h.employeeId || "—",
        h.cycleStart && h.cycleEnd
          ? `${displayDate(h.cycleStart)} → ${displayDate(h.cycleEnd)}`
          : h.monthKey || "—",
        Number(h.baseSalary || 0).toLocaleString("en-IN"),
        Number(h.leaveDeduction || 0).toLocaleString("en-IN"),
        Number(h.netSalary || 0).toLocaleString("en-IN"),
        h.paymentDate ? displayDate(h.paymentDate) : "—",
        h.status,
      ]),
      headStyles: {
        fillColor: [30, 58, 95],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 7.8,
      },
      styles: { fontSize: 7.6, cellPadding: 2.6, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 253] },
    });
  }

  // Footer with page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(m, ph - 11, pw - m, ph - 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Mother Teresa Academy · Staff Payroll Report · Generated ${displayDate(today())}`,
      m,
      ph - 6.8,
    );
    doc.text(`Page ${i} of ${pageCount}`, pw - m, ph - 6.8, { align: "right" });
  }

  doc.save(fileName);
}
