import { jsPDF } from "jspdf";
import { ASSETS } from "../../assets/index.js";
import { today } from "./dates.js";

const SCHOOL = Object.freeze({
  name: "MOTHER TERESA ACADEMY",
  addressLine: "Chhaprauli Road, Near Tarar Bhatta Baraut (Baghpat)",
  addressLineAlt: "Chhapurali Road, Near Tarar Bhatta Baraut (Baghpat)",
  phones: "9557667999, 7017551638",
  affiliationLine: "Affiliated to C.B.S.E (10+2) Level New Delhi,",
  affiliationNo: "2134272",
  udiseNo: "09084104778",
  schoolNo: "61658",
});

function formatDMY(value) {
  if (!value) return "";
  const str = String(value).trim();
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function classNameOnly(db, classId, fallback = "") {
  const cls = (db?.classes || []).find((c) => c.id === classId);
  if (!cls) return fallback || "—";
  const sec = (db?.sections || []).find((s) => s.id === cls.sectionId)?.name;
  const name = String(cls.name || "").replace(/^class\s+/i, "").trim();
  return sec ? `${name} (${sec})` : name;
}

function cleanFileSlug(value, fallback = "student") {
  return String(value || fallback)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || fallback;
}

function detectImageFormat(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return "JPEG";
  if (dataUrl.startsWith("data:image/png")) return "PNG";
  if (dataUrl.startsWith("data:image/webp")) return "WEBP";
  return "JPEG";
}

async function fetchAsDataUrl(src) {
  if (!src || typeof src !== "string") return null;
  if (src.startsWith("data:image/")) return src;
  if (typeof window === "undefined" || typeof fetch !== "function") return null;
  try {
    const res = await fetch(src, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function loadFadedWatermarkDataUrl(src, alpha = 0.12) {
  const dataUrl = await fetchAsDataUrl(src);
  if (!dataUrl || typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = Math.min(img.width || 800, 900);
        const h = Math.round((img.height || 500) * (w / (img.width || 800)));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function getStudentPhotoSource(student) {
  return (
    student?.photoUrl ||
    student?.photo ||
    student?.avatarUrl ||
    student?.profilePhoto ||
    null
  );
}

function getFatherName(student) {
  const raw = student?.fatherName || student?.guardianName || "";
  return String(raw).trim().replace(/^mr\.?\s*/i, "");
}

function getMotherName(student) {
  const raw = student?.motherName || "";
  return String(raw).trim().replace(/^mrs\.?\s*/i, "");
}

function getStudentMobile(student) {
  return String(
    student?.phone || student?.mobile || student?.guardianPhone || student?.studentId || "",
  ).trim();
}

function getStudentAddress(student) {
  const raw = String(student?.address || "").trim();
  return raw ? raw.toUpperCase() : "BARAUT (BAGHPAT)";
}

/**
 * Draw a single official vertical Mother Teresa Academy Student ID Card
 * matching the uploaded blue + yellow wave card design.
 */
function drawOfficialIdCard(doc, { x, y, w, h, student, db, classText, logoDataUrl, photoDataUrl }) {
  const s = w / 54; // scale factor relative to standard 54mm x 86mm PVC card

  // Outer rounded white card with subtle border
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(190, 202, 218);
  doc.setLineWidth(0.25 * s);
  doc.roundedRect(x, y, w, h, 3 * s, 3 * s, "FD");

  // Top bright blue block (left side deeper down, right side higher)
  doc.setFillColor(0, 126, 198);
  doc.rect(x, y + 2 * s, w, 25 * s, "F");
  doc.roundedRect(x, y, w, 10 * s, 3 * s, 3 * s, "F");

  // Slanted blue fill on left side transitioning down toward photo
  doc.triangle(x, y + 26.5 * s, x + w, y + 26.5 * s, x, y + 40 * s, "F");
  doc.triangle(x, y + 26.5 * s, x + w, y + 26.5 * s, x + w, y + 21 * s, "F");

  // Dynamic curved yellow wave ribbon separating blue header and white body
  doc.setFillColor(246, 208, 0);
  const steps = 28;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const px0 = x + w * t0;
    const px1 = x + w * t1;
    // Curve sweeps from lower-left (41.5mm) up to mid-right (21mm)
    const py0 = y + (41.5 - 20.5 * Math.pow(t0, 0.72)) * s;
    const py1 = y + (41.5 - 20.5 * Math.pow(t1, 0.72)) * s;
    const thick = (3.6 - 0.8 * t0) * s;
    // Blue fill directly above wave
    doc.setFillColor(0, 126, 198);
    doc.triangle(px0, y + 20 * s, px1, y + 20 * s, px0, py0, "F");
    doc.triangle(px1, y + 20 * s, px1, py1, px0, py0, "F");
    // Yellow ribbon
    doc.setFillColor(246, 208, 0);
    doc.triangle(px0, py0, px1, py1, px0, py0 + thick, "F");
    doc.triangle(px1, py1, px1, py1 + thick, px0, py0 + thick, "F");
    // White fill directly below ribbon (smooth curve edge)
    doc.setFillColor(255, 255, 255);
    doc.triangle(px0, py0 + thick, px1, py1 + thick, px0, y + 48 * s, "F");
    doc.triangle(px1, py1 + thick, px1, y + 48 * s, px0, y + 48 * s, "F");
  }

  // Re-draw clean side border stroke on top of wave edges
  doc.setDrawColor(190, 202, 218);
  doc.setLineWidth(0.25 * s);
  doc.roundedRect(x, y, w, h, 3 * s, 3 * s, "S");

  // Top-left circular academy crest
  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.circle(x + 7.2 * s, y + 8.6 * s, 4.9 * s, "F");
    try {
      doc.addImage(logoDataUrl, detectImageFormat(logoDataUrl), x + 2.5 * s, y + 3.9 * s, 9.4 * s, 9.4 * s);
    } catch {
      // ignore invalid image
    }
  }

  // School Name in bold yellow
  doc.setFont("helvetica", "bold");
  doc.setTextColor(255, 234, 0);
  doc.setFontSize(13.2 * s);
  doc.text("MOTHER", x + 31.8 * s, y + 8.4 * s, { align: "center" });
  doc.setFontSize(7.1 * s);
  doc.text("TERESA ACADEMY", x + 31.8 * s, y + 12.6 * s, { align: "center" });

  // Address, Mobile & Affiliation in header
  doc.setFont("helvetica", "normal");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(4.45 * s);
  doc.text(SCHOOL.addressLine, x + w / 2, y + 15.6 * s, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4 * s);
  doc.text(`Mob. : ${SCHOOL.phones}`, x + w / 2, y + 18.4 * s, { align: "center" });

  doc.setTextColor(255, 238, 120);
  doc.setFontSize(4.35 * s);
  doc.text(SCHOOL.affiliationLine, x + w / 2, y + 20.9 * s, { align: "center" });
  doc.text(`Affiliation Number -${SCHOOL.affiliationNo}`, x + w / 2, y + 23.1 * s, { align: "center" });

  // Center student photo box
  const pw = 19.6 * s;
  const ph = 20.6 * s;
  const px = x + (w - pw) / 2;
  const py = y + 25.4 * s;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(235, 240, 246);
  doc.setLineWidth(0.35 * s);
  doc.rect(px - 0.6 * s, py - 0.6 * s, pw + 1.2 * s, ph + 1.2 * s, "FD");

  if (photoDataUrl) {
    try {
      doc.addImage(photoDataUrl, detectImageFormat(photoDataUrl), px, py, pw, ph);
    } catch {
      doc.setFillColor(236, 242, 248);
      doc.rect(px, py, pw, ph, "F");
    }
  } else {
    doc.setFillColor(236, 242, 248);
    doc.rect(px, py, pw, ph, "F");
    const initials = String(student?.name || "MT")
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10 * s);
    doc.setTextColor(30, 58, 95);
    doc.text(initials, px + pw / 2, py + ph / 2 + 1.6 * s, { align: "center" });
  }

  // Student Name in bold red uppercase
  const studentName = String(student?.name || "STUDENT NAME").trim().toUpperCase();
  doc.setFont("helvetica", "bold");
  doc.setTextColor(192, 24, 24);
  doc.setFontSize(studentName.length > 20 ? 7.2 * s : 8.2 * s);
  doc.text(studentName.slice(0, 28), x + w / 2, y + 51.4 * s, { align: "center" });

  // Details block
  const lx = x + 4 * s;
  const vx = x + 15.2 * s;
  let dy = y + 56.5 * s;
  const lineGap = 4.65 * s;

  const father = getFatherName(student);
  const mother = getMotherName(student);
  const clsVal = classText || classNameOnly(db, student?.classId, student?.className || "—");
  const addr = getStudentAddress(student);
  const mob = getStudentMobile(student) || "—";

  const drawRow = (label, value) => {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(18, 28, 38);
    doc.setFontSize(5.7 * s);
    doc.text(label, lx, dy);
    doc.text(":", x + 13.8 * s, dy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.45 * s);
    const wrapped = doc.splitTextToSize(String(value || "—"), w - 18.5 * s);
    doc.text(wrapped[0], vx, dy);
    if (wrapped[1]) {
      dy += 3.1 * s;
      doc.text(wrapped[1], vx, dy);
    }
    dy += lineGap;
  };

  drawRow("F. Name", father ? `Mr. ${father.toUpperCase()}` : "—");
  drawRow("M. Name", mother ? `Mrs. ${mother.toUpperCase()}` : "—");
  drawRow("Class", String(clsVal).toUpperCase());
  drawRow("Add.", addr);

  // Bottom Mobile & Principal row
  doc.setFont("helvetica", "bold");
  doc.setTextColor(18, 28, 38);
  doc.setFontSize(5.7 * s);
  doc.text("Mob.", lx, y + 79.4 * s);
  doc.text(":", x + 13.8 * s, y + 79.4 * s);
  doc.setFontSize(5.8 * s);
  doc.text(mob, vx, y + 79.4 * s);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(180, 32, 32);
  doc.setFontSize(6.2 * s);
  doc.text("Principal", x + w - 4.5 * s, y + 79.4 * s, { align: "right" });

  // Bottom solid blue strip
  doc.setFillColor(0, 132, 209);
  doc.rect(x + 0.5 * s, y + h - 3.6 * s, w - 1 * s, 2.8 * s, "F");
  doc.setDrawColor(190, 202, 218);
  doc.setLineWidth(0.25 * s);
  doc.roundedRect(x, y, w, h, 3 * s, 3 * s, "S");
}

/**
 * Generate a single official vertical Student ID Card PDF (54x86mm PVC size)
 */
export async function generateOfficialSingleIdCardPdf({
  db,
  student,
  classLabelText = "",
  save = true,
}) {
  const [logoDataUrl, photoDataUrl] = await Promise.all([
    fetchAsDataUrl(ASSETS.crest),
    fetchAsDataUrl(getStudentPhotoSource(student)),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: [54, 86] });
  drawOfficialIdCard(doc, {
    x: 0,
    y: 0,
    w: 54,
    h: 86,
    student,
    db,
    classText: classLabelText,
    logoDataUrl,
    photoDataUrl,
  });

  const fileName = `id-card-${cleanFileSlug(student?.admission || student?.name || student?.id)}.pdf`;
  if (save && typeof document !== "undefined") doc.save(fileName);
  return { fileName, blob: doc.output("blob"), doc };
}

/**
 * Generate multiple official vertical Student ID Cards on A4 sheets (3x3 = 9 per page)
 */
export async function generateOfficialBulkIdCardsPdf({
  db,
  entities = [],
  save = true,
}) {
  if (!entities.length) throw Error("Select at least one student to generate ID cards.");
  const logoDataUrl = await fetchAsDataUrl(ASSETS.crest);
  const photoMap = await Promise.all(
    entities.map((person) => fetchAsDataUrl(getStudentPhotoSource(person))),
  );

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const cardW = 54;
  const cardH = 86;
  const cols = 3;
  const rows = 3;
  const perPage = cols * rows;
  const gapX = 11;
  const gapY = 7;
  const marginX = (210 - (cols * cardW + (cols - 1) * gapX)) / 2;
  const marginY = (297 - (rows * cardH + (rows - 1) * gapY)) / 2;

  entities.forEach((student, idx) => {
    if (idx > 0 && idx % perPage === 0) doc.addPage();
    const slot = idx % perPage;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    drawOfficialIdCard(doc, {
      x: marginX + col * (cardW + gapX),
      y: marginY + row * (cardH + gapY),
      w: cardW,
      h: cardH,
      student,
      db,
      classText: classNameOnly(db, student?.classId, student?.className || "—"),
      logoDataUrl,
      photoDataUrl: photoMap[idx],
    });
  });

  const fileName = `student-id-cards-${entities.length}.pdf`;
  if (save && typeof document !== "undefined") doc.save(fileName);
  return { fileName, blob: doc.output("blob"), doc };
}

/**
 * Generate official Mother Teresa Academy Character Certificate PDF (A4)
 */
export async function generateOfficialCharacterCertificatePdf({
  student,
  issuedDate = today(),
  place = "Baraut (Baghpat)",
  knownYears = "",
  knownMonths = "",
  designation = "Principal",
  save = true,
}) {
  const [logoDataUrl, watermarkDataUrl] = await Promise.all([
    fetchAsDataUrl(ASSETS.crest),
    loadFadedWatermarkDataUrl(ASSETS.campus, 0.11),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();

  // Double black outer border matching official sheet
  doc.setDrawColor(15, 20, 28);
  doc.setLineWidth(1.1);
  doc.rect(7, 7, pw - 14, ph - 14);
  doc.setLineWidth(0.35);
  doc.rect(9, 9, pw - 18, ph - 18);

  // Subtle campus photo watermark in body area
  if (watermarkDataUrl) {
    try {
      doc.addImage(watermarkDataUrl, "JPEG", 22, 130, pw - 44, 102);
    } catch {
      // skip if failed
    }
  }

  // Top Affiliation & UDISE row
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 35);
  doc.text(`Affiliation No. :- ${SCHOOL.affiliationNo}`, 13, 15.5);
  doc.setTextColor(168, 22, 22);
  doc.text(`Udise No. :- ${SCHOOL.udiseNo}`, pw - 13, 15.5, { align: "right" });

  // Academy circular logo
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, detectImageFormat(logoDataUrl), 13, 18.5, 26, 26);
    } catch {
      // skip
    }
  }

  // Header School Title & Address
  const hx = 120;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22.5);
  doc.setTextColor(175, 18, 18);
  doc.text(SCHOOL.name, hx, 28, { align: "center" });

  doc.setFontSize(11.5);
  doc.setTextColor(22, 32, 42);
  doc.text(SCHOOL.addressLineAlt, hx, 35, { align: "center" });

  doc.setFontSize(11);
  doc.setTextColor(20, 65, 145);
  doc.text(`Mobile No. :- ${SCHOOL.phones}`, hx, 41.2, { align: "center" });

  doc.setFontSize(11);
  doc.setTextColor(18, 24, 32);
  doc.text(SCHOOL.affiliationLine, hx, 47.2, { align: "center" });

  // Underlined title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(15, 20, 28);
  doc.text("CHARACTER CERTIFICATE", pw / 2, 74, { align: "center" });
  doc.setLineWidth(0.5);
  doc.line(pw / 2 - 36, 75.5, pw / 2 + 36, 75.5);

  // Determine student & parent details
  const name = String(student?.name || "........................").trim();
  const father = getFatherName(student) || "........................";
  const gender = String(student?.gender || "").toLowerCase();
  const titlePrefix = gender === "female" ? "Ms." : "Mr.";
  const relWord = gender === "female" ? "daughter" : "son";
  const pronSubj = gender === "female" ? "she" : "he";
  const pronObj = gender === "female" ? "her" : "him";
  const pronPoss = gender === "female" ? "her" : "his";

  const yearsText = knownYears || (student?.admissionDate ? String(Math.max(1, new Date().getFullYear() - new Date(student.admissionDate).getFullYear())) : ".......");
  const monthsText = knownMonths || "0";

  const paragraph1 = `Certified that ${titlePrefix}  ${name}  ${relWord} of Shri  ${father}  is well known to me since last  ${yearsText}  years and  ${monthsText}  months. To the best of my knowledge and belief ${pronSubj} bears a good moral character and has nothing which debars ${pronPoss} suitability for Government Job. ${titlePrefix}  ${name}  is not related to me.`;
  const paragraph2 = `I wish ${pronObj} all the successes in ${pronPoss} life.`;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.setTextColor(18, 22, 28);
  const bodyLines = doc.splitTextToSize(paragraph1, pw - 34);
  doc.text(bodyLines, 17, 108, { lineHeightFactor: 1.85 });

  const afterP1 = 108 + bodyLines.length * 8.2 + 8;
  doc.text(paragraph2, 17, afterP1);

  // Footer lines
  const fy = 205;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.setTextColor(15, 20, 28);

  doc.text("Place:", 17, fy);
  doc.setFont("helvetica", "normal");
  doc.text(place, 34, fy);
  doc.setLineWidth(0.35);
  doc.line(33, fy + 1.5, 80, fy + 1.5);

  doc.setFont("helvetica", "bold");
  doc.text("Dated:", 17, fy + 22);
  doc.setFont("helvetica", "normal");
  doc.text(formatDMY(issuedDate), 34, fy + 22);
  doc.line(33, fy + 23.5, 80, fy + 23.5);

  doc.setFont("helvetica", "bold");
  doc.text("Signature", 122, fy);
  doc.line(145, fy + 1.5, pw - 17, fy + 1.5);

  doc.text("Designation", 122, fy + 22);
  doc.setFont("helvetica", "normal");
  doc.text(designation, 152, fy + 22);
  doc.line(149, fy + 23.5, pw - 17, fy + 23.5);

  const fileName = `character-cert-${cleanFileSlug(student?.admission || student?.name || student?.id)}.pdf`;
  if (save && typeof document !== "undefined") doc.save(fileName);
  return { fileName, blob: doc.output("blob"), doc };
}

/**
 * Generate official Mother Teresa Academy 22-field Transfer Certificate PDF (A4)
 */
export async function generateOfficialTransferCertificatePdf({
  db,
  student,
  classLabelText = "",
  certificate = null,
  hasPendingFees = false,
  attendanceStats = null,
  save = true,
}) {
  const [logoDataUrl, watermarkDataUrl] = await Promise.all([
    fetchAsDataUrl(ASSETS.crest),
    loadFadedWatermarkDataUrl(ASSETS.campus, 0.08),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();

  // Double black outer border
  doc.setDrawColor(18, 22, 28);
  doc.setLineWidth(1.0);
  doc.rect(7, 7, pw - 14, ph - 14);
  doc.setLineWidth(0.3);
  doc.rect(8.8, 8.8, pw - 17.6, ph - 17.6);

  // Subtle campus photo watermark
  if (watermarkDataUrl) {
    try {
      doc.addImage(watermarkDataUrl, "JPEG", 26, 118, pw - 52, 112);
    } catch {
      // skip
    }
  }

  // Top Affiliation & UDISE row (red)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(175, 32, 32);
  doc.text(`Affiliation No. :- ${SCHOOL.affiliationNo}`, 12, 14.5);
  doc.text(`Udise No. :- ${SCHOOL.udiseNo}`, pw - 12, 14.5, { align: "right" });

  // Academy circular logo
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, detectImageFormat(logoDataUrl), 12, 17, 25, 25);
    } catch {
      // skip
    }
  }

  // Header School Title & Address (colored to match official TC)
  const hx = 119;
  doc.setFont("times", "bold");
  doc.setFontSize(23.5);
  doc.setTextColor(196, 52, 62);
  doc.text(SCHOOL.name, hx, 25.8, { align: "center" });

  doc.setFont("times", "bold");
  doc.setFontSize(12);
  doc.setTextColor(26, 110, 66);
  doc.text(SCHOOL.addressLineAlt, hx, 32, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.8);
  doc.setTextColor(28, 56, 128);
  doc.text(`Mobile No. :- ${SCHOOL.phones}`, hx, 37.5, { align: "center" });

  doc.setFont("times", "bold");
  doc.setFontSize(11);
  doc.setTextColor(180, 42, 42);
  doc.text(SCHOOL.affiliationLine, hx, 42.8, { align: "center" });

  // Subtle dashed divider
  doc.setDrawColor(160, 170, 180);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(12, 45.8, pw - 12, 45.8);
  doc.setLineDashPattern([], 0);

  // Rounded green-tinted pill box for TRANSFER CERTIFICATE
  doc.setFillColor(230, 240, 224);
  doc.setDrawColor(110, 130, 110);
  doc.setLineWidth(0.35);
  doc.roundedRect(pw / 2 - 42, 48.2, 84, 9, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.setTextColor(180, 48, 42);
  doc.text("TRANSFER CERTIFICATE", pw / 2, 54.4, { align: "center" });

  // Meta row: School No, Book No, Sr No, Admission No
  const bookNo = certificate?.bookNo || "03";
  const srNo = certificate?.certificateNumber || certificate?.srNo || "—";
  const admissionNo = student?.admission || "—";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(18, 28, 38);
  doc.text(`School No. :- ${SCHOOL.schoolNo}`, 13, 64.2);
  doc.text(`Book No.:-  ${bookNo}`, 62, 64.2);
  doc.text(`Sr. No.:-  ${srNo}`, 106, 64.2);
  doc.text(`Admission No.:-  ${admissionNo}`, pw - 13, 64.2, { align: "right" });

  // 22 Official TC fields
  const issueDate = formatDMY(certificate?.issuedDate || today());
  const appDate = formatDMY(certificate?.requestedDate || certificate?.applicationDate || today());
  const struckOffDate = formatDMY(student?.leavingDate || certificate?.struckOffDate || today());
  const clsVal = classLabelText || classNameOnly(db, student?.classId, student?.className || "—");
  const subjectsVal = Array.isArray(student?.subjects)
    ? student.subjects.join(", ")
    : student?.subjects || "--------";
  const duesStatus = hasPendingFees ? "No" : "Yes";
  const totalMeetings = attendanceStats?.total ? String(attendanceStats.total) : "--------";
  const attendedDays = attendanceStats?.present != null
    ? String((attendanceStats.present || 0) + (attendanceStats.late || 0))
    : "--------";

  const rows = [
    ["1.", "Name of Pupil :", student?.name || "—"],
    ["2.", "Mother's Name :", getMotherName(student) || "—"],
    ["3.", "Father's Name :", getFatherName(student) || "—"],
    ["4.", "Nationality :", student?.nationality || "Indian"],
    ["5.", "Whether the pupil belongs to SC/ST/OBC Category :", student?.category || "—"],
    ["6.", "Date of Birth according to Admission Register (in figure) :", formatDMY(student?.dob) || "—"],
    ["7.", "Whether the student is failed :", certificate?.isFailed ? "Yes" : "No"],
    ["8.", "Subject Offered :", subjectsVal],
    ["9.", "Class in which Pupil Last Studied (in figure) :", clsVal],
    ["10.", "School / Board Annual Examination Last taken with Result :", certificate?.lastResult || "Passed"],
    ["11.", "Whether qualified for promotions to the next higher class :", certificate?.promoted === false ? "No" : "Yes"],
    ["12.", "Whether the Pupil has paid all the dues to the School :", duesStatus],
    ["13.", "Whether the Pupil was in receipt of any fees concession, If so the\nnature of such concession :", certificate?.concession || "No"],
    ["14.", "Whether the Pupil is NCC Cadet/Boy Scout/Girl Guide (give details) :", certificate?.nccDetails || "--------"],
    ["15.", "Date of which pupil's name was struck off from the rolls of the school :", struckOffDate],
    ["16.", "Reasons for leaving the school :", certificate?.reason || certificate?.purpose || "Parents Wish"],
    ["17.", "No. of Meetings till date :", totalMeetings],
    ["18.", "No. of School days the pupil has attended :", attendedDays],
    ["19.", "General Conduct :", certificate?.conduct || "Good"],
    ["20.", "Date of Application for Certificate :", appDate],
    ["21.", "Date of issue of Certificate :", issueDate],
    ["22.", "Any Other Remarks :", certificate?.remarks || "No"],
  ];

  let y = 73.5;
  const labelX = 14;
  const valStart = 138;
  const valEnd = pw - 13;
  const valCenter = (valStart + valEnd) / 2;

  doc.setFontSize(9.6);
  rows.forEach(([num, label, value]) => {
    const labelLines = label.split("\n");
    doc.setFont("helvetica", "normal");
    doc.setTextColor(22, 30, 40);
    doc.text(num, labelX, y);
    doc.text(labelLines[0], labelX + 7, y);
    if (labelLines[1]) {
      y += 4.3;
      doc.text(labelLines[1], labelX + 7, y);
    }

    doc.setFont("helvetica", "bold");
    doc.setTextColor(18, 28, 38);
    doc.text(String(value || "—").slice(0, 34), valCenter, y - 0.5, { align: "center" });
    doc.setDrawColor(95, 110, 125);
    doc.setLineWidth(0.28);
    doc.line(valStart, y + 0.8, valEnd, y + 0.8);

    y += 7.8;
  });

  // Footer signature row (3 columns)
  const fy = 266;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(24, 52, 96);
  doc.text("Prepared by", 34, fy, { align: "center" });
  doc.text("(Name and Designation)", 34, fy + 4.2, { align: "center" });

  doc.text("Checked by", pw / 2, fy, { align: "center" });
  doc.text("(Name and Designation)", pw / 2, fy + 4.2, { align: "center" });

  doc.text("Signature of Principal", pw - 36, fy, { align: "center" });
  doc.text("(With Date & School Seal)", pw - 36, fy + 4.2, { align: "center" });

  // Bottom red note
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(185, 28, 28);
  doc.text(
    "Note : - If this T.C. issued by the officiating / Incharge Principal invariable countersigned by the Manager",
    pw / 2,
    279,
    { align: "center" },
  );

  const fileName = `tc-${cleanFileSlug(student?.admission || student?.name || student?.id)}.pdf`;
  if (save && typeof document !== "undefined") doc.save(fileName);
  return { fileName, blob: doc.output("blob"), doc };
}
