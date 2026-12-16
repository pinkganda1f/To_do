import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { getStatsData } from "@/actions/tasks";
import StatsDashboard from "@/components/StatsDashboard";

async function StatsLoader() {
  const user = await getCurrentUser();
  if (!user) {
    return <StatsDashboard tasks={[]} sessions={[]} isGuest={true} />;
  }

  const { tasks, sessions } = await getStatsData();
  return <StatsDashboard tasks={tasks} sessions={sessions} isGuest={false} />;
}

export default function StatsPage() {
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <Suspense
        fallback={
          <div className="p-10 text-center text-sm text-zinc-500">
            Loading stats...
          </div>
        }
      >
        <StatsLoader />
      </Suspense>
    </main>
  );
}