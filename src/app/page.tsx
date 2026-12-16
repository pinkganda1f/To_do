import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { getTasks } from "@/actions/tasks";
import TaskBoard from "@/components/TaskBoard";

async function TasksLoader() {
  const user = await getCurrentUser();
  if (!user) {
    return <TaskBoard initialTasks={[]} isGuest={true} />;
  }

  const tasks = await getTasks();
  return <TaskBoard initialTasks={tasks} isGuest={false} userName={user.name} />;
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <Suspense
        fallback={
          <div className="p-10 text-center text-sm text-zinc-500">
            Loading tasks...
          </div>
        }
      >
        <TasksLoader />
      </Suspense>
    </main>
  );
}