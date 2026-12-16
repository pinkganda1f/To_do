import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getTaskById } from "@/actions/tasks";
import FocusWorkspace from "@/components/FocusWorkspace";

async function FocusContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();

  if (!user) {
    return <FocusWorkspace task={null} taskId={id} isGuest={true} />;
  }

  const task = await getTaskById(id);
  if (!task) {
    notFound();
  }

  return <FocusWorkspace task={task} taskId={id} isGuest={false} />;
}

export default function FocusPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
          Loading focus session...
        </div>
      }
    >
      <FocusContent params={params} />
    </Suspense>
  );
}