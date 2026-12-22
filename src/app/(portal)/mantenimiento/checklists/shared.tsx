import type { MaintenanceError } from "@/lib/odoo";

/** Misma clase que los campos de Vacaciones (aquella vive en un módulo de cliente). */
export const fieldClass =
  "mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-accent focus:ring-4 focus:ring-accent/15";

const STATE_CLASSES: Record<string, string> = {
  draft: "bg-surface-muted text-muted",
  audit: "bg-warning-soft text-ink",
  done: "bg-success-soft text-success",
  cancel: "bg-danger-soft text-danger",
};

export function ChecklistStateBadge({ state, label }: { state: string; label: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATE_CLASSES[state] ?? "bg-surface-muted text-muted"}`}>
      {label}
    </span>
  );
}

export function AuditBadge({ audited }: { audited: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
        audited ? "bg-accent-soft text-accent" : "border border-line text-muted"
      }`}
    >
      {audited ? "Auditado" : "No auditado"}
    </span>
  );
}

/** Mensaje cuando no se puede cargar el historial o un chequeo. */
export function checklistLoadError(error: MaintenanceError) {
  if (error === "forbidden") {
    return "Esta sección es solo para los Auditores de Checklist. Si deberías tener acceso, consulta con RR.HH.";
  }
  if (error === "unauthorized") return "Tu sesión expiró. Cierra sesión y vuelve a entrar.";
  return "No se pudieron cargar los chequeos. Vuelve a intentarlo en unos minutos.";
}
