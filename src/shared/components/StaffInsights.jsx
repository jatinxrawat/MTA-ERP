import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquareText, ChevronRight, Send, ArrowUpRight } from "lucide-react";
import { computeOutstandingSummary } from "../services/clerkFeeService.js";
import { insights } from "../services/staffInsights.js";
import { schoolQuery, schoolAnswer } from "../services/schoolQuestions.js";
import { concepts, localIntent } from "../services/staffIntent.js";
import { askSchool } from "../services/schoolChat.js";
import { salaryLookup } from "../services/salaryLookup.js";
import SchoolAnswer from "./SchoolAnswer.jsx";
import { today, displayDate } from "../utils/dates.js";
import "./staffInsights.css";

function Report({ group, admin }) {
  const [filter, setFilter] = useState("");
  if (!group)
    return (
      <p>
        I couldn’t match that question to an available report. Try asking “How
        many students were present yesterday?” or “How much did we collect in
        fees today?”
      </p>
    );
  const rows = group.rows.filter((row) =>
    row.join(" ").toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const viewHref =
    group.id === "admissions"
      ? admin
        ? "/admin/admission-enquiries"
        : "/clerk/admissions"
      : "";
  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 6,
        }}
      >
        <strong>
          {group.label} · {group.rows.length} {group.total}
        </strong>
        {viewHref && (
          <Link
            to={viewHref}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 12,
              fontWeight: 600,
              padding: "4px 10px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: "var(--card)",
              textDecoration: "none",
            }}
          >
            View enquiries <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        )}
      </div>
      {group.rows.length > 0 && (
        <input
          type="search"
          aria-label="Filter report"
          placeholder="Filter results by name or text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {rows.length ? (
        <ul>
          {rows.map(([name, value], i) => (
            <li key={i}>
              {viewHref ? (
                <Link
                  to={viewHref}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    width: "100%",
                    color: "inherit",
                    textDecoration: "none",
                  }}
                >
                  <span>{name}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <b>{value}</b>
                    <ArrowUpRight size={12} aria-hidden="true" />
                  </span>
                </Link>
              ) : (
                <>
                  <span>{name}</span>
                  <b>{value}</b>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>No matching records.</p>
      )}
    </div>
  );
}
export default function StaffInsights({
  db,
  sessionId,
  admin = false,
  can,
  feeSummary,
  pending,
}) {
  const date = today();
  const fees = useMemo(
    () => (admin ? computeOutstandingSummary(db, { sessionId }) : feeSummary),
    [admin, db, sessionId, feeSummary],
  );
  const groups = useMemo(
    () => insights({ db, sessionId, admin, can, fees, pending, date }),
    [db, sessionId, admin, can, fees, pending, date],
  );
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const answers = useMemo(
    () =>
      history.map(
        ({ plan }) =>
          plan && schoolAnswer(plan, { db, sessionId, admin, can, date }),
      ),
    [history, db, sessionId, admin, can, date],
  );
  const add = (question, id, plan, result) =>
    setHistory((old) => [{ question, id, plan, result }, ...old.slice(0, 4)]);
  async function ask(e) {
    e.preventDefault();
    const question = query.trim();
    if (!question || busy) return;
    setQuery("");

    let unavailable;
    if (import.meta.env.PROD || import.meta.env.VITE_STAFF_ONLY === "true") {
      setBusy(true);
      try {
        const previous = history
          .slice(0, 2)
          .reverse()
          .map((h) => h.question);
        const result = await askSchool([...previous, question], {
          db,
          sessionId,
          admin,
          can,
          fees,
        });
        const fallback =
          !result.rows?.length && salaryLookup(question, { db, admin, can });
        add(question, "", null, fallback || result);
        return;
      } catch (error) {
        unavailable =
          {
            query:
              "I couldn't verify the calculation. Try specifying a class, metric or date range.",
            auth: "I couldn't verify staff access. Sign in again to refresh your session.",
            input: "Please rephrase the question in a shorter sentence.",
            quota:
              "The Muse Models request limit was reached. Try again later.",
            setup: "Chat isn't configured on this deployment.",
            timeout: "The request timed out. Please try again.",
          }[error.message] ||
          "The chat service couldn't complete this request. Please try again.";
      } finally {
        setBusy(false);
      }
    }
    const salary = salaryLookup(question, { db, admin, can });
    if (salary) return add(question, "", null, salary);
    const plan = schoolQuery(question, today(), history[0]?.plan);
    const id = plan ? "" : localIntent(concepts(question));
    if (unavailable && !plan && !groups.some((g) => g.id === id))
      return add(question, "", null, { title: unavailable });
    add(question, id, plan);
  }
  const isMuseModels =
    import.meta.env.PROD || import.meta.env.VITE_STAFF_ONLY === "true";

  return (
    <section className="staff-insights" aria-label="Smart Muse">
      <header>
        <span className="si-icon" aria-hidden="true">
          <MessageSquareText size={16} />
        </span>
        <strong>Smart Muse</strong>
        <small>
          {displayDate(date)} · {isMuseModels ? "Muse Models" : "Local reports"}
        </small>
      </header>
      <div className="si-list">
        {groups.map((g) => (
          <button
            type="button"
            key={g.id}
            className={g.alert ? "is-alert" : ""}
            onClick={() => add(g.label, g.id)}
          >
            <b className={g.alert ? "si-attention" : ""}>{g.rows.length}</b>
            <span>{g.label}</span>
            {g.total ? <strong>{g.total}</strong> : null}
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        ))}
      </div>
      <form onSubmit={ask}>
        <input
          aria-label="Ask about school reports"
          maxLength={440}
          placeholder="Ask about your school records…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button disabled={busy || !query.trim()}>
          {busy ? "Checking…" : "Ask"}
          <Send size={14} aria-hidden="true" />
        </button>
      </form>
      {history.length > 0 && (
        <div className="si-chat" aria-live="polite">
          <div className="si-chat-head">
            <span>Recent</span>
            <button type="button" onClick={() => setHistory([])}>
              Clear
            </button>
          </div>
          {history.map(({ question, id, plan, result }, i) => (
            <article key={history.length + "-" + i + question}>
              <p>{question}</p>

              {result ? (
                <SchoolAnswer result={result} admin={admin} can={can} />
              ) : plan ? (
                <div>{answers[i]}</div>
              ) : (
                <Report key={id} group={groups.find((g) => g.id === id)} admin={admin} />
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
