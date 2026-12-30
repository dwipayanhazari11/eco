<div align="center">

# ECO

**AI-assisted video meetings that turn conversations into assigned, trackable tasks.**

![React](https://img.shields.io/badge/React-19-2563EB?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-1D4ED8?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-3B82F6?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-0EA5E9?style=flat-square&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-F59E0B?style=flat-square&logo=firebase&logoColor=white)
![ZegoCloud](https://img.shields.io/badge/ZegoCloud-UIKits_WebRTC-2563EB?style=flat-square)
![Gemini API](https://img.shields.io/badge/Gemini_API-Flash_Lite-1D4ED8?style=flat-square&logo=googlegemini&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-Serverless_API-0F172A?style=flat-square&logo=vercel&logoColor=white)
![Nodemailer](https://img.shields.io/badge/Nodemailer-Gmail_SMTP-2563EB?style=flat-square)
[![Live Demo](https://img.shields.io/badge/Live_Demo-eco--nine--lac.vercel.app-2563EB?style=flat-square&logo=vercel&logoColor=white)](https://eco-nine-lac.vercel.app)

<br />

**[Live Demo](https://eco-nine-lac.vercel.app)** · [Screenshots](#screenshots) · [Architecture](#behind-the-scenes--system-architecture) · [Folder Structure](#project-folder-structure) · [Local Setup](#local-setup--vercel-deployment) · [Security](#security-highlights)

</div>

---

## Overview

**ECO** bridges the gap between live calls and completed follow-through. Instead of losing decisions in chat logs or scattered docs, every ECO room pairs a live WebRTC video call with a synchronized AI workspace that captures notes in real time, compiles structured action sheets with matched assignee emails and deadlines, dispatches HTML summary emails, and tracks due dates inside an interactive calendar.

---

## Demo Video


https://github.com/user-attachments/assets/b85b3c52-694c-4023-9f48-7219faf52a9f


---

## Screenshots

| Light Mode | Dark Mode |
| :---: | :---: |
| ![ECO Landing Page in crisp white and royal-blue Light Mode](docs/screenshots/landing-light.png) | ![ECO Landing Page in deep midnight-indigo Dark Mode](docs/screenshots/landing-dark.png) |
| ![ECO Dashboard with New Meeting launcher and invite join bar](docs/screenshots/dashboard-light.png) | ![ECO 70/30 split-screen Meeting Room with ZegoCloud video and AI Assistant](docs/screenshots/meeting-room.png) |
| ![ECO Calendar and Deadlines view with completed green cells in Light Mode](docs/screenshots/calendar-light.png) | ![ECO Calendar and Deadlines view with Day Agenda rail in Dark Mode](docs/screenshots/calendar-dark.png) |

---

## Key Features

- **70/30 Split-Screen Live Video Room (`/room/:roomId`)**
  - Embedded **ZegoCloud UIKits (`GroupCall`)** media stage with microphone, camera, screen-sharing, layout switching, and text chat on the left (`ZegoCallPane`), paired with a live **ECO AI Assistant** panel (`EcoAssistantPanel`) on the right.
  - Real-time Google Meet-style **Raise Hand** FIFO queue (`RaiseHandControls`) with Web Audio chime alerts, `Ctrl/Cmd+Alt+H` shortcut, host `Lower` / `Lower all` controls, and a non-disconnecting in-call **Calendar Popover** (`RoomCalendarPopover`), rendered via portals so video streams never remount.

- **Live Notes, Gemini Compilation & "Final Call" Task Sheet**
  - Browser `SpeechRecognition` / `webkitSpeechRecognition` continuous voice capture with interim preview alongside a manual note fallback synced to Firestore (`meetings/{roomId}.liveNotes`).
  - Host-triggered **Final Call** calls `/api/ai-assistant` with automatic Gemini model fallback (`gemini-3.5-flash-lite` -> `gemini-2.5-flash-lite` -> `gemini-flash-latest`), generating an executive summary and matching assigned deliverables + relative deadlines (`tomorrow 5 PM`, `Friday`, etc.) to room participants' emails.
  - Inline action-item spreadsheet supporting manual task creation (`+ Add Task`), row editing, completion toggling, and deletion.

- **Post-Call Summary Emails & 48h / 24h Deadline Knocks**
  - **Send Task Sheet Emails** (and auto-dispatch after Final Call) invokes `/api/send-summary` to email a formatted HTML summary and action-item table via Nodemailer + Gmail SMTP to every unique participant and assignee.
  - Scheduled `/api/cron-knocks` endpoint scans active/completed meetings and sends polite **48-Hour** and urgent **24-Hour Final** deadline reminder emails while automatically **skipping tasks marked as done**.

- **Interactive Calendar & Deadlines (`/calendar`)**
  - Month grid with `All` / `Meetings` / `Deadlines` segmented pill filters, real-time keyword search (`SearchExpand`), color-coded sky meeting pills and amber/emerald deadline markers, plus a fixed-height desktop **Day Agenda** panel with internal scrolling.
  - **Mark as Done** persists task completion (`completed`, `completedAt`, `completedBy`) to Firestore, highlights completed deadlines and all-done dates in emerald green, stops further deadline knocks, and provides 1-click **Add to Google Calendar** and `.ics` downloads.

- **White-and-Blue Light Mode + Midnight Dark Mode**
  - Theme-persisted Light (`#FFFFFF` / `#F8FBFF` + `#1D4ED8` / `#2563EB`) and Dark (`#060711` + `#6D5EF5`) experiences switched via an elastic squash-and-stretch toggle (`ThemeToggle`) with zero initial-paint flash (`index.html`).
  - Subtle theme-aware downward text shadows, custom theme-matched `@1x`/`@2x` PNG cursors (`public/cursors/`), and GPU-composited `translate3d` magnetic pull on the primary **Get started** and **New meeting** CTAs (`MagneticButton` + `useMagnetic`).

---

## Behind the Scenes — System Architecture

```mermaid
flowchart TB
    subgraph Client["React + Vite Frontend (Browser)"]
        Landing["Landing Page (/)"]
        Dashboard["Dashboard (/dashboard)"]
        Room["Meeting Room 70/30 (/room/:roomId)"]
        Calendar["Calendar & Deadlines (/calendar)"]
    end

    subgraph Firebase["Firebase Platform"]
        Auth["Firebase Auth\n(Google OAuth + ID Tokens)"]
        Firestore["Cloud Firestore\n(hardened firestore.rules)"]
    end

    subgraph API["Vercel Serverless API (/api)"]
        ZegoApi["POST /api/zego-token\n(Node crypto token04)"]
        AiApi["POST /api/ai-assistant\n(Gemini compilation)"]
        SummaryApi["POST /api/send-summary\n(HTML summary & tasks)"]
        CronApi["GET/POST /api/cron-knocks\n(CRON_SECRET guarded)"]
    end

    subgraph External["External Services"]
        ZegoCloud["ZegoCloud UIKits WebRTC"]
        Gemini["Google Gemini API"]
        SMTP["Nodemailer / Gmail SMTP"]
        Scheduler["Cron Scheduler"]
    end

    Landing -->|Sign in| Auth
    Dashboard -->|Create / join room| Firestore
    Calendar -->|Subscribe & Mark as Done| Firestore
    Room <-->|Real-time notes, tasks & raisedHands| Firestore
    Room -->|Mount GroupCall| ZegoCloud

    Room -->|Bearer ID Token| ZegoApi
    ZegoApi -->|Verify token & read room| Firebase
    ZegoApi -->|Signed token04| Room

    Room -->|Bearer ID Token| AiApi
    AiApi -->|Verify host/participant| Firebase
    AiApi -->|Generate summary & JSON tasks| Gemini

    Room -->|Bearer ID Token| SummaryApi
    SummaryApi -->|Send HTML emails| SMTP
    SummaryApi -->|Record delivery status| Firestore

    Scheduler -->|Bearer CRON_SECRET| CronApi
    CronApi -->|Query pending tasks, skip completed| Firestore
    CronApi -->|Send 48h / 24h knock emails| SMTP
```

### End-to-End Request Flow

1. **Authenticate (`/` -> `/dashboard`):** Users sign in with Google via Firebase Auth; `ProtectedRoute` preserves intended `/room/:roomId` or `/calendar` deep links across login.
2. **Join Room & Mint Video Token (`/room/:roomId`):** Entering a room syncs the user into `meetings/{roomId}.participants`, while `ZegoCallPane` sends the user's Firebase ID token to `POST /api/zego-token` to receive a short-lived server-signed `token04` for ZegoCloud `GroupCall`.
3. **Capture Notes & Raised Hands:** Browser `SpeechRecognition` (or manual input) appends live notes directly to `meetings/{roomId}.liveNotes`, and `RaiseHandControls` syncs the FIFO queue under `meetings/{roomId}/raisedHands/{uid}`.
4. **Final Call AI Compilation:** When the host clicks **Final Call**, `/api/ai-assistant` verifies the Firebase ID token + room authorization via `firebase-admin`, sends notes + participant directory to Gemini, and saves the compiled executive summary and deadline-normalized `tasks` array to Firestore.
5. **Email Summary Dispatch:** Immediately after Final Call (or on manual click), `/api/send-summary` sends a styled HTML summary and action-item table via Gmail SMTP and writes `summaryEmailSent` and `emailDeliveries` from the server using `firebase-admin`.
6. **Calendar Mark as Done & Smart Cron Reminders:** On `/calendar`, hosts and invited assignees can toggle **Mark as Done** on action items, turning pills/cells emerald green in Firestore; `/api/cron-knocks` checks due windows (`24h–48h` and `<24h`) and skips any completed task.

---

## Project Folder Structure

```text
eco-prod/
├── api/                         # Vercel Serverless Functions (also served locally in vite dev)
│   ├── _lib/
│   │   ├── firebaseServer.ts    # firebase-admin init, ID-token verification, room auth helpers
│   │   └── mailer.ts            # Nodemailer Gmail SMTP transporter & HTTP JSON helpers
│   ├── ai-assistant.ts          # Gemini model fallback chain (Final Call summary + tasks)
│   ├── cron-knocks.ts           # CRON_SECRET-protected 48h/24h reminder dispatcher
│   ├── send-summary.ts          # Authenticated post-call HTML summary & task sheet mailer
│   └── zego-token.ts            # Server-side ZegoCloud AES-CBC token04 generator
├── docs/
│   └── screenshots/             # README screenshot gallery assets
├── public/
│   ├── brand/                   # SVG brand marks & light/dark adaptive favicon (eco-icon.svg)
│   └── cursors/                 # Transparent @1x/@2x theme cursors (light blue & dark purple)
├── src/
│   ├── components/
│   │   ├── motion/              # PillGlideTabs, ProgressButton, SearchExpand, Skeleton primitives
│   │   ├── EcoAssistantPanel.tsx # Right 30% AI Notes, Action Items table & Final Call controls
│   │   ├── EcoLogo.tsx          # Inline SVG brand lockup adapting to Light/Dark theme
│   │   ├── MagneticButton.tsx   # Proximity hover magnetic CTA wrapper
│   │   ├── PastMeetingDialog.tsx # Archived summary/tasks/delivery inspection dialog component
│   │   ├── ProtectedRoute.tsx   # Auth guard with branded frosted skeleton handoff
│   │   ├── RaiseHandControls.tsx # Real-time Firestore raise-hand queue, chime & host controls
│   │   ├── RippleHalo.tsx       # Layered concentric stadium-pill halo framing hero CTAs
│   │   ├── RoomCalendarPopover.tsx # Non-disconnecting in-call calendar & follow-up scheduler
│   │   ├── ThemeToggle.tsx      # Elastic squash-and-stretch Light/Dark switch
│   │   └── ZegoCallPane.tsx     # Memoized ZegoCloud GroupCall pane (never remounts on UI state)
│   ├── context/
│   │   ├── AuthContext.tsx      # Firebase Auth state, Google popup sign-in & logout
│   │   └── ThemeContext.tsx     # Persistent light/dark class controller
│   ├── hooks/
│   │   └── useMagnetic.ts       # GPU translate3d lerp + spring release hook (reduced-motion safe)
│   ├── lib/
│   │   ├── calendar.ts          # Google Calendar URL builder & RFC 5545 .ics file generator
│   │   ├── firebase.ts          # Client Firebase app, Auth Google provider & Firestore instance
│   │   ├── gemini.ts            # Authenticated /api/ai-assistant fetch helper
│   │   ├── roomUtils.ts         # Room ID generator & invite URL parser
│   │   └── sound.ts             # Subtle Web Audio 2-tone chime for raised hands
│   ├── pages/
│   │   ├── CalendarPage.tsx     # Monthly calendar grid, Day Agenda, Mark as Done & schedule modal
│   │   ├── DashboardPage.tsx    # Host new meeting / join room hub
│   │   ├── LandingPage.tsx      # Editorial hero, magnetic CTA, feature cards & Google login
│   │   └── MeetingRoomPage.tsx  # 70/30 live room layout, top bar & Firestore snapshot sync
│   ├── types/
│   │   └── meeting.ts           # Shared TypeScript interfaces for meetings, notes & tasks
│   ├── App.tsx                  # React Router routes (/, /dashboard, /calendar, /room/:roomId)
│   ├── index.css                # Tailwind v4 theme variables, aurora layers, text shadows & cursors
│   └── main.tsx                 # React entry point with ThemeProvider
├── .env.example                 # Safe environment variable template (zero real values)
├── .gitignore                   # Ignores .env*, adminsdk/service-account JSONs, keys & build artifacts
├── firestore.rules              # Least-privilege Cloud Firestore security rules
├── index.html                   # Google Fonts, anti-flash theme script & cursor preloads
├── package.json                 # Dependencies & Vite scripts (dev, build, preview)
├── tsconfig.json                # Strict TypeScript config covering src/ and api/
└── vite.config.ts               # Vite + React + Tailwind v4 + local /api/* dev middleware
```

---

## Security Highlights

- **Server-Side-Only Secrets:** `GEMINI_API_KEY`, `ZEGO_SERVER_SECRET`, `FIREBASE_SERVICE_ACCOUNT_JSON` / `FIREBASE_PRIVATE_KEY`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and `CRON_SECRET` live strictly on the server (no `VITE_` prefix on secrets, zero client `generateKitTokenForTest` calls).
- **Verified Firebase ID Tokens:** `/api/zego-token`, `/api/ai-assistant`, and `/api/send-summary` require `Authorization: Bearer <idToken>`, validate the token with `firebase-admin/auth`, and check caller authorization against the meeting document in Firestore before acting.
- **Hardened Firestore Security Rules (`firestore.rules`):** Every operation requires `request.auth != null`; host identity and creation metadata are immutable; attendee **Mark as Done** edits are restricted strictly to `tasks` without changing list membership; and delivery/knock audit fields (`summaryEmailSent`, `emailDeliveries`, `knockStatus`, `knockRequests`) can only be written by `firebase-admin`.
- **Authenticated Cron Trigger:** `/api/cron-knocks` rejects unauthenticated calls unless the caller supplies `CRON_SECRET` via `Authorization: Bearer <CRON_SECRET>` or `?secret=`.
- **Clean Git Hygiene:** `.gitignore` blocks `.env*`, service-account JSONs, `.pem`/`.key` files, and local build caches while shipping `.env.example` with placeholders only.

---

## Local Setup & Vercel Deployment

### Prerequisites

- **Node.js 20+** and **npm**
- A **Firebase** project (Authentication with **Google** sign-in enabled, Cloud Firestore database, Web App config, and a Firebase Admin Service Account)
- A **ZegoCloud** project (**AppID** and **ServerSecret** for UIKits / Token04)
- A **Google Gemini API** key
- A **Gmail** account with an **App Password** (for Nodemailer SMTP task sheets & deadline knocks)

### 1. Local Development

```bash
# Install dependencies
npm install

# Copy environment template to .env.local and fill in your credentials
cp .env.example .env.local

# Start Vite dev server (includes built-in local /api/* middleware at http://localhost:5173)
npm run dev

# Type-check and build production bundle
npm run build
```

> On Windows PowerShell, use `Copy-Item .env.example .env.local` to create `.env.local`.

### 2. Publish Firestore Rules

1. Open **Firebase Console -> Firestore Database -> Rules**.
2. Paste the contents of [`firestore.rules`](firestore.rules) and click **Publish** (or deploy via `firebase deploy --only firestore:rules`).

### 3. Deploy to Vercel

1. Push the repository to GitHub and import it into **Vercel** (Framework Preset: **Vite**; `api/*.ts` routes deploy automatically as serverless functions).
2. Add all variables from [`.env.example`](.env.example) under **Vercel Project -> Settings -> Environment Variables**:
   - **Client (`VITE_*`):** `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_ZEGO_APP_ID`
   - **Server Secrets:** `GEMINI_API_KEY`, `ZEGO_APP_ID`, `ZEGO_SERVER_SECRET`, `FIREBASE_SERVICE_ACCOUNT_JSON` (or `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`), `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `CRON_SECRET`
3. Trigger a redeploy so the client Vite build embeds the `VITE_*` variables.
4. In **Firebase Console -> Authentication -> Settings -> Authorized domains**, add your Vercel deployment domain (for example, `your-app.vercel.app`) so Google Sign-In popups work in production.
5. Configure a scheduler (Vercel Cron or external cron runner) to hit `GET /api/cron-knocks` periodically with header `Authorization: Bearer <CRON_SECRET>`.
