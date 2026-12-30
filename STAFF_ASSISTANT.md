# Staff dashboard and school chat

## Using the assistant

All four portals use https://mtaerp.vercel.app. Sign in at /admin/login or /clerk/login. Look for **Gemini chat**. Ask a question, then refine it with a follow-up. For example, ask “Rank classes by fees collected this month” followed by “Show the top three only”. Use Clear chat to reset context. The five latest questions and results stay in component memory while the dashboard is open. Ask again for updated figures.

Each question uses the current question and up to two earlier questions. The browser replaces numbers, dates, known name words and unfamiliar words with placeholders. Only permitted table names, a controlled vocabulary and placeholders reach the planner. It receives no database rows, results or bound values. Keep confidential details out of chat. Unfamiliar phrasing and names that overlap with ordinary vocabulary can affect interpretation.

Gemini proposes a read-only SQLite query. A dedicated browser worker runs it on selected columns from the signed-in workspace. Staff see the results without SQL or source labels. All chat currency columns are in rupees. Only fee fields stored in paise are converted. The query uses the selected academic session where records carry a session ID. Shared directory records may have no session. The query engine supports joins, dates, calculations, rankings and grouping. Results are limited to 200 rows and 24 columns. A failed query or transient service error may trigger one additional request. Local salary lookups and rankings remain available when the service is down. Verify important figures against the ERP records before acting on them. Generated calculations can be wrong, and missing registers can affect attendance totals.

The projection in src/shared/services/schoolSchema.js defines searchable fields and clerk permissions. Authentication material, private messages, contact details, uploaded files and internal logs are excluded. Gemini cannot write to the ERP. Dashboard alert buttons stay local. The normal shared ERP and offline fallback support limited local reports.

## Deployment

The main project serves all portals. Only the admin and clerk dashboards mount StaffInsights. The browser sends requests to the same-origin /api/staff-intent route. Vercel forwards just that route to an authenticated staff service. Its old login URLs redirect to the original ERP. No second sign-in is necessary. Do not enable the Gemini key on the student-facing build.

The service verifies the Firebase ID token, active role and clerk permissions. The school must reserve admin and clerk roles for adults. Review Google's Gemini API terms, including age and unpaid service restrictions. Technical isolation does not determine contractual eligibility.

The service project uses VITE_STAFF_ONLY=true, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_API_KEY and server-only GEMINI_API_KEY. Keep secrets outside Git. To update only the staff service run node scripts/package-staff-service.mjs, link the resulting temporary directory to the existing mta-erp-staff Vercel project and deploy that directory. Do not deploy the web application to that project. Changes to the planner or schema need coordinated releases.

Run npm run dev:staff to test the integrated ERP with its local API at http://127.0.0.1:5174. Run npm test for offline checks.
