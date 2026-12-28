"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { AlertIcon, CheckIcon, ClipboardCheckIcon, SpinnerIcon } from "@/components/icons";
import type { ChecklistChanges, ChecklistDetail, ChecklistLine, ChecklistLineStatus } from "@/lib/odoo";
import { accionChecklist, type ChecklistActionResult } from "../../actions";
import { LocalDateTime } from "../../shared";
import { AuditBadge, ChecklistStateBadge, fieldClass } from "../shared";

type Draft = { status: ChecklistLineStatus; observations: string };
type Busy = "audit" | "save" | "complete";

const STATUS_OPTIONS: { value: ChecklistLineStatus; label: string; on: string }[] = [
  { value: "ok", label: "OK", on: "border-transparent bg-success-soft text-success" },
  { value: "not_ok", label: "Con Obs.", on: "border-transparent bg-danger-soft text-danger" },
  { value: "na", label: "No Aplica", on: "border-transparent bg-surface-muted text-ink" },
];

const STATUS_LABEL: Record<ChecklistLineStatus, string> = {
  ok: "OK",
  not_ok: "Con Observaciones",
  na: "No Aplica",
  no: "No Revisado",
};

const STATUS_TEXT: Record<ChecklistLineStatus, string> = {
  ok: "text-success",
  not_ok: "text-danger",
  na: "text-muted",
  no: "text-muted",
};

function draftsOf(data: ChecklistDetail) {
  return Object.fromEntries(
    data.lines.map((line) => [line.id, { status: line.status, observations: line.observations }]),
  ) as Record<number, Draft>;
}

/** Solo lo que cambió respecto de lo guardado en Odoo, o `null` si no hay cambios. */
function changesOf(data: ChecklistDetail, drafts: Record<number, Draft>, notes: string): ChecklistChanges | null {
  const lines: NonNullable<ChecklistChanges["lines"]> = [];
  for (const line of data.lines) {
    const draft = drafts[line.id];
    if (!draft) continue;
    const change: (typeof lines)[number] = { id: line.id };
    if (draft.status !== line.status) change.status = draft.status;
    if (draft.observations !== line.observations) change.observations = draft.observations;
    if (Object.keys(change).length > 1) lines.push(change);
  }
  const changes: ChecklistChanges = {};
  if (lines.length) changes.lines = lines;
  if (notes !== data.notes) changes.notes = notes;
  return Object.keys(changes).length ? changes : null;
}

export function ChecklistAudit({ initial }: { initial: ChecklistDetail }) {
  const [data, setData] = useState(initial);
  const [drafts, setDrafts] = useState(() => draftsOf(initial));
  const [notes, setNotes] = useState(initial.notes);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [pending, startTransition] = useTransition();

  const editable = data.editable;
  const changes = editable ? changesOf(data, drafts, notes) : null;
  const dirty = changes !== null;
  // El resultado de Auditar se muestra arriba, junto al botón: la lista de ítems es larga y abajo no se ve.
  const [justStarted, setJustStarted] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  function reset(next: ChecklistDetail) {
    setData(next);
    setDrafts(draftsOf(next));
    setNotes(next.notes);
  }

  function run(key: Busy, action: () => Promise<ChecklistActionResult>, ok: string) {
    setError(null);
    setSuccess(null);
    setBusy(key);
    setJustStarted(key === "audit");
    startTransition(async () => {
      const result = await action();
      setBusy(null);
      if (result.ok) {
        reset(result.data);
        setSuccess(ok);
      } else {
        setError(result.error);
      }
    });
  }

  function update(lineId: number, patch: Partial<Draft>) {
    setSuccess(null);
    setDrafts((current) => ({ ...current, [lineId]: { ...current[lineId], ...patch } }));
  }

  function audit() {
    if (!window.confirm("¿Pasar el chequeo a En Auditoría? Se guarda una copia del original y podrás corregir los ítems.")) {
      return;
    }
    run("audit", () => accionChecklist(data.id, "audit"), "El chequeo pasó a En Auditoría.");
  }

  function save() {
    if (!changes) return;
    run("save", () => accionChecklist(data.id, "save", changes), "Cambios guardados.");
  }

  function complete() {
    if (!window.confirm("¿Completar la auditoría? El chequeo queda Auditado a tu nombre y ya no se podrá modificar.")) {
      return;
    }
    run("complete", () => accionChecklist(data.id, "complete", changes ?? {}), "Auditoría completada.");
  }

  const pendingItems = Object.values(drafts).filter((draft) => draft.status === "no").length;

  const notice = (error || success) && (
    <>
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <p className="whitespace-pre-line">{error}</p>
        </div>
      )}
      {success && !error && (
        <p role="status" className="rounded-xl bg-success-soft px-4 py-3 text-sm text-success">
          {success}
        </p>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{data.name}</h1>
          <ChecklistStateBadge state={data.state} label={data.state_label} />
          <AuditBadge audited={data.audit_state === "audited"} />
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Fecha y hora" value={<LocalDateTime iso={data.date} />} />
          <Field label="Tipo" value={data.type_label} />
          <Field label="Ubicación" value={data.location} />
          <Field label="Vehículo" value={data.vehicle} />
          <Field label="Acoplado con" value={data.vehicle2} />
          <Field label="Odómetro" value={data.odometer ? `${data.odometer.toLocaleString("es-AR")} km` : ""} />
          <Field label="Empleado" value={data.driver} />
          <Field label="Recibe de" value={data.received_from} />
          <Field label="Entrega a" value={data.delivered_to} />
          <Field label="Plantilla" value={data.template} />
          <Field label="Obs. del chequeo original" value={String(data.observation_count)} />
          <Field
            label="Auditado por"
            value={data.audited_by && (
              <>
                {data.audited_by}
                {data.audit_date && (
                  <span className="text-muted">
                    {" · "}
                    <LocalDateTime iso={data.audit_date} />
                  </span>
                )}
              </>
            )}
          />
        </dl>
      </section>

      {data.can_audit && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5">
          <p className="min-w-0 text-sm text-muted">
            {data.audit_state === "audited"
              ? "Ya fue auditado. Si hace falta, puedes volver a auditarlo: se guarda una copia de cómo está ahora."
              : "Para auditarlo, pásalo a En Auditoría: se guarda una copia del chequeo original y podrás corregir los ítems."}
          </p>
          <button
            type="button"
            onClick={audit}
            disabled={pending}
            className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-white transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "audit" ? <SpinnerIcon className="size-4 animate-spin" /> : <ClipboardCheckIcon className="size-4" />}
            Auditar
          </button>
        </section>
      )}

      {(!editable || justStarted) && notice}

      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Ítems</h2>
          <span className="text-xs text-muted">
            {data.lines.length} {data.lines.length === 1 ? "ítem" : "ítems"}
            {editable && pendingItems > 0 && ` · ${pendingItems} sin revisar`}
          </span>
        </div>
        {!editable && (
          <p className="mt-2 text-xs text-muted">
            {data.state === "audit" ? "" : `El chequeo está ${data.state_label.toLowerCase()}: solo se puede consultar.`}
          </p>
        )}
        {data.lines.length === 0 ? (
          <p className="mt-2 text-sm text-muted">El chequeo no tiene ítems.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {data.lines.map((line) => (
              <LineRow
                key={line.id}
                line={line}
                draft={drafts[line.id] ?? { status: line.status, observations: line.observations }}
                editable={editable}
                disabled={pending}
                onChange={(patch) => update(line.id, patch)}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Notas</h2>
        {editable ? (
          <textarea
            value={notes}
            onChange={(event) => {
              setSuccess(null);
              setNotes(event.target.value);
            }}
            rows={3}
            maxLength={5000}
            placeholder="Notas de la auditoría."
            className={`${fieldClass} h-auto py-2`}
          />
        ) : (
          <p className="mt-2 whitespace-pre-line text-sm text-ink">{data.notes || <span className="text-muted">Sin notas.</span>}</p>
        )}
      </section>

      {editable && !justStarted && notice}

      {editable && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={save}
            disabled={pending || !dirty}
            className="flex h-10 items-center justify-center gap-2 rounded-xl border border-line px-5 text-sm font-medium text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "save" && <SpinnerIcon className="size-4 animate-spin" />}
            {busy === "save" ? "Guardando…" : "Guardar"}
          </button>
          <button
            type="button"
            onClick={complete}
            disabled={pending}
            className="flex h-10 items-center justify-center gap-2 rounded-xl bg-success px-5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "complete" ? <SpinnerIcon className="size-4 animate-spin" /> : <CheckIcon className="size-4" />}
            Completar auditoría
          </button>
          {dirty && <span className="text-xs text-muted sm:ml-1">Tienes cambios sin guardar.</span>}
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-ink">{value || "—"}</dd>
    </div>
  );
}

function LineRow({
  line,
  draft,
  editable,
  disabled,
  onChange,
}: {
  line: ChecklistLine;
  draft: Draft;
  editable: boolean;
  disabled: boolean;
  onChange: (patch: Partial<Draft>) => void;
}) {
  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0 text-sm font-semibold text-ink">
          <span className="mr-1.5 tabular-nums text-muted">{line.number}.</span>
          {line.code || "Ítem sin código"}
        </span>
        {!editable && <span className={`text-xs font-medium ${STATUS_TEXT[line.status]}`}>{STATUS_LABEL[line.status]}</span>}
      </div>
      {editable ? (
        <div className="mt-3 grid gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((option) => {
              const on = draft.status === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={on}
                  disabled={disabled}
                  onClick={() => onChange({ status: on ? "no" : option.value })}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    on ? option.on : "border-line text-muted hover:bg-surface-muted hover:text-ink"
                  }`}
                >
                  {on && <CheckIcon className="size-4" />}
                  {option.label}
                </button>
              );
            })}
          </div>
          <label className="min-w-0">
            <span className="sr-only">Observaciones</span>
            <textarea
              value={draft.observations}
              disabled={disabled}
              onChange={(event) => onChange({ observations: event.target.value })}
              rows={1}
              maxLength={2000}
              placeholder={draft.status === "not_ok" ? "Observaciones (obligatorio si no tiene tareas)" : "Observaciones"}
              className={`${fieldClass} mt-0 h-auto min-h-9 py-2`}
            />
          </label>
        </div>
      ) : (
        line.observations && <p className="mt-2 whitespace-pre-line text-sm text-ink">{line.observations}</p>
      )}
      {(line.tasks.length > 0 || line.maintenance_order) && (
        <p className="mt-2 text-xs text-muted">
          {line.tasks.length > 0 && `Tareas: ${line.tasks.join(", ")}`}
          {line.tasks.length > 0 && line.maintenance_order && " · "}
          {line.maintenance_order && `Ficha: ${line.maintenance_order}`}
        </p>
      )}
    </li>
  );
}
