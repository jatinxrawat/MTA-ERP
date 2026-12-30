import { useState } from "react";
import { permittedTables } from "../services/schoolSchema.js";
function heading(s) {
  return s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (v) => v.toUpperCase());
}
function cell(v, column = "") {
  if (typeof v === "number" && /inr|rupees/i.test(column))
    return v.toLocaleString("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  return v == null
    ? "—"
    : typeof v === "number"
      ? v.toLocaleString("en-IN", { maximumFractionDigits: 3 })
      : String(v);
}
export default function SchoolAnswer({ result, admin, can }) {
  const [filter, setFilter] = useState("");
  const { columns, rows, title, sources, more } = result;
  const allowed = permittedTables(admin, can);
  if (!rows) return <div>{title}</div>;
  if (!sources.every((t) => allowed.includes(t)))
    return <div>Access to this result has changed.</div>;
  const single = rows.length === 1 && columns.length === 1;
  const visible = filter
    ? rows.filter((row) =>
        row.some((v) =>
          cell(v).toLowerCase().includes(filter.trim().toLowerCase()),
        ),
      )
    : rows;
  return (
    <div className="si-answer">
      <strong>{title}</strong>
      {!rows.length ? (
        <div>No matching records in the selected session.</div>
      ) : single ? (
        <div className="si-value">{cell(rows[0][0], columns[0])}</div>
      ) : (
        <>
          {rows.length > 8 && (
            <input
              type="search"
              placeholder="Filter these results"
              aria-label="Filter answer"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          <div className="si-scroll">
            <table>
              <thead>
                <tr>
                  {columns.map((c, i) => (
                    <th key={i}>{heading(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row, i) => (
                  <tr key={i}>
                    {row.map((v, j) => (
                      <td key={j}>{cell(v, columns[j])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {more && (
            <small>
              Showing the first 200 rows. Narrow the question to see more.
            </small>
          )}
        </>
      )}
      {sources.includes("studentAttendance") && (
        <small>
          Only submitted marks count. Late arrivals count as present. Missing
          registers can make totals incomplete.
        </small>
      )}
    </div>
  );
}
