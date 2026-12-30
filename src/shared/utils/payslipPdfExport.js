import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { ASSETS } from "../../assets/index.js";
import { displayDate, formatMonthYear, today } from "./dates.js";

function cleanSlug(value, fallback = "payslip") {
  return (
    String(value || fallback)
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback
  );
}

function fmtMoney(val) {
  return `INR ${Number(val || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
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
 * Generates an official, executive-grade Mother Teresa Academy A4 Salary Payslip PDF.
 */
export async function generateBrandedPayslipPdf(payslip, { save = true } = {}) {
  if (!payslip) throw Error("Payslip record is missing.");

  const logoDataUrl = await fetchLogoDataUrl();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pw = doc.internal.pageSize.getWidth(); // 210
  const ph = doc.internal.pageSize.getHeight(); // 297
  const m = 14;

  // Crisp Outer Card Border
  doc.setDrawColor(219, 228, 240);
  doc.setLineWidth(0.4);
  doc.rect(8, 8, pw - 16, ph - 16);

  // Deep Navy Header Band
  doc.setFillColor(15, 34, 56);
  doc.rect(8, 8, pw - 16, 34, "F");
  // Emerald accent strip
  doc.setFillColor(16, 185, 129);
  doc.rect(8, 42, pw - 16, 1.8, "F");

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.circle(m + 9, 25, 10, "F");
    try {
      doc.addImage(logoDataUrl, "PNG", m, 16, 18, 18);
    } catch {
      // skip logo if unsupported
    }
  }

  const tx = logoDataUrl ? m + 23 : m;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16.5);
  doc.setTextColor(255, 255, 255);
  doc.text("MOTHER TERESA ACADEMY", tx, 21.8);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(191, 219, 254);
  doc.text("Chhaprauli Road, Near Tarar Bhatta, Baraut (Baghpat)", tx, 27.2);
  doc.text("Mob.: 9557667999, 7017551638 · CBSE Affiliation No. 2134272", tx, 31.8);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(167, 243, 208);
  doc.text("OFFICIAL SALARY STATEMENT / PAYSLIP", tx, 37);

  // Right-side Month Pill Badge
  const monthTitle = payslip.monthKey
    ? formatMonthYear(payslip.monthKey).toUpperCase()
    : "MONTHLY PAYSLIP";
  doc.setFillColor(23, 55, 84);
  doc.setDrawColor(110, 231, 183);
  doc.setLineWidth(0.35);
  doc.roundedRect(pw - m - 48, 15, 48, 16, 2, 2, "FD");
  doc.setFontSize(6.5);
  doc.setTextColor(167, 243, 208);
  doc.text("SALARY PERIOD", pw - m - 24, 20, { align: "center" });
  doc.setFontSize(9.2);
  doc.setTextColor(255, 255, 255);
  doc.text(monthTitle, pw - m - 24, 26.2, { align: "center" });

  // Employee Details Card
  const cardY = 50;
  doc.setFillColor(246, 249, 253);
  doc.setDrawColor(219, 228, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(m, cardY, pw - m * 2, 34, 2, 2, "FD");

  const cycleLabel =
    payslip.cycleStart && payslip.cycleEnd
      ? `${displayDate(payslip.cycleStart)} to ${displayDate(payslip.cycleEnd)}`
      : monthTitle;

  const leftDetails = [
    ["Employee Name", payslip.employeeName || "—"],
    ["Employee ID", payslip.employeeId || "—"],
    ["Designation", payslip.designation || "Teacher"],
    ["Department", payslip.department || "Academics"],
  ];
  const rightDetails = [
    ["Reference No.", payslip.referenceNo || payslip.id?.slice(0, 12) || "—"],
    ["Salary Cycle", cycleLabel],
    ["Payment Date", payslip.paymentDate ? displayDate(payslip.paymentDate) : "—"],
    ["Payment Status", `${payslip.paymentStatus || "Paid"} (${payslip.paymentMode || "Bank / Direct"})`],
  ];

  const drawPair = (items, startX) => {
    items.forEach(([label, val], idx) => {
      const y = cardY + 7.5 + idx * 7.2;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(100, 116, 139);
      doc.text(label, startX, y);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(String(val).slice(0, 32), startX + 32, y);
    });
  };

  drawPair(leftDetails, m + 5);
  doc.setDrawColor(219, 228, 240);
  doc.line(pw / 2, cardY + 4, pw / 2, cardY + 30);
  drawPair(rightDetails, pw / 2 + 5);

  // Earnings & Deductions Safe Normalization
  const earningsList =
    Array.isArray(payslip.earnings) && payslip.earnings.length > 0
      ? payslip.earnings
      : [
          {
            label: "Monthly Basic Salary",
            amount: Number(payslip.basic ?? payslip.grossSalary ?? payslip.netSalary ?? 0),
          },
        ];

  const deductionsList =
    Array.isArray(payslip.deductions) && payslip.deductions.length > 0
      ? payslip.deductions
      : Number(payslip.unpaidLeaveDeduction || payslip.totalDeductions || 0) > 0
        ? [
            {
              label: `Unpaid Leave Deduction${payslip.unpaidLeaveDays ? ` (${payslip.unpaidLeaveDays} days)` : ""}`,
              amount: Number(payslip.unpaidLeaveDeduction || payslip.totalDeductions || 0),
            },
          ]
        : [{ label: "No Deductions", amount: 0 }];

  const grossSalary = Number(
    payslip.grossSalary ??
      earningsList.reduce((sum, e) => sum + Number(e.amount || 0), 0),
  );
  const totalDeductions = Number(
    payslip.totalDeductions ??
      deductionsList.reduce((sum, d) => sum + Number(d.amount || 0), 0),
  );
  const netSalary = Number(
    payslip.netSalary ?? Math.max(0, grossSalary - totalDeductions),
  );

  // Combine into crisp side-by-side Earnings / Deductions table
  const maxRows = Math.max(earningsList.length, deductionsList.length);
  const bodyRows = [];
  for (let i = 0; i < maxRows; i += 1) {
    const e = earningsList[i];
    const d = deductionsList[i];
    bodyRows.push([
      e ? e.label : "",
      e ? fmtMoney(e.amount) : "",
      d ? d.label : "",
      d ? fmtMoney(d.amount) : "",
    ]);
  }
  bodyRows.push([
    "Gross Earnings",
    fmtMoney(grossSalary),
    "Total Deductions",
    fmtMoney(totalDeductions),
  ]);

  autoTable(doc, {
    startY: 94,
    margin: { left: m, right: m },
    theme: "grid",
    head: [["Earnings", "Amount", "Deductions", "Amount"]],
    body: bodyRows,
    headStyles: {
      fillColor: [20, 42, 68],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 9,
      cellPadding: 3.5,
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 3.2,
      textColor: [30, 41, 59],
      lineColor: [219, 228, 240],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 56 },
      1: { cellWidth: 35, halign: "right" },
      2: { cellWidth: 56 },
      3: { cellWidth: 35, halign: "right" },
    },
    didParseCell(hook) {
      if (hook.section === "body" && hook.row.index === bodyRows.length - 1) {
        hook.cell.styles.fontStyle = "bold";
        hook.cell.styles.fillColor = [241, 245, 249];
      }
      if (hook.section === "head" && (hook.column.index === 1 || hook.column.index === 3)) {
        hook.cell.styles.halign = "right";
      }
    },
  });

  // Net Payable Highlight Box
  const ny = (doc.lastAutoTable?.finalY || 140) + 10;
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.55);
  doc.roundedRect(m, ny, pw - m * 2, 22, 2.5, 2.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(21, 128, 61);
  doc.text("NET SALARY PAYABLE", m + 6, ny + 8.5);

  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(fmtMoney(netSalary), m + 6, ny + 16.8);

  // Paid Status Stamp
  doc.setFillColor(22, 163, 74);
  doc.roundedRect(pw - m - 36, ny + 6, 30, 10, 2, 2, "F");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    String(payslip.paymentStatus || "PAID").toUpperCase(),
    pw - m - 21,
    ny + 12.6,
    { align: "center" },
  );

  // Attendance summary strip if available
  const ay = ny + 32;
  doc.setFillColor(248, 250, 253);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.roundedRect(m, ay, pw - m * 2, 14, 1.8, 1.8, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Working Days: ${payslip.workingDays ?? "—"}     |     Paid Days: ${payslip.paidDays ?? "—"}     |     Unpaid Leave Days: ${payslip.unpaidLeaveDays ?? 0}     |     Leave Deduction: ${fmtMoney(totalDeductions)}`,
    pw / 2,
    ay + 8.5,
    { align: "center" },
  );

  // Signatures block
  const sy = ph - 42;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(m + 4, sy, m + 58, sy);
  doc.line(pw - m - 58, sy, pw - m - 4, sy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text("Employee Signature", m + 31, sy + 5, { align: "center" });
  doc.text("Principal / Authorised Signatory", pw - m - 31, sy + 5, { align: "center" });

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(m, ph - 20, pw - m, ph - 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `This is a computer-generated salary statement from Mother Teresa Academy · Generated on ${displayDate(today())}`,
    pw / 2,
    ph - 14.5,
    { align: "center" },
  );

  const fileName = `MTA-Payslip-${cleanSlug(payslip.monthKey || "month")}-${cleanSlug(payslip.employeeId || payslip.employeeName || "staff")}.pdf`;
  if (save && typeof document !== "undefined") {
    doc.save(fileName);
  }
  return { fileName, blob: doc.output("blob"), doc };
}
