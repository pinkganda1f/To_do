import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getTaskById } from "@/actions/tasks";
import FocusWorkspace from "@/components/FocusWorkspace";

async function FocusLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const task = await getTaskById(id);

  if (!task) {
    notFound();
  }

  return <FocusWorkspace task={task} />;
}

export default function FocusPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <Suspense
        fallback={
          <div className="p-10 text-center text-sm text-zinc-500">
            Loading focus timer...
          </div>
        }
      >
        <FocusLoader params={params} />
      </Suspense>
    </main>
  );
}