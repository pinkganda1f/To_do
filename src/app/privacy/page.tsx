import Link from "next/link";

export const metadata = {
  title: "Privacy Policy | FocusToDo",
  description: "How FocusToDo handles account and task data.",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-canvas px-4 py-12 text-ink">
      <div className="mx-auto max-w-2xl rounded-2xl border border-line bg-card p-6 sm:p-8">
        <Link
          href="/"
          className="text-sm text-accent hover:text-accent-hover transition-colors"
        >
          ← Back to FocusToDo
        </Link>

        <h1 className="mt-4 text-2xl font-semibold">Privacy Policy</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Last updated: December 22, 2026
        </p>

        <div className="mt-6 space-y-5 text-sm leading-6 text-ink-muted">
          <section>
            <h2 className="font-medium text-ink">1. What We Collect</h2>
            <p className="mt-1">
              In Guest Mode, your tasks and focus sessions stay only in your
              browser&apos;s local storage and are not sent to our servers. When
              you create an account or sign in with Google, we store your name,
              email address, Google account ID (if using Google sign-in), a
              hashed password (if using password sign-in), and the tasks,
              subtasks, notes, and focus sessions you create.
            </p>
          </section>

          <section>
            <h2 className="font-medium text-ink">2. How We Use Your Data</h2>
            <p className="mt-1">
              Your data is used only to authenticate you and sync your tasks,
              focus timer logs, and productivity stats across devices. We do not
              sell your data, run third-party ads, or share your information
              with marketers.
            </p>
          </section>

          <section>
            <h2 className="font-medium text-ink">3. Cookies &amp; Security</h2>
            <p className="mt-1">
              FocusToDo uses strictly necessary HTTP-only cookies for signed-in
              sessions and temporary Google OAuth state/linking verification.
              Passwords are hashed with bcrypt, and session cookies are signed
              with HMAC-SHA256.
            </p>
          </section>

          <section>
            <h2 className="font-medium text-ink">4. Data Control</h2>
            <p className="mt-1">
              You can edit, export (CSV/Markdown), or delete your tasks and
              subtasks directly inside the app at any time.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
