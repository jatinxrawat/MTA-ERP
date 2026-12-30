import { schema } from "./schoolSchema.js";

// Only public schema terms, grammar and generic school vocabulary leave the browser.
// Unknown phrases, numeric values and dates become local SQLite bind parameters.
const words = new Set(
  `a aaj aaya aaye about above absences absent absenteeism absentees according achieved across
action active actual actually additional adhik admission admissions advice after again
against age aged ages aggregate ahead all allocated allocation allot allotted almost along
already also always among amount an and annual annually another answer any anybody anyone
anything apart applications applied apply approved approximately april are arent around
arrears arrived as ascending ask assessments assign assigned assignments at attend attendance
attended attention august aur available average averages avg awaiting baaki bacche bacchon
bache bachhe back baki balance bank based basic basically bata bataiye batao be been before
behind being below best better between beyond bhi biggest biology birthday birthdays both
bottom boy boys break breakdown bring brings brought built by calculate called came can
cancelled cannot card cash casual categories category change changed chapters charged
chart chemistry cheque children chutti class classes classload classmate classmates classroom
classrooms classwise clearly coaching collect collected collecting collection collections
columns combined come comes coming compare compared comparison compensation completed
completion computer consecutive continuous continuously contributed correct cost costs
could count cover covered create critical current currently daily data date day days deadline
deadlines december decide decrease deduction deductions defaulters dekho delayed delays
department deposit descending describe details dete did didn't didnt difference dikhao
din display distinct distribution divided diye do does doesn don done dont dr draw dropped
due dues during each earlier early earn earned earning earnings earns effective eight
either employee employees end english enough enquiries enrolled enrollment enrollments
enrolment equal especially evaluate evaluated even events ever every everywhere exactly
exam examination examinations example exams except expected expense expenses explain extra
fail failed failing falling far february fee fees female few fewer figure figures filter
final financial find finished first five follow for form format four frequently friday
from full further gender generally generate generated get gets getting girl girls give
go goes going gone got grade grades graph greater gross group grouped h ha had hai hain
half handing handles handling happened happens has hasnt have haven't havent he hello
help hence her here hi high higher highest him hindi his history holiday holidays home
homework hours how hua hui i identify if immediate important in include including income
incomplete increase increment individual info information inr instead into irrespective
is isn it its itself jama january job jobs joined joining july june just jyada ka kab
kal kam kaun kaunse ke ki kis kiska kiski kitna kitne kitni ko kon kya lagging larger
largest last late lately latest least leave left lekar less let lets like list liye loan
long look lot low lower lowest maam madam made mahina mahine make making male many march
marked marking marks matched math mathematics maths maximum may maybe me mean median meeting
meetings mein members mid might milta milte milti mine minimum minus miss missed missing
mode monday monetary money month monthly months more most mr mrs ms much must my myself
nahi name named names near need needed neither net never new newer next nine no normal
normally not november now number numbers obtained october of often older oldest on once
one ones only open or order other otherwise ought our ours out outstanding over overall
overdue owe owed owes owing package padha paid paisa paise particular pass passed passing
past pay paying payment payments payroll pays payslip pending per percent percentage percentages
performance period person physics pichle planned please plus poor popular position positions
possible prepare present pretty previous previously probably produce profit progress projected
provide published question quickly quite raha rahe range rank ranked ranking rate rather
ratio really reason reasons received recent recently recommend recorded records reduced
registers regular reject rejected related remain remaining remind reminders remuneration
report required respective responsible result results return revenue review right roll
roughly rows rs running rupee rupees sab sabhi sabse said sal salaries salary same sanskrit
saturday say schedule scheduled school science score scorecard scored scores se second
section sections sectionwise see selected separately september session sessions seven
several share she should shouldn show shows sick side similar simple since single sir
six skipped smallest so social something soon sort sorted specific spend spending spent
split staff start started statistics status stayed still student students studentwise
subject subjects subjectwise submit submitted suddenly suggest sum summarise summarize
summary sunday syllabus table tak take taken takes taking tankha target tasks taught teach
teacher teachers teacherwise teaches teaching tell ten term test tests tha than thank
thanks that the their theirs them themselves then there these they thi third this those
three through thursday tie tied ties till time times timetable to today together tomorrow
too took top topic topics topper toppers total totals towards transfer trend tuesday twice
two type typical unassigned under unique unit unki unmarked unpaid unsubmitted until up
upcoming upi urgent us using usual usually value values versus view vs wage wages want
wants was we wednesday week weekly weeks well went were what whatever when where whereas
whether which who whose why wise with within without wont work working workload worse
worst would ye year yearly yesterday yet you youngest your yours yourself zero zyada अनुपस्थित
आज उपस्थित और कक्षा कल कितनी कितने की के कौन छात्र जमा थे दिखाओ फीस में शिक्षक सभी सूची
स्कूल है हैं`.split(/\s+/),
);
for (const [table, fields] of Object.entries(schema))
  for (const term of [table, ...fields])
    for (const w of term
      .replace(/([A-Z])/g, " $1")
      .toLowerCase()
      .split(" "))
      words.add(w);
const punctuation = new Set(["%", ">", "<", "=", ">=", "<=", "?", ","]);
const parameter = /^\$(?:text|person|num|date)\d{1,3}$/;
export function encodeQuestions(questions, privateWords = new Set()) {
  const values = {};
  const turns = questions.slice(-3).map((q) => {
    const tokens = [];
    const normalized = q
      .replace(/['’]s\b/gi, "")
      .replace(/n['’]t\b/gi, " not")
      .replace(/(\d),(?=\d{2,3}\b)/g, "$1")
      .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406));
    for (const raw of normalized.match(
      /\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}\/\d{4}|\d+(?:\.\d+)?|[\p{L}\p{M}]+|>=|<=|[%,<>=?]/gu,
    ) || []) {
      const w = raw.toLowerCase();
      if ((words.has(w) && !privateWords.has(w)) || punctuation.has(w)) {
        tokens.push(w);
        continue;
      }
      const type = privateWords.has(w)
        ? "person"
        : /^\d.*[/-]/.test(w)
          ? "date"
          : /^\d/.test(w)
            ? "num"
            : "text";
      const prev = tokens.at(-1);
      if (
        (type === "text" || type === "person") &&
        prev?.startsWith("$" + type)
      ) {
        values[prev] += " " + raw;
        continue;
      }
      const key = "$" + type + Object.keys(values).length;
      values[key] =
        type === "num"
          ? Number(raw)
          : type === "date" && raw.includes("/")
            ? raw
                .split("/")
                .reverse()
                .map((x) => x.padStart(2, "0"))
                .join("-")
            : raw;
      tokens.push(key);
    }
    return tokens;
  });
  // A punctuation-only message must not invalidate the next question.
  return {
    turns: turns.filter((t, i) => t.length || i === turns.length - 1),
    values,
  };
}
export function queryPrompt(body) {
  const { turns, tables } = body || {};
  if (
    !Array.isArray(turns) ||
    !turns.length ||
    turns.length > 3 ||
    !Array.isArray(tables) ||
    !tables.length ||
    tables.length > Object.keys(schema).length
  )
    return null;
  if (!tables.every((t) => typeof t === "string" && Object.hasOwn(schema, t)))
    return null;
  for (const turn of turns)
    if (
      !Array.isArray(turn) ||
      turn.length > 120 ||
      !turn.length ||
      !turn.every(
        (t) =>
          typeof t === "string" &&
          (words.has(t) || punctuation.has(t) || parameter.test(t)),
      )
    )
      return null;
  return [
    "You plan read-only SQLite queries for school staff. Respond in JSON {title:string,sql:string}. Only answer the LAST request, resolving follow-ups from earlier requests. Use the available schema below, no other tables or fields. If impossible, ambiguous or unsafe return empty sql and a short useful clarification as title. Never invent records or answers.",
    "Use a single SELECT or WITH ... SELECT, no semicolon or comment. Use explicit human-readable result column aliases, no internal IDs in output. Prefer counts for how many, and tables with names for lists and comparisons. Group and order as requested. Use joins on corresponding IDs, avoid double counting. Use COALESCE where appropriate. Status and names are case insensitive. Do not invent status filters. For text search use LIKE '%' || $text0 || '%'. Use the EXACT placeholders shown, unquoted: $numN numeric, $dateN ISO, $textN local private text. Never substitute literals for placeholders. $today is the local ISO date, use date($today,'-1 day') for yesterday. Use date and strftime for relative dates. Class names can include Class prefix, match trim(replace(lower(c.name),'class','')) = CAST($numN AS TEXT). Sections use classes.sectionName. Use classId=classes.id. Tables scoped to selected session.",
    "studentAttendance has only submitted registers, one row per mark. present=1 includes Late, mark is Present/Absent/Late. Count DISTINCT studentId per day. For attendance return a date and COUNT(DISTINCT classId) for coverage. Never treat missing marks as absent. staffAttendance.status is Present/Late/Half Day/Absent/On Leave. For fee totals use feePayments.status='Completed'. All monetary fields are already in INR. NEVER convert currencies or divide by 100. feeAccounts is one balance per student. Names are students.name and teachers.name. Only use known available columns. For a ranking include the measured value. Return no explanation or markdown.",
    "Use single_word aliases with underscores (AS Student_Name). Never place spaces in unquoted aliases. Use students.classId to associate payments with class via studentId. Include INR in currency aliases. For count of submitted daily attendance use HAVING COUNT(*)>0 to distinguish missing registers from zero.",
    "Salary means teacherSalarySettings.monthlySalaryINR joined to teachers.id via teacherId. For highest or lowest include each tied teacher name and salary. Use payrollRecords only when specifically asked for payroll history, gross or take-home pay. All monetary columns and output aliases end in INR. Do not apply any paise conversion. For an independent new request ignore prior conditions. Titles should describe the result, no SQL or parameter names.",
    "A $personN parameter is a local person name, possibly a first name. Match it with LIKE '%' || $personN || '%' on the relevant name column. Never echo parameter names in the title. $textN might be a private filter or an unknown word. Do not invent unrelated filters for unknown words. For ambiguous questions ask a concise clarification instead. Never carry earlier names or dates into a new unrelated request.",
    body.repair === true
      ? "Last attempt failed SQL validation. Simplify the joins, check every field and alias, use valid SQLite."
      : "",
    tables.map((t) => t + "(" + schema[t].join(",") + ")").join("\n"),
    "Questions in order: " + JSON.stringify(turns.map((t) => t.join(" "))),
  ].join("\n");
}
