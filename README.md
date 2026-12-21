# FocusToDo

A full-stack, guest-first task manager, Pomodoro focus timer, and productivity analytics app built with **Next.js 16**, **TypeScript**, **Tailwind CSS v4**, **Prisma 7**, **PostgreSQL (Neon)**, and **Zustand**.

Use every feature immediately in **Guest Mode** (`localStorage`), or sign in to sync your tasks and focus history to PostgreSQL.

## Features

- **Guest-First Mode + Cloud Sync**: Start immediately without an account; automatically merges local tasks into PostgreSQL when you sign in or register.
- **Dark + Orange Design System**: Locked obsidian dark theme (`#0d0f17` canvas, `#161925` cards, `orange-500` accents) across `/`, `/focus/[id]`, `/stats`, and `/login`.
- **Smart Quick-Add**: Natural-language dates via `chrono-node` (`tomorrow`, `next friday`) plus `!high`/`!med`/`!low`, `@project`, `#tag`, `daily`/`weekly`, and duration (`45m`).
- **Multiple Views**: **List** (drag-and-drop via `@dnd-kit`), **Plan My Day** (capacity bar vs. available hours), **7-Day Calendar**, **Eisenhower Matrix**, and **Archive / Restore**.
- **Dedicated Focus Workspace (`/focus/[id]`)**: Drift-free `Date.now()` timer, Pomodoro 25/5 + 15m long break cycles, chime & browser notifications, full-screen mode, "Park a Thought" scratchpad, subtasks, and 400ms debounced notes.
- **Productivity Analytics (`/stats`)**: Focus Streak, 56-Day Focus Heatmap, 7-day bar chart, and Time per Project breakdown.
- **Power-User Tools**: `Ctrl+K` Command Palette, Bulk Select (with incomplete-subtask guard), 5-second Undo toasts, formula-safe CSV & Markdown export, `lz-string` compressed Share Links, and static-asset PWA caching.

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack, React 19)
- **Language**: TypeScript 5
- **Styling**: Tailwind CSS v4 + `lucide-react`
- **Client State**: Zustand (`persist`)
- **Validation**: Zod runtime schemas across all Server Actions
- **Database & ORM**: PostgreSQL (Neon) + Prisma 7 (`prisma7.config.ts`, `@prisma/adapter-pg`)
- **Auth**: `bcryptjs` + HMAC-SHA256 HTTP-only cookies + Neon-backed sliding-window rate limiting

## Prerequisites

- **Node.js** `20+` (tested with Node `22` and `25`)
- **npm** `10+`
- A **PostgreSQL** database (e.g., [Neon](https://neon.tech))

## Local Setup

1. **Clone the repository and enter the project directory:**
   ```bash
   git clone https://github.com/pinkganda1f/To_do.git
   cd To_do

```

2. **Install dependencies:**
```bash
npm install

```


3. **Configure environment variables:**
Copy `.env.example` to `.env` inside the project root and fill in your credentials:
```bash
cp .env.example .env

```


4. **Apply database migrations and generate the Prisma client:**
```bash
npx prisma migrate deploy && npx prisma generate

```


5. **Start the development server:**
```bash
npm run dev

```


Open [http://localhost:3000](http://localhost:3000).

## Verification & Scripts

```bash
# Lint
npm run lint

# Typecheck
npx tsc --noEmit

# Unit tests
npm test

# Production build
npm run build

# Open Prisma Studio (DB GUI)
npx prisma studio

```

## Deploying to Vercel

1. Import this repository in Vercel (leave **Root Directory** empty / repo root).
2. Add `DATABASE_URL` and `AUTH_SECRET` in **Project Settings → Environment Variables**.
3. Run database migrations against your production Postgres database before your first deploy (and after future schema changes):
```bash
npx prisma migrate deploy

```


4. Deploy (`package.json` includes `"postinstall": "prisma generate"`).

```

Then commit and push:

```bash
git add .gitignore README.md
git commit -m "Fix .gitignore newline and update README setup/deploy steps"
git push origin main

```
## Google OAuth (Optional locally, required for Google sign-in)

Add these variables to `.env` locally and to Vercel (**Settings -> Environment Variables**):

```env
GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your-client-secret"
APP_URL="http://localhost:3000"
```

In Google Cloud Console, publish the OAuth consent screen and register the exact authorized redirect URI:

- Local: `http://localhost:3000/api/auth/google/callback`
- Production: `https://<your-vercel-domain>/api/auth/google/callback`

`APP_URL` is required in production.
