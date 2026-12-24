"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  odooFinishContent,
  odooRouletteAnswer,
  odooRouletteSpin,
  odooRouletteStart,
  odooSignCertificate,
  odooSubmitActivity,
  type ActivityAnswers,
} from "@/lib/odoo";
import { getSession } from "@/lib/session";

const FINISH_ERRORS: Record<string, string> = {
  unauthorized: "Tu sesión expiró. Cierra sesión y vuelve a entrar.",
  not_found: "Este contenido ya no está disponible.",
  activities_pending: "Aprueba las actividades de este contenido para poder terminarlo.",
  unavailable: "No se pudo conectar con el servidor. Inténtalo de nuevo.",
};

/** Marca el contenido como terminado y refresca el curso. Devuelve el mensaje de error, si lo hay. */
export async function terminarContenido(contentId: number): Promise<string | null> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!Number.isInteger(contentId) || contentId <= 0) return FINISH_ERRORS.not_found;
  const result = await odooFinishContent(session.odooToken, contentId);
  if (!result.ok) return FINISH_ERRORS[result.error];
  refresh();
  return null;
}

const SUBMIT_ERRORS: Record<string, string> = {
  unauthorized: "Tu sesión expiró. Cierra sesión y vuelve a entrar.",
  not_found: "Esta actividad ya no está disponible.",
  invalid_data: "No se pudieron leer tus respuestas. Recarga la página e inténtalo de nuevo.",
  invalid_answers: "Revisa que cada respuesta tenga el mínimo de caracteres pedido y no supere el máximo.",
  unavailable: "No se pudo conectar con el servidor. Inténtalo de nuevo.",
};

function sanitizeAnswers(answers: unknown): ActivityAnswers | null {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return null;
  const clean: ActivityAnswers = {};
  for (const [key, value] of Object.entries(answers)) {
    if (!/^\d+$/.test(key)) continue;
    // Hasta 5001 caracteres para las respuestas escritas; Odoo valida el máximo de cada pregunta.
    if (typeof value === "string") clean[key] = value.slice(0, 5001);
    else if (typeof value === "boolean" || (typeof value === "number" && Number.isInteger(value))) clean[key] = value;
  }
  return clean;
}

export async function enviarActividad(activityId: number, answers: ActivityAnswers) {
  const session = await getSession();
  if (!session) redirect("/login");
  const clean = sanitizeAnswers(answers);
  if (!Number.isInteger(activityId) || activityId <= 0 || !clean) {
    return { ok: false as const, error: SUBMIT_ERRORS.invalid_data };
  }
  const result = await odooSubmitActivity(session.odooToken, activityId, clean);
  return result.ok ? result : { ok: false as const, error: SUBMIT_ERRORS[result.error] };
}

const ROULETTE_ERRORS: Record<string, string> = {
  unauthorized: "Tu sesión expiró. Cierra sesión y vuelve a entrar.",
  not_found: "Este juego ya no está disponible.",
  no_game: "La partida se reinició. Vuelve a empezar el viaje.",
  invalid_data: "No se pudo leer tu respuesta. Inténtalo de nuevo.",
  unavailable: "No se pudo conectar con el servidor. Inténtalo de nuevo.",
};

async function rouletteSession(activityId: number) {
  const session = await getSession();
  if (!session) redirect("/login");
  return Number.isInteger(activityId) && activityId > 0 ? session.odooToken : null;
}

/** Ruleta: empieza una partida nueva. */
export async function empezarRuleta(activityId: number) {
  const token = await rouletteSession(activityId);
  if (!token) return { ok: false as const, error: ROULETTE_ERRORS.not_found };
  const result = await odooRouletteStart(token, activityId);
  return result.ok ? result : { ok: false as const, error: ROULETTE_ERRORS[result.error] };
}

/** Ruleta: gira y trae el tema y la pregunta que eligió Odoo. */
export async function girarRuleta(activityId: number) {
  const token = await rouletteSession(activityId);
  if (!token) return { ok: false as const, error: ROULETTE_ERRORS.not_found };
  const result = await odooRouletteSpin(token, activityId);
  return result.ok ? result : { ok: false as const, error: ROULETTE_ERRORS[result.error] };
}

/** Ruleta: responde la pregunta actual (`null` = se terminó el tiempo). */
export async function responderRuleta(activityId: number, answer: string | null) {
  const token = await rouletteSession(activityId);
  if (!token) return { ok: false as const, error: ROULETTE_ERRORS.not_found };
  if (answer !== null && !["1", "2", "3"].includes(answer)) {
    return { ok: false as const, error: ROULETTE_ERRORS.invalid_data };
  }
  const result = await odooRouletteAnswer(token, activityId, answer);
  return result.ok ? result : { ok: false as const, error: ROULETTE_ERRORS[result.error] };
}

const SIGN_ERRORS: Record<string, string> = {
  unauthorized: "Tu sesión expiró. Cierra sesión y vuelve a entrar.",
  not_found: "No encontramos tu certificado de este curso.",
  already_signed: "El certificado ya está firmado.",
  invalid_signature: "No se pudo leer la firma. Vuelve a dibujarla.",
  unavailable: "No se pudo conectar con el servidor. Inténtalo de nuevo.",
};

const PNG_DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/;

/** Firma el certificado con la imagen dibujada (data URL PNG) y refresca el curso. */
export async function firmarCertificado(courseId: number, dataUrl: string): Promise<string | null> {
  const session = await getSession();
  if (!session) redirect("/login");
  const match = typeof dataUrl === "string" && dataUrl.length < 700_000 ? PNG_DATA_URL.exec(dataUrl) : null;
  if (!Number.isInteger(courseId) || courseId <= 0 || !match) return SIGN_ERRORS.invalid_signature;
  const result = await odooSignCertificate(session.odooToken, courseId, match[1]);
  if (!result.ok) return SIGN_ERRORS[result.error];
  refresh();
  return null;
}
