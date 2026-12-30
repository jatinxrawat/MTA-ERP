// Only these predefined concepts can cross the network. Never forward user text.
const dictionary = {
  fees: /\b(fees?|dues?|dues|tuition|paisa|paise|payments?)\b|फीस|शुल्क|पैसे/i,
  late: /\b(late|behind|missed|delayed|overdue|defaulters?|unpaid|arrears)\b|देरी|पीछे/i,
  balance: /\b(balance|outstanding|remaining|baki|baaki)\b|बाकी|बकाया/i,
  topics:
    /\b(topics?|lessons?|chapters?|syllabus|curriculum|padhai)\b|पाठ्यक्रम|सिलेबस/i,
  teachers: /\b(teachers?|teaching|staff)\b|शिक्षक|टीचर/i,
  events:
    /\b(events?|calendar|holidays?|meetings?|ptm|functions?)\b|कार्यक्रम|छुट्टी/i,
  review: /\b(approvals?|approve|review|requests?)\b|मंजूरी|अनुमोदन/i,
  admissions:
    /\b(admissions?|enquir\w*|inquir\w*|applicants?|follow[ -]?ups?)\b|प्रवेश|एडमिशन/i,
  upcoming: /\b(coming|upcoming|next|scheduled|ahead)\b|आगामी/i,
  money: /\b(money|paying|paid|owe|owed|collection)\b/i,
  pending: /\b(pending|waiting|queue)\b|लंबित/i,
  schedule: /\b(schedule|deadlines?|targets?|progress)\b/i,
};
export function concepts(question) {
  return Object.keys(dictionary).filter((k) => dictionary[k].test(question));
}
export function localIntent(tags) {
  const has = (k) => tags.includes(k);
  if (has("fees"))
    return has("balance") && !has("late") ? "balance" : "overdue";
  if (has("topics") || (has("teachers") && has("late"))) return "syllabus";
  if (has("events")) return "events";
  if (has("admissions")) return "admissions";
  if (has("review")) return "approvals";
  return "";
}
