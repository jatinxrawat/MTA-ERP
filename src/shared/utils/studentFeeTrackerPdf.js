import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { displayDate, today } from "./dates.js";

const MONTHS_SHORT = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d").drawImage(img, 0, 0);
        resolve(c.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function inrAscii(n) {
  return "Rs. " + Math.round(Number(n || 0)).toLocaleString("en-IN");
}

/**
 * Generates a branded Landscape A4 Student Fee Tracker PDF for Mother Teresa Academy.
 */
export async function exportStudentFeeTrackerPdf({
  rows = [],
  title = "Student Fee Status Report",
  filterSummary = "All Classes · All Students",
  yearKey = "2026-27",
}) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;

  const crest = await loadImage("/academy-mark.png");

  // Header Banner
  doc.setFillColor(13, 29, 51);
  doc.rect(0, 0, pageW, 28, "F");
  doc.setFillColor(245, 197, 66);
  doc.rect(0, 28, pageW, 1.4, "F");

  if (crest) {
    doc.addImage(crest, "PNG", margin, 4.5, 19, 19);
  }

  const textX = crest ? margin + 23 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("MOTHER TERESA ACADEMY", textX, 11.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(210, 224, 242);
  doc.text("CBSE Affiliated (Aff. No. 2134272) · School Code: 61658 · Baraut, Baghpat (U.P.)", textX, 17);
  doc.text(`Generated: ${displayDate(today())} · Academic Year: ${yearKey}`, textX, 22);

  // Right Pill Title
  doc.setFillColor(30, 58, 95);
  doc.roundedRect(pageW - margin - 72, 6, 72, 16, 2.5, 2.5, "F");
  doc.setTextColor(245, 197, 66);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text(title.toUpperCase(), pageW - margin - 36, 13, { align: "center" });
  doc.setTextColor(225, 236, 250);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.text(filterSummary, pageW - margin - 36, 18.5, { align: "center" });

  // KPI Strip
  const totalStudents = rows.length;
  const totalExpected = rows.reduce((s, r) => s + Number(r.annualTotal || 0), 0);
  const totalPaid = rows.reduce((s, r) => s + Number(r.paidAmount || 0), 0);
  const totalPending = rows.reduce((s, r) => s + Number(r.pendingAmount || 0), 0);
  const fullyPaid = rows.filter((r) => r.paidCount >= 12).length;

  const kpis = [
    ["TOTAL STUDENTS", String(totalStudents), [15, 23, 42]],
    ["FULLY PAID (12 MO)", String(fullyPaid), [21, 128, 61]],
    ["TOTAL EXPECTED", inrAscii(totalExpected), [30, 58, 95]],
    ["TOTAL COLLECTED", inrAscii(totalPaid), [21, 128, 61]],
    ["TOTAL PENDING", inrAscii(totalPending), [185, 28, 28]],
  ];

  const cardGap = 3.5;
  const cardW = (pageW - margin * 2 - cardGap * (kpis.length - 1)) / kpis.length;
  let cardX = margin;
  for (const [label, value, rgb] of kpis) {
    doc.setFillColor(246, 249, 253);
    doc.setDrawColor(218, 227, 238);
    doc.roundedRect(cardX, 34, cardW, 14, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, cardX + 3.5, 39.2);
    doc.setFontSize(11);
    doc.setTextColor(...rgb);
    doc.text(value, cardX + 3.5, 45.2);
    cardX += cardW + cardGap;
  }

  // Table
  const body = rows.map((r, i) => {
    const monthsText = r.paidMonths.length
      ? r.paidMonths
          .slice()
          .sort((a, b) => a - b)
          .map((m) => MONTHS_SHORT[m])
          .join(", ")
      : "None";
    return [
      i + 1,
      r.studentName,
      r.studentIdLabel || "—",
      r.className || "—",
      inrAscii(r.monthlyFee),
      `${r.paidCount} / 12`,
      monthsText,
      inrAscii(r.paidAmount),
      inrAscii(r.pendingAmount),
      r.status,
    ];
  });

  autoTable(doc, {
    startY: 53,
    margin: { left: margin, right: margin, bottom: 18 },
    head: [[
      "#",
      "Student Name",
      "Student ID",
      "Class",
      "Monthly Fee",
      "Months Paid",
      "Paid Months",
      "Collected",
      "Pending",
      "Status",
    ]],
    body,
    theme: "grid",
    styles: {
      fontSize: 7.6,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [13, 29, 51],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 7.3,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: "center" },
      1: { cellWidth: 34, fontStyle: "bold" },
      2: { cellWidth: 23 },
      3: { cellWidth: 22 },
      4: { cellWidth: 21, halign: "right" },
      5: { cellWidth: 18, halign: "center", fontStyle: "bold" },
      6: { cellWidth: 64 },
      7: { cellWidth: 24, halign: "right" },
      8: { cellWidth: 24, halign: "right" },
      9: { cellWidth: 19, halign: "center", fontStyle: "bold" },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 9) {
        const val = String(data.cell.raw || "");
        if (val === "Paid") data.cell.styles.textColor = [21, 128, 61];
        else if (val === "Partial") data.cell.styles.textColor = [180, 83, 9];
        else data.cell.styles.textColor = [185, 28, 28];
      }
      if (data.section === "body" && data.column.index === 8) {
        if (String(data.cell.raw) !== "Rs. 0") {
          data.cell.styles.textColor = [185, 28, 28];
        } else {
          data.cell.styles.textColor = [21, 128, 61];
        }
      }
    },
    didDrawPage() {
      const pageNum = doc.internal.getNumberOfPages();
      doc.setFontSize(7.2);
      doc.setTextColor(120, 130, 145);
      doc.text(
        `Mother Teresa Academy · Student Fee Report (${yearKey})`,
        margin,
        pageH - 7,
      );
      doc.text(
        `Page ${pageNum}`,
        pageW - margin,
        pageH - 7,
        { align: "right" },
      );
    },
  });

  // Signature block on final page
  const finalY = Math.min(doc.lastAutoTable?.finalY + 14 || pageH - 28, pageH - 24);
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, finalY, margin + 52, finalY);
  doc.line(pageW - margin - 52, finalY, pageW - margin, finalY);
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Accountant / Clerk", margin, finalY + 4.5);
  doc.text("Principal / Director", pageW - margin - 52, finalY + 4.5);

  const safeFilter = filterSummary.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  doc.save(`MTA_Student_Fee_Report_${yearKey}_${safeFilter || "all"}.pdf`);
}

/**
 * Generates a branded Portrait A4 single-student Fee Slip / Monthly Fee Summary PDF.
 */
export async function exportStudentFeeSlipPdf({
  student,
  className = "—",
  yearKey = "2026-27",
  monthlyFee = 0,
  concessionAmount = 0,
  concessionReason = "",
  paidMonths = [],
  payments = [],
}) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;

  const crest = await loadImage("/academy-mark.png");

  // Header Banner
  doc.setFillColor(13, 29, 51);
  doc.rect(0, 0, pageW, 30, "F");
  doc.setFillColor(245, 197, 66);
  doc.rect(0, 30, pageW, 1.5, "F");

  if (crest) {
    doc.addImage(crest, "PNG", margin, 5.5, 19, 19);
  }
  const textX = crest ? margin + 23 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("MOTHER TERESA ACADEMY", textX, 12.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(210, 224, 242);
  doc.text("CBSE Affiliated (Aff. No. 2134272) · School Code: 61658 · Baraut, Baghpat (U.P.)", textX, 18);
  doc.text(`Student Monthly Fee Slip · Academic Year ${yearKey}`, textX, 23.5);

  // Student Details Card
  doc.setFillColor(246, 249, 253);
  doc.setDrawColor(218, 227, 238);
  doc.roundedRect(margin, 38, pageW - margin * 2, 24, 2.5, 2.5, "FD");
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(student?.name || "Student", margin + 5, 46);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Student ID: ${student?.phone || student?.studentId || student?.admission || "—"}`, margin + 5, 52);
  doc.text(`Class: ${className}`, margin + 5, 57.5);
  doc.text(`Father's Name: ${student?.fatherName || "—"}`, pageW / 2 + 4, 46);
  doc.text(`Academic Year: ${yearKey}`, pageW / 2 + 4, 52);
  doc.text(`Generated: ${displayDate(today())}`, pageW / 2 + 4, 57.5);

  const sortedPaid = [...new Set(paidMonths.filter((m) => m >= 0 && m <= 11))].sort((a, b) => a - b);
  const paidCount = sortedPaid.length;
  const annualTotal = Number(monthlyFee || 0) * 12;
  const concession = Math.max(0, Number(concessionAmount || 0));
  const paidAmount = paidCount * Number(monthlyFee || 0);
  const pendingAmount = Math.max(0, annualTotal - concession - paidAmount);

  // Summary KPI Row
  const kpis = [
    ["ANNUAL TOTAL", inrAscii(annualTotal), [30, 58, 95]],
    ["CONCESSION", concession > 0 ? `- ${inrAscii(concession)}` : inrAscii(0), [37, 99, 235]],
    [`PAID (${paidCount}/12 MO)`, inrAscii(paidAmount), [21, 128, 61]],
    ["PENDING", inrAscii(pendingAmount), pendingAmount > 0 ? [185, 28, 28] : [21, 128, 61]],
  ];
  const gap = 3;
  const kw = (pageW - margin * 2 - gap * 3) / 4;
  let kx = margin;
  for (const [label, val, rgb] of kpis) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(kx, 67, kw, 14, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, kx + 3, 72.2);
    doc.setFontSize(10.5);
    doc.setTextColor(...rgb);
    doc.text(val, kx + 3, 78);
    kx += kw + gap;
  }
  if (concession > 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(37, 99, 235);
    doc.text(
      `Concession Applied: ${inrAscii(concession)}${concessionReason ? ` — Reason: ${concessionReason}` : ""}`,
      margin,
      84.5,
    );
  }

  // 12-Month Breakdown Table
  const monthRows = MONTHS_SHORT.map((m, idx) => {
    const isPaid = sortedPaid.includes(idx);
    return [
      idx + 1,
      m,
      inrAscii(monthlyFee),
      isPaid ? "Paid" : "Pending",
    ];
  });

  autoTable(doc, {
    startY: 87,
    margin: { left: margin, right: margin },
    head: [["#", "Month", "Fee Amount", "Status"]],
    body: monthRows,
    theme: "grid",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.8,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [13, 29, 51],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { cellWidth: 14, halign: "center" },
      1: { cellWidth: 46, fontStyle: "bold" },
      2: { cellWidth: 46, halign: "right" },
      3: { halign: "center", fontStyle: "bold" },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 3) {
        data.cell.styles.textColor =
          data.cell.raw === "Paid" ? [21, 128, 61] : [185, 28, 28];
      }
    },
  });

  // Payment History (if any)
  if (payments.length > 0) {
    const histY = (doc.lastAutoTable?.finalY || 185) + 9;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text("Payment History", margin, histY);

    autoTable(doc, {
      startY: histY + 3,
      margin: { left: margin, right: margin, bottom: 26 },
      head: [["Date", "Months", "Mode", "Amount", "Recorded By"]],
      body: payments.slice(0, 10).map((p) => [
        displayDate(p.date),
        (p.months || []).map((m) => MONTHS_SHORT[m]).filter(Boolean).join(", ") || "—",
        p.mode || "Cash",
        inrAscii(p.amount),
        p.recordedBy || "Staff",
      ]),
      theme: "grid",
      styles: { fontSize: 7.8, cellPadding: 2.2 },
      headStyles: { fillColor: [30, 58, 95], textColor: [255, 255, 255] },
    });
  }

  // Signature Footer
  const sigY = pageH - 22;
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, sigY, margin + 52, sigY);
  doc.line(pageW - margin - 52, sigY, pageW - margin, sigY);
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text("Accountant / Clerk", margin, sigY + 4.5);
  doc.text("Principal / Director", pageW - margin - 52, sigY + 4.5);

  doc.setFontSize(7);
  doc.setTextColor(140, 150, 165);
  doc.text(
    "This is a computer-generated fee status slip from Mother Teresa Academy ERP.",
    pageW / 2,
    pageH - 7,
    { align: "center" },
  );

  const safeName = String(student?.name || "student").replace(/[^a-zA-Z0-9]+/g, "_");
  doc.save(`MTA_Fee_Slip_${safeName}_${yearKey}.pdf`);
}
