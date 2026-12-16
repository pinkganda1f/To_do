# FocusTodo

A full-stack task manager and focus timer built with **Next.js 16**, **Prisma 7**, **PostgreSQL (Neon)**, and **Tailwind CSS**.

## Features

- **Smart Quick-Add**: Parse `!high`/`!med`/`!low`, `@project`, `#tag`, `today`, `tomorrow`, `in N days`, and `every day`/`every week` in the browser's local timezone.
- **Subtasks & Guardrails**: Parent tasks cannot be completed while subtasks remain open; incomplete subtasks can be pushed to the next day or split into standalone tasks.
- **Dedicated Focus Workspace (`/focus/[id]`)**: SVG circular progress ring, Timer, Pomodoro, Stopwatch, and 5-minute Break modes with drift-free `Date.now()` tracking and auto-saving notes.
- **Productivity Stats (`/stats`)**: Total focus time, completion rate, streak, 7-day focus chart, and project breakdown.
- **Authentication**: `bcryptjs` password hashing, HMAC-SHA256 HTTP-only session cookies, and Neon-backed rate limiting.

## Local Setup

1. Install dependencies:
   ```bash
   npm install