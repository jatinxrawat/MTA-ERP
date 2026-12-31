/**
 * Normalizes a student mobile number into its canonical format.
 * Strips spaces, hyphens, parentheses, and optional leading +91/91 country code
 * for standard 10-digit Indian mobile numbers (starting 6–9).
 */
export function normalizeStudentMobile(raw) {
  const cleaned = String(raw || "").trim();
  if (!cleaned) return "";
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Normalizes a custom or auto-generated Student ID / username.
 * Lowercases, trims, and keeps letters, digits, dots, underscores, and hyphens.
 */
export function normalizeStudentUsername(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[^a-z0-9._-]/g, "");
}

/**
 * Generates the default Student ID (username):
 * First 3 characters of the student's first name in lowercase + father's mobile number.
 * Example: ("Kushal Sharma", "8077354100") => "kus8077354100"
 */
export function generateDefaultStudentId(name, fatherPhone) {
  const firstName = String(name || "")
    .trim()
    .split(/\s+/)[0]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const prefix = (firstName || "stu").slice(0, 3);
  const mobile = normalizeStudentMobile(fatherPhone);
  if (!mobile) return "";
  return `${prefix}${mobile}`;
}

export function isValidStudentMobile(value) {
  const digits = normalizeStudentMobile(value);
  if (!digits) return false;
  if (digits.length === 10) return /^[6-9]\d{9}$/.test(digits);
  return digits.length >= 7 && digits.length <= 15;
}

export function isValidStudentId(value) {
  const raw = String(value || "").trim();
  if (!raw) return false;
  if (/[a-zA-Z]/.test(raw)) {
    const normalized = normalizeStudentUsername(raw);
    return /^[a-z0-9][a-z0-9._-]{3,39}$/.test(normalized);
  }
  return isValidStudentMobile(raw);
}

/**
 * Generates deterministic internal authentication identifier for Firebase Email/Password auth
 * keyed by the unique Student ID (supports both legacy mobile IDs and new username IDs).
 */
export function studentIdToAuthEmail(studentId, domain = "students.mta.internal") {
  const raw = String(studentId || "").trim();
  if (!raw) throw Error("Student ID is required.");
  const normalized = /[a-zA-Z]/.test(raw)
    ? normalizeStudentUsername(raw)
    : normalizeStudentMobile(raw);
  if (!normalized) throw Error("Student ID is required.");
  return `${normalized}@${domain}`;
}
