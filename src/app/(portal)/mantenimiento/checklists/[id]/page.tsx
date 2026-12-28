import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeftIcon } from "@/components/icons";
import { odooGetChecklist } from "@/lib/odoo";
import { getSession } from "@/lib/session";
import { PortalHeader, PortalHeaderSkeleton } from "../../../portal-header";
import { checklistLoadError } from "../shared";
import { ChecklistAudit } from "./checklist";

/** Tiempo máximo de las acciones de la página (guardar, cambiar de estado). */
export const maxDuration = 60;

export const metadata: Metadata = {
  title: "Chequeo · Portal del Empleado",
};

type Params = Promise<{ id: string }>;

export default function ChecklistPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<ChecklistSkeleton />}>
      <ChecklistView params={params} />
    </Suspense>
  );
}

async function ChecklistView({ params }: { params: Params }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const result = await odooGetChecklist(session.odooToken, id);
  if (!result.ok && result.error === "not_found") notFound();

  return (
    <div className="min-h-screen">
      <PortalHeader session={session} />
      <main className="mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-6">
        <Link
          href="/mantenimiento/checklists"
          className="inline-flex w-fit items-center gap-1 text-sm font-medium text-muted transition hover:text-ink"
        >
          <ChevronLeftIcon className="size-4" />
          Historial de Chequeos
        </Link>
        {result.ok ? (
          <ChecklistAudit initial={result.data} />
        ) : (
          <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">{checklistLoadError(result.error)}</p>
        )}
      </main>
    </div>
  );
}

function ChecklistSkeleton() {
  return (
    <div className="min-h-screen">
      <PortalHeaderSkeleton />
      <main className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="h-72 animate-pulse rounded-2xl border border-line bg-surface" />
      </main>
    </div>
  );
}
