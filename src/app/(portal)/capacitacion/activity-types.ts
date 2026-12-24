import type { ActivityType } from "@/lib/odoo";

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  examen: "Examen",
  completar: "Completar la frase",
  imagen: "Elegir la imagen",
  verdadero_falso: "Verdadero o falso",
  ordenar: "Ordenar los pasos",
  relacionar: "Relacionar parejas",
  marcar_incorrectas: "Marcar las incorrectas",
  respuesta_escrita: "Respuesta escrita",
  ruleta: "Juego de la ruleta",
};

/** Mensajes por defecto del resultado cuando RRHH no cargó la devolución de la actividad. */
export const DEFAULT_PASSED_MESSAGE = "¡Muy bien!";
export const DEFAULT_FAILED_MESSAGE = "Revisá el contenido y volvé a intentarlo.";
