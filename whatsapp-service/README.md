# MTA-ERP WhatsApp Automation Service

Personal WhatsApp QR-pairing service (powered by `@whiskeysockets/baileys`, same setup as **SwaadSevak**) so Admin / Clerk can connect their WhatsApp number without paid WhatsApp Business API charges and send automated fee-due reminders.

## Quick Start

From the project root (`MTA-ERP`):

```bash
cd whatsapp-service
npm install
npm start
```

Or from root after installing dependencies once:

```bash
npm run whatsapp:service
```

The service runs on `http://127.0.0.1:4050` by default.

## How It Works

1. Start `whatsapp-service`.
2. Open **Admin Portal → Settings** or **Clerk Portal → Preferences** (or **Outstanding Fees**).
3. Click **Generate Connection QR** and scan it from WhatsApp on the Admin/Clerk phone (`Linked Devices → Link a Device`).
4. Once connected, fee-due reminders follow the 5-day rule in `src/shared/services/feeReminderService.js`:
   - 1 day after due date (e.g., due **27 Feb** → first reminder **28 Feb**).
   - Every **5 days** after that until the parent pays the fee.
5. Messages are sent with a random **6–12 second** delay between recipients to reduce spam risk, and duplicate reminders for the same `(student, session, dueDate, date)` are skipped automatically.

## Environment Variables

Optional `.env` in `whatsapp-service/`:
- `WHATSAPP_SERVICE_PORT=4050`
- `ALLOWED_ORIGIN=http://localhost:5173`
- `WHATSAPP_API_KEY=` (optional shared secret for hosted deployments)

Optional `.env.local` in `MTA-ERP/` root:
- `VITE_WHATSAPP_SERVICE_URL=http://127.0.0.1:4050`

## Notes

- Session credentials are saved inside `whatsapp-service/storage/whatsapp_sessions/` (gitignored). Do not commit this folder.
- Because Baileys maintains a live WebSocket to WhatsApp Web, it requires a persistent Node.js process (your PC locally, or a small VPS/Railway/Render host for 24/7 cloud sending). It cannot run inside Vercel serverless functions directly.
- Baileys is an unofficial WhatsApp Web client; use responsibly and keep batch delays enabled to avoid number restrictions.
