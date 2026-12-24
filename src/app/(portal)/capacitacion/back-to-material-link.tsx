import Link from "next/link";
import type { ActivityDetail } from "@/lib/odoo";

/** Vuelve al curso con la clase de la actividad abierta. El examen final no tiene clase: vuelve al curso. */
export function BackToMaterialLink({ activity }: { activity: ActivityDetail }) {
  const course = `/capacitacion/${activity.course_id}`;
  return (
    <Link
      href={activity.content ? `${course}?clase=${activity.content.id}` : course}
      className="inline-flex h-10 items-center rounded-xl bg-primary px-5 text-sm font-medium text-white transition hover:bg-primary-hover"
    >
      {activity.content ? "Volver al material" : "Volver al curso"}
    </Link>
  );
}
