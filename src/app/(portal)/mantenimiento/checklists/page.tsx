import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRightIcon, ChevronLeftIcon, SearchIcon } from "@/components/icons";
import { odooGetChecklists, type ChecklistFilters, type ChecklistSummary } from "@/lib/odoo";
import { getSession } from "@/lib/session";
import { PortalHeader, PortalHeaderSkeleton } from "../../portal-header";
import { AuditBadge, ChecklistStateBadge, checklistLoadError, fieldClass } from "./shared";
import { LocalDateTime } from "../shared";

export const metadata: Metadata = {
  title: "Historial de Chequeos · Portal del Empleado",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const STATES = [
  { value: "", label: "Todos" },
  { value: "done", label: "Completado" },
  { value: "audit", label: "En Auditoría" },
  { value: "draft", label: "Borrador" },
  { value: "cancel", label: "Cancelado" },
];

const AUDIT = [
  { value: "", label: "Todos" },
  { value: "not_audited", label: "No auditados" },
  { value: "audited", label: "Auditados" },
];

const TYPES = [
  { value: "", label: "Todos" },
  { value: "entrada", label: "Entrada" },
  { value: "salida", label: "Salida" },
  { value: "ubicacion", label: "Ubicación" },
];

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default function ChecklistsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<ChecklistsSkeleton />}>
      <ChecklistsView searchParams={searchParams} />
    </Suspense>
  );
}

async function ChecklistsView({ searchParams }: { searchParams: SearchParams }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const filters: ChecklistFilters = {
    q: first(params.q).slice(0, 100),
    state: first(params.state),
    audit: first(params.audit),
    type: first(params.type),
    page: Math.max(Number.parseInt(first(params.page), 10) || 1, 1),
  };
  const result = await odooGetChecklists(session.odooToken, filters);

  return (
    <div className="min-h-screen">
      <PortalHeader session={session} />
      <main className="mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-6">
        <Link
          href="/mantenimiento"
          className="inline-flex w-fit items-center gap-1 text-sm font-medium text-muted transition hover:text-ink"
        >
          <ChevronLeftIcon className="size-4" />
          Mantenimiento
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Historial de Chequeos / Checklist</h1>
          <p className="mt-1 text-sm text-muted">
            Todos los chequeos realizados. Abre uno para revisarlo y auditarlo.
          </p>
        </div>

        <form method="get" className="grid gap-3 rounded-2xl border border-line bg-surface p-5 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] md:items-end">
          <label className="min-w-0">
            <span className="text-xs font-medium text-muted">Buscar</span>
            <input
              type="search"
              name="q"
              defaultValue={filters.q}
              placeholder="Vehículo, patente, empleado, ubicación o N°"
              className={fieldClass}
            />
          </label>
          <Select name="state" label="Estado" value={filters.state ?? ""} options={STATES} />
          <Select name="audit" label="Auditoría" value={filters.audit ?? ""} options={AUDIT} />
          <Select name="type" label="Tipo" value={filters.type ?? ""} options={TYPES} />
          <button
            type="submit"
            className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-white transition hover:bg-primary-hover"
          >
            <SearchIcon className="size-4" />
            Buscar
          </button>
        </form>

        {result.ok ? (
          <Results items={result.data.items} total={result.data.total} page={result.data.page} pageSize={result.data.page_size} filters={filters} />
        ) : (
          <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">{checklistLoadError(result.error)}</p>
        )}
      </main>
    </div>
  );
}

function Select({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="min-w-0">
      <span className="text-xs font-medium text-muted">{label}</span>
      <select name={name} defaultValue={value} className={fieldClass}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function pageHref(filters: ChecklistFilters, page: number) {
  const params = new URLSearchParams();
  for (const key of ["q", "state", "audit", "type"] as const) {
    if (filters[key]) params.set(key, String(filters[key]));
  }
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/mantenimiento/checklists${query ? `?${query}` : ""}`;
}

function Results({
  items,
  total,
  page,
  pageSize,
  filters,
}: {
  items: ChecklistSummary[];
  total: number;
  page: number;
  pageSize: number;
  filters: ChecklistFilters;
}) {
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">Chequeos</h2>
        <span className="text-xs text-muted">
          {total ? `${from}–${to} de ${total.toLocaleString("es-AR")}` : "Sin resultados"}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No hay chequeos que coincidan con la búsqueda.</p>
      ) : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <ChecklistCard key={item.id} item={item} />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-between gap-2 text-sm">
          {page > 1 ? (
            <Link href={pageHref(filters, page - 1)} className="rounded-xl border border-line px-3 py-1.5 text-ink hover:bg-surface-muted">
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted">
            Página {page} de {pages}
          </span>
          {page < pages ? (
            <Link href={pageHref(filters, page + 1)} className="rounded-xl border border-line px-3 py-1.5 text-ink hover:bg-surface-muted">
              Siguiente
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </section>
  );
}

function ChecklistCard({ item }: { item: ChecklistSummary }) {
  return (
    <li className="flex flex-col rounded-xl border border-line p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold text-ink">{item.name}</span>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          <ChecklistStateBadge state={item.state} label={item.state_label} />
          <AuditBadge audited={item.audit_state === "audited"} />
        </div>
      </div>
      <p className="mt-0.5 text-xs text-muted">
        {item.vehicle || "Sin vehículo"}
        {item.vehicle2 && ` · ${item.vehicle2}`}
      </p>
      <p className="mt-0.5 text-xs text-muted">
        {item.driver || "Sin empleado"}
        {item.type_label && ` · ${item.type_label}`}
        {item.location && ` · ${item.location}`}
      </p>
      <p className="mt-0.5 text-xs text-muted">
        <LocalDateTime iso={item.date} />
        {item.observation_count > 0 && (
          <span className="text-danger">
            {" · "}
            {item.observation_count} {item.observation_count === 1 ? "observación" : "observaciones"}
          </span>
        )}
      </p>
      <div className="mt-3 pt-1">
        <Link
          href={`/mantenimiento/checklists/${item.id}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-medium text-white transition hover:bg-primary-hover"
        >
          {item.state === "done" && item.audit_state !== "audited" ? "Abrir y auditar" : "Abrir"}
          <ArrowRightIcon className="size-4" />
        </Link>
      </div>
    </li>
  );
}

function ChecklistsSkeleton() {
  return (
    <div className="min-h-screen">
      <PortalHeaderSkeleton />
      <main className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="h-72 animate-pulse rounded-2xl border border-line bg-surface" />
      </main>
    </div>
  );
}
