# Staff dashboard and school chat

## Using the assistant

Run `npm run dev:staff` and sign in at http://127.0.0.1:5174/admin/login or http://127.0.0.1:5174/clerk/login. Look for **Gemini chat**. Ask a question, then refine it with a follow-up. For example, ask “Rank classes by fees collected this month” followed by “Show the top three only”. Use Clear chat to reset context. The five latest questions and results stay in component memory while the dashboard is open. Ask again for updated figures.

Each question uses the current question and up to two earlier questions. The browser replaces numbers, dates, known name words and unfamiliar words with placeholders. Only permitted table names, a controlled vocabulary and placeholders reach the planner. It receives no database rows, results or bound values. Keep confidential details out of chat. Unfamiliar phrasing and names that overlap with ordinary vocabulary can affect interpretation.

Gemini proposes a read-only SQLite query. A dedicated browser worker runs it on selected columns from the signed-in workspace. Staff see the results without SQL or source labels. All chat currency columns are in rupees. Only fee fields stored in paise are converted. The query uses the selected academic session where records carry a session ID. Shared directory records may have no session. The query engine supports joins, dates, calculations, rankings and grouping. Results are limited to 200 rows and 24 columns. A failed query or transient service error may trigger one additional request. Local salary lookups and rankings remain available when the service is down. Verify important figures against the ERP records before acting on them. Generated calculations can be wrong, and missing registers can affect attendance totals.

The projection in src/shared/services/schoolSchema.js defines searchable fields and clerk permissions. Authentication material, private messages, contact details, uploaded files and internal logs are excluded. Gemini cannot write to the ERP. Dashboard alert buttons stay local. The normal shared ERP and offline fallback support limited local reports.

## Configuration

Use a separate adult staff deployment. Only active admins and clerks may access the planner. The school must reserve these roles for adults. Keep the student-facing deployment in normal mode. Check [Google's terms](https://ai.google.dev/gemini-api/terms) before rollout.

| Variable | Value |
| --- | --- |
| VITE_STAFF_ONLY | true at build and runtime on the separate deployment. The staff preview sets this automatically. Keep it out of shared .env.local. |
| VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_API_KEY | Existing Firebase client configuration, also available at runtime to verify the caller |
| GEMINI_API_KEY | Server-only replacement key in .env.local or Vercel. Never prefix a secret with VITE_. |

Configure the same public Firebase client settings and authorized domains needed for staff sign-in. The planner checks the Firebase account and reads the caller's role and status with their own token. Other ERP operations may require FIREBASE_SERVICE_ACCOUNT.

Run `npm test` for offline checks. Before production rollout, verify with authenticated admin and restricted clerk accounts, and confirm denied access for non-staff.
