import { unstable_rethrow } from "next/navigation";

export type OdooEmployee = {
  id: number;
  name: string;
  job_title: string;
  department: string;
  company: string;
  work_email: string;
  /** Responsable de Mantenimiento: ve la sección Mantenimiento (Fichas Mecánicas). */
  responsable_mantenimiento?: boolean;
  /** Auditor de Checklist (Portal): ve Mantenimiento con el Historial de Chequeos / Checklist. */
  auditor_checklist?: boolean;
};

export type LoginResult =
  | { ok: true; employee: OdooEmployee; token: string }
  | { ok: false; error: "invalid_credentials" | "unavailable" };

/** Registro de Horas Portal. Fechas ISO en UTC. */
export type AttendanceRecord = {
  id: number;
  start: string;
  end: string | null;
  task: { id: number; name: string } | null;
  comment: string;
};

/** Tarea que el empleado puede elegir: asignada a él (`mine`) o para todos. */
export type AttendanceTask = { id: number; name: string; mine: boolean };

export type Attendance = {
  open: AttendanceRecord | null;
  today: AttendanceRecord[];
  tasks: AttendanceTask[];
};

export type Birthday = { id: number; name: string; job_title: string; day: number; has_image: boolean };

/** Cumpleaños del mes: `date` es hoy (YYYY-MM-DD) según la zona horaria del empleado. */
export type Birthdays = { date: string; today: Birthday[]; month: Birthday[] };

export type ConceptRequestState = "solicitado" | "aprobado" | "rechazado";

export type ConceptRequest = {
  id: number;
  name: string;
  concept: string;
  date: string;
  quantity: number;
  note: string;
  state: ConceptRequestState;
};

/** Conceptos que se pueden solicitar y últimas solicitudes del empleado. */
export type ConceptRequests = { concepts: { id: number; name: string }[]; requests: ConceptRequest[] };

export type ConceptRequestError = "unauthorized" | "invalid_concept" | "invalid_quantity" | "invalid_data" | "unavailable";

export type NewConceptRequest = { concepto_id: number; fecha: string | null; cantidad: number; nota: string };

export type AttendanceError = "unauthorized" | "already_checked_in" | "not_checked_in" | "unavailable";

export type AttendanceResult =
  | { ok: true; attendance: Attendance }
  | { ok: false; error: AttendanceError; attendance?: Attendance };

export type Coords = { latitude: number; longitude: number } | null;

function odooUrl(path: string) {
  const base = process.env.ODOO_URL;
  if (!base) throw new Error("ODOO_URL no está definida");
  const url = new URL(path, base);
  if (process.env.ODOO_DB) url.searchParams.set("db", process.env.ODOO_DB);
  return url;
}

function odooHeaders(token?: string): HeadersInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.ODOO_PORTAL_API_KEY) headers["X-TMS-Portal-Key"] = process.env.ODOO_PORTAL_API_KEY;
  if (token) headers["X-TMS-Portal-Token"] = token;
  return headers;
}

async function odooFetch(path: string, init: RequestInit & { token?: string; timeoutMs?: number }) {
  const { token, timeoutMs = 10_000, ...rest } = init;
  const res = await fetch(odooUrl(path), {
    ...rest,
    headers: odooHeaders(token),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => null);
  return { res, data };
}

/** Valida las credenciales de la pestaña "TMS Portal" del empleado en Odoo. */
export async function odooPortalLogin(username: string, password: string): Promise<LoginResult> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    if (res.ok && data?.ok) return { ok: true, employee: data.employee, token: data.token };
    if (res.status === 401 && data?.error === "invalid_credentials") {
      return { ok: false, error: "invalid_credentials" };
    }
    console.error("[odoo] login: respuesta inesperada", res.status, data);
  } catch (error) {
    // Errores internos de Next (p. ej. fin del prerender) no se deben tragar.
    unstable_rethrow(error);
    console.error("[odoo] login: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

/** Canjea el ticket de autologin que genera Odoo (menú «Portal Empleado») por el token del empleado. */
export async function odooPortalSso(ticket: string): Promise<LoginResult> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/sso", {
      method: "POST",
      body: JSON.stringify({ ticket }),
    });
    if (res.ok && data?.ok) return { ok: true, employee: data.employee, token: data.token };
    if (res.status === 401 && data?.error === "invalid_ticket") {
      return { ok: false, error: "invalid_credentials" };
    }
    console.error("[odoo] sso: respuesta inesperada", res.status, data);
  } catch (error) {
    // Errores internos de Next (p. ej. fin del prerender) no se deben tragar.
    unstable_rethrow(error);
    console.error("[odoo] sso: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

async function attendanceRequest(path: string, token: string, init: RequestInit): Promise<AttendanceResult> {
  try {
    const { res, data } = await odooFetch(path, { ...init, token });
    if (res.ok && data?.ok) return { ok: true, attendance: data.attendance };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 409 && (data?.error === "already_checked_in" || data?.error === "not_checked_in")) {
      return { ok: false, error: data.error, attendance: data.attendance };
    }
    console.error("[odoo] asistencia: respuesta inesperada", path, res.status, data);
  } catch (error) {
    // Errores internos de Next (p. ej. fin del prerender) no se deben tragar.
    unstable_rethrow(error);
    console.error("[odoo] asistencia: no se pudo conectar", path, error);
  }
  return { ok: false, error: "unavailable" };
}

/** Fichada abierta y registros de hoy del empleado. */
export function odooGetAttendance(token: string) {
  return attendanceRequest("/tms/api/portal/attendance", token, { method: "GET" });
}

/** Registra la entrada o la salida en Horas Portal, con tarea y comentario opcionales. */
export function odooRegisterAttendance(
  token: string,
  kind: "check_in" | "check_out",
  coords: Coords,
  taskId: number | null,
  comment: string,
) {
  return attendanceRequest(`/tms/api/portal/attendance/${kind}`, token, {
    method: "POST",
    body: JSON.stringify({ ...coords, tarea_id: taskId, comentario: comment }),
  });
}

/** Cumpleaños de hoy y del resto del mes. */
export async function odooGetBirthdays(token: string): Promise<Birthdays | null> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/birthdays", { method: "GET", token });
    if (res.ok && data?.ok) return { date: data.date, today: data.today, month: data.month };
    console.error("[odoo] cumpleaños: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] cumpleaños: no se pudo conectar", error);
  }
  return null;
}

async function conceptRequest(
  token: string,
  init: RequestInit,
): Promise<{ ok: true; data: ConceptRequests } | { ok: false; error: ConceptRequestError }> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/concept_requests", { ...init, token });
    if (res.ok && data?.ok) return { ok: true, data: data.data };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 400 && ["invalid_concept", "invalid_quantity", "invalid_data"].includes(data?.error)) {
      return { ok: false, error: data.error };
    }
    console.error("[odoo] conceptos: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] conceptos: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

export function odooGetConceptRequests(token: string) {
  return conceptRequest(token, { method: "GET" });
}

export function odooCreateConceptRequest(token: string, request: NewConceptRequest) {
  return conceptRequest(token, { method: "POST", body: JSON.stringify(request) });
}

export type NewsItem = { id: number; name: string; date: string; text: string; has_image: boolean };

/** Últimas noticias publicadas (Tablón de anuncios). */
export async function odooGetNews(token: string): Promise<NewsItem[] | null> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/news", { method: "GET", token });
    if (res.ok && data?.ok) return data.news;
    console.error("[odoo] noticias: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] noticias: no se pudo conectar", error);
  }
  return null;
}

/** Archivo binario de Odoo (imágenes, PDF) pedido con el token del empleado, o null si no existe. */
export async function odooGetBinary(token: string, path: string, timeoutMs = 10_000): Promise<Response | null> {
  try {
    const res = await fetch(odooUrl(path), {
      headers: odooHeaders(token),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok ? res : null;
  } catch (error) {
    console.error("[odoo] binario: no se pudo conectar", path, error);
    return null;
  }
}

export type ChangePasswordError = "unauthorized" | "wrong_password" | "too_short" | "same_password" | "unavailable";

/** Cambia la contraseña del portal (pestaña TMS Portal del empleado). */
export async function odooChangePassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: true } | { ok: false; error: ChangePasswordError }> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/change_password", {
      method: "POST",
      token,
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    if (res.ok && data?.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 400 && ["wrong_password", "too_short", "same_password"].includes(data?.error)) {
      return { ok: false, error: data.error };
    }
    console.error("[odoo] cambio de contraseña: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] cambio de contraseña: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

/** Horas imputadas por día (clave YYYY-MM-DD) en un mes. */
export type AttendanceMonth = {
  month: string;
  today: string;
  days: Record<string, { hours: number; records: AttendanceRecord[] }>;
};

export async function odooGetAttendanceMonth(token: string, month?: string): Promise<AttendanceMonth | null> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/attendance/month${query}`, { method: "GET", token });
    if (res.ok && data?.ok) return { month: data.month, today: data.today, days: data.days };
    console.error("[odoo] calendario: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] calendario: no se pudo conectar", error);
  }
  return null;
}

export type Resource = { id: number; name: string; filename: string };

/** Recursos de la empresa visibles para el empleado (generales y asignados a él). */
export async function odooGetResources(token: string): Promise<Resource[] | null> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/resources", { method: "GET", token });
    if (res.ok && data?.ok) return data.resources;
    console.error("[odoo] recursos: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] recursos: no se pudo conectar", error);
  }
  return null;
}

export type CourseLink = { id: number; name: string; url: string };

export type ActivityType =
  | "examen"
  | "completar"
  | "imagen"
  | "verdadero_falso"
  | "ordenar"
  | "relacionar"
  | "marcar_incorrectas"
  | "respuesta_escrita"
  | "ruleta";

export type CourseActivity = { id: number; name: string; type: ActivityType; passed: boolean };

/** Contenido de una sección. Si está bloqueado (actividad anterior sin aprobar) solo trae el nombre. */
export type CourseContent = {
  id: number;
  name: string;
  description: string;
  locked: boolean;
  done: boolean;
  lines: CourseLink[];
  annexes: CourseLink[];
  activities: CourseActivity[];
};

export type CourseSection = { id: number; name: string; description: string; contents: CourseContent[] };

export type Course = {
  id: number;
  name: string;
  description: string;
  career: { id: number; name: string; has_image: boolean };
  /** Imagen del curso o, si no tiene, la de su carrera. */
  has_image: boolean;
  section_count: number;
  content_count: number;
  /** Contenidos terminados: al aprobar todas sus actividades o, si no tienen, con el botón. */
  done_count: number;
};

/** Examen final: se habilita (`available`) al terminar todos los contenidos del curso. */
export type FinalExam = {
  id: number;
  name: string;
  min_score: number;
  question_count: number;
  available: boolean;
  passed: boolean;
};

/** Certificado emitido al aprobar el examen final; se descarga con la firma del empleado y del profesor. */
export type Certificate = {
  number: string;
  date: string;
  score: number;
  signed: boolean;
  teacher_signed: boolean;
  downloadable: boolean;
};

export type CourseDetail = Course & {
  sections: CourseSection[];
  final_exam: FinalExam | null;
  certificate: Certificate | null;
};

/** Cursos visibles para el empleado: los de sus carreras y aquellos en los que está inscrito. */
export async function odooGetCourses(token: string): Promise<Course[] | null> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/courses", { method: "GET", token });
    if (res.ok && data?.ok) return data.courses;
    console.error("[odoo] cursos: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] cursos: no se pudo conectar", error);
  }
  return null;
}

/** Curso con sus secciones y contenidos, o `"not_found"` si el empleado no tiene acceso. */
export async function odooGetCourse(token: string, id: number): Promise<CourseDetail | "not_found" | null> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/courses/${id}`, { method: "GET", token });
    if (res.ok && data?.ok) return data.course;
    if (res.status === 404) return "not_found";
    console.error("[odoo] curso: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] curso: no se pudo conectar", error);
  }
  return null;
}

export type ContentFinishError = "unauthorized" | "not_found" | "activities_pending" | "unavailable";

/** Marca un contenido como terminado; Odoo lo rechaza si tiene actividades sin aprobar. */
export async function odooFinishContent(
  token: string,
  contentId: number,
): Promise<{ ok: true } | { ok: false; error: ContentFinishError }> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/contents/${contentId}/finish`, { method: "POST", token });
    if (res.ok && data?.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 404) return { ok: false, error: "not_found" };
    if (res.status === 409) return { ok: false, error: "activities_pending" };
    console.error("[odoo] terminar contenido: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] terminar contenido: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

/**
 * Actividad para realizar. `questions` trae el enunciado (y las 3 opciones si es examen);
 * en "ordenar" vienen mezcladas y en "relacionar" `pairs` son las parejas mezcladas.
 * En "marcar_incorrectas" cada pregunta es una imagen (sin texto), en orden mezclado.
 * En "respuesta_escrita" cada pregunta es abierta: `min_chars`/`max_chars` limitan el largo del texto y
 * `written_answers` trae lo que el empleado ya respondió (si aprobó), por id de pregunta.
 */
export type ActivityDetail = {
  id: number;
  name: string;
  type: ActivityType;
  instructions: string;
  min_score: number;
  passed: boolean;
  /** Examen final del curso (no pertenece a un contenido). */
  final: boolean;
  content: { id: number; name: string } | null;
  course_id: number;
  questions: { id: number; text: string; options: string[]; min_chars: number; max_chars: number }[];
  pairs: { id: number; text: string }[];
  written_answers: Record<string, string>;
  /** Solo en "ruleta": reglas y temas del juego (las preguntas llegan una por una al girar). */
  game: RouletteGame | null;
};

/** Íconos que RRHH elige para cada tema de la ruleta. */
export type RouletteIcon =
  | "gota"
  | "sol"
  | "ojo"
  | "neumatico"
  | "prohibido"
  | "volante"
  | "celular"
  | "reloj"
  | "luna"
  | "alerta"
  | "cono"
  | "escudo";

/** Tema de la ruleta: un sector de la rueda y una insignia para ganar. `color` es "#RRGGBB". */
export type RouletteTheme = { id: number; name: string; color: string; icon: RouletteIcon };

export type RouletteGame = { title: string; intro: string; lives: number; seconds: number; themes: RouletteTheme[] };

/** Giro de la ruleta: tema elegido por Odoo y su pregunta (sin la respuesta correcta). */
export type RouletteSpin = {
  theme_id: number;
  question: { id: number; text: string; options: string[] };
  seconds_left: number;
};

/** Corrección de una jugada; `result` llega cuando la partida terminó (ganó todas las insignias o perdió las vidas). */
export type RoulettePlay = {
  correct: boolean;
  timeout: boolean;
  correct_option: string;
  feedback: string;
  lives: number;
  won: number[];
  finished: "won" | "lost" | null;
  result?: { score: number; passed: boolean; min_score: number; message: string; allow_retry: boolean };
};

export type RouletteError = "unauthorized" | "not_found" | "no_game" | "invalid_data" | "unavailable";

type RouletteResponse<K extends string, T> = ({ ok: true } & Record<K, T>) | { ok: false; error: RouletteError };

async function odooRoulette<K extends string, T>(
  token: string,
  activityId: number,
  action: "start" | "spin" | "answer",
  key: K,
  body?: unknown,
): Promise<RouletteResponse<K, T>> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/activities/${activityId}/game/${action}`, {
      method: "POST",
      token,
      body: JSON.stringify(body ?? {}),
    });
    if (res.ok && data?.ok) return { ok: true, [key]: data[key] } as RouletteResponse<K, T>;
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 404) return { ok: false, error: "not_found" };
    if (res.status === 409) return { ok: false, error: "no_game" };
    if (res.status === 400) return { ok: false, error: "invalid_data" };
    console.error(`[odoo] ruleta ${action}: respuesta inesperada`, res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error(`[odoo] ruleta ${action}: no se pudo conectar`, error);
  }
  return { ok: false, error: "unavailable" };
}

/** Empieza una partida nueva (descarta la anterior sin terminar). */
export const odooRouletteStart = (token: string, activityId: number) =>
  odooRoulette<"state", { lives: number; won: number[] }>(token, activityId, "start", "state");

/** Gira la ruleta; si había una pregunta sin responder, Odoo devuelve la misma con el tiempo que le queda. */
export const odooRouletteSpin = (token: string, activityId: number) =>
  odooRoulette<"spin", RouletteSpin>(token, activityId, "spin", "spin");

/** Responde la pregunta actual: opción "1"-"3", o `null` si se terminó el tiempo. */
export const odooRouletteAnswer = (token: string, activityId: number, answer: string | null) =>
  odooRoulette<"play", RoulettePlay>(token, activityId, "answer", "play", { answer });

/**
 * Respuestas por id de pregunta: opción "1"-"3", texto, verdadero/falso, posición (ordenar), id de pareja
 * o, en "marcar_incorrectas", si la imagen quedó marcada.
 */
export type ActivityAnswers = Record<string, string | number | boolean>;

/**
 * Corrección de un envío. `message` es la devolución general (vacía si RRHH no la cargó) y `feedback` la
 * devolución de las preguntas acertadas (solo las que tienen texto); de las erradas nunca llega la respuesta.
 */
export type ActivityResult = {
  score: number;
  passed: boolean;
  min_score: number;
  results: Record<string, boolean>;
  message: string;
  allow_retry: boolean;
  feedback: Record<string, string>;
};

export type ActivitySubmitError = "unauthorized" | "not_found" | "invalid_data" | "invalid_answers" | "unavailable";

export async function odooGetActivity(token: string, id: number): Promise<ActivityDetail | "not_found" | null> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/activities/${id}`, { method: "GET", token });
    if (res.ok && data?.ok) return data.activity;
    if (res.status === 404) return "not_found";
    console.error("[odoo] actividad: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] actividad: no se pudo conectar", error);
  }
  return null;
}

/** Envía las respuestas; Odoo corrige, guarda el intento y dice qué preguntas se acertaron. */
export async function odooSubmitActivity(
  token: string,
  id: number,
  answers: ActivityAnswers,
): Promise<{ ok: true; result: ActivityResult } | { ok: false; error: ActivitySubmitError }> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/activities/${id}/submit`, {
      method: "POST",
      token,
      body: JSON.stringify({ answers }),
    });
    if (res.ok && data?.ok) return { ok: true, result: data.result };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 404) return { ok: false, error: "not_found" };
    if (res.status === 400) return { ok: false, error: data?.error === "invalid_answers" ? "invalid_answers" : "invalid_data" };
    console.error("[odoo] enviar actividad: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] enviar actividad: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

export type CertificateSignError = "unauthorized" | "not_found" | "already_signed" | "invalid_signature" | "unavailable";

/** Firma el certificado del curso con la firma dibujada en el portal (PNG en base64, sin el prefijo data:). */
export async function odooSignCertificate(
  token: string,
  courseId: number,
  signature: string,
): Promise<{ ok: true; certificate: Certificate } | { ok: false; error: CertificateSignError }> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/courses/${courseId}/certificate/sign`, {
      method: "POST",
      token,
      body: JSON.stringify({ signature }),
    });
    if (res.ok && data?.ok) return { ok: true, certificate: data.certificate };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 404) return { ok: false, error: "not_found" };
    if (res.status === 409) return { ok: false, error: "already_signed" };
    if (res.status === 400) return { ok: false, error: "invalid_signature" };
    console.error("[odoo] firmar certificado: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] firmar certificado: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

export type VerifiedCertificate = {
  number: string;
  employee: string;
  course: string;
  career: string;
  teacher: string;
  company: string;
  date: string;
  score: number;
};

/** Verificación pública del QR del certificado (no requiere sesión). */
export async function odooVerifyCertificate(code: string): Promise<VerifiedCertificate | "not_found" | null> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/certificates/${encodeURIComponent(code)}/verify`, {
      method: "GET",
    });
    if (res.ok && data?.ok) return data.certificate;
    if (res.status === 404) return "not_found";
    console.error("[odoo] verificar certificado: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] verificar certificado: no se pudo conectar", error);
  }
  return null;
}

export type VacationRequestState = "borrador" | "solicitado" | "aprobado" | "rechazado";

export type VacationRequest = {
  id: number;
  name: string;
  start: string;
  end: string;
  days: number;
  description: string;
  state: VacationRequestState;
};

/** Año de vacaciones del empleado: días que le corresponden, saldo del período anterior, tomados y los que restan. */
export type VacationPeriod = {
  id: number;
  year: number;
  entitled: number;
  previous: number;
  taken: number;
  remaining: number;
};

/** Días disponibles (suma de lo que resta en todos los años: lo no tomado se acumula), años y solicitudes. */
export type Vacations = { available: number; periods: VacationPeriod[]; requests: VacationRequest[] };

export type VacationRequestError = "unauthorized" | "invalid_dates" | "past_dates" | "overlap" | "unavailable";

export type NewVacationRequest = { fecha_desde: string; fecha_hasta: string; descripcion: string };

async function vacationRequest(
  token: string,
  init: RequestInit,
): Promise<{ ok: true; data: Vacations } | { ok: false; error: VacationRequestError }> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/vacations", { ...init, token });
    if (res.ok && data?.ok) return { ok: true, data: data.data };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if ((res.status === 400 || res.status === 409) && ["invalid_dates", "past_dates", "overlap"].includes(data?.error)) {
      return { ok: false, error: data.error };
    }
    console.error("[odoo] vacaciones: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] vacaciones: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

export function odooGetVacations(token: string) {
  return vacationRequest(token, { method: "GET" });
}

export function odooCreateVacationRequest(token: string, request: NewVacationRequest) {
  return vacationRequest(token, { method: "POST", body: JSON.stringify(request) });
}

export type AbsenceRequestState = VacationRequestState;

export type AbsenceRequest = {
  id: number;
  name: string;
  type: string;
  start: string;
  end: string;
  days: number;
  description: string;
  /** Nombres de los archivos adjuntos. */
  attachments: string[];
  state: AbsenceRequestState;
};

/** Tipos de ausencia (conceptos marcados como Ausencia en Odoo) y solicitudes del empleado. */
export type Absences = { types: { id: number; name: string }[]; requests: AbsenceRequest[] };

export type AbsenceRequestError =
  | "unauthorized"
  | "invalid_type"
  | "invalid_dates"
  | "invalid_attachment"
  | "overlap"
  | "unavailable";

/** Adjunto en base64 (PDF o imagen). */
export type AbsenceAttachment = { nombre: string; datos: string };

export type NewAbsenceRequest = {
  concepto_id: number;
  fecha_desde: string;
  fecha_hasta: string;
  descripcion: string;
  adjuntos: AbsenceAttachment[];
};

async function absenceRequest(
  token: string,
  init: RequestInit,
): Promise<{ ok: true; data: Absences } | { ok: false; error: AbsenceRequestError }> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/absences", { ...init, token });
    if (res.ok && data?.ok) return { ok: true, data: data.data };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (
      (res.status === 400 || res.status === 409) &&
      ["invalid_type", "invalid_dates", "invalid_attachment", "overlap"].includes(data?.error)
    ) {
      return { ok: false, error: data.error };
    }
    console.error("[odoo] ausencias: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] ausencias: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

export function odooGetAbsences(token: string) {
  return absenceRequest(token, { method: "GET" });
}

export function odooCreateAbsenceRequest(token: string, request: NewAbsenceRequest) {
  return absenceRequest(token, { method: "POST", body: JSON.stringify(request) });
}

export type TicketState = "nuevo" | "en_proceso" | "resuelto" | "cancelado";

/** Ticket del empleado a RRHH; `answer` es la respuesta que se carga en Odoo. */
export type Ticket = {
  id: number;
  name: string;
  title: string;
  description: string;
  answer: string;
  date: string;
  state: TicketState;
};

export type Tickets = { tickets: Ticket[] };

export type TicketError = "unauthorized" | "missing_title" | "unavailable";

export type NewTicket = { titulo: string; descripcion: string };

async function ticketRequest(
  token: string,
  init: RequestInit,
): Promise<{ ok: true; data: Tickets } | { ok: false; error: TicketError }> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/tickets", { ...init, token });
    if (res.ok && data?.ok) return { ok: true, data: data.data };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 400 && data?.error === "missing_title") return { ok: false, error: "missing_title" };
    console.error("[odoo] tickets: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] tickets: no se pudo conectar", error);
  }
  return { ok: false, error: "unavailable" };
}

export function odooGetTickets(token: string) {
  return ticketRequest(token, { method: "GET" });
}

export function odooCreateTicket(token: string, ticket: NewTicket) {
  return ticketRequest(token, { method: "POST", body: JSON.stringify(ticket) });
}

/** Datos del empleado con sesión (los mismos que devuelve el login). */
export async function odooGetMe(token: string): Promise<OdooEmployee | null> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/me", { method: "GET", token });
    if (res.ok && data?.ok) return data.employee;
    if (res.status !== 401) console.error("[odoo] me: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] me: no se pudo conectar", error);
  }
  return null;
}

/** Ficha Mecánica (resumen). Fechas ISO con zona horaria. */
export type MaintenanceOrder = {
  id: number;
  name: string;
  /** open, repair (activas) · finalized, audit, closed, rated (historial). */
  state: string;
  state_label: string;
  vehicle: string;
  license_plate: string;
  record_type: string;
  date_open: string | null;
  date_close: string | null;
  category: string;
  repair_types: string[];
  description: string;
  tasks_total: number;
  tasks_done: number;
  tasks_pending: number;
};

export type MaintenanceLine = {
  id: number;
  task: string;
  is_pending: boolean;
  is_done: boolean;
  employee_id: number | null;
  employee_name: string;
  start: string | null;
  end: string | null;
  hours: number;
};

export type MaintenanceOrderDetail = MaintenanceOrder & {
  odometer: number;
  driver: string;
  notes: string;
  productos_cargados: boolean;
  /** Alguna tarea se realizó hace menos días que su Tiempo de Control. */
  control_warning: boolean;
  /** Abierta o En Reparación: se puede trabajar desde el portal. */
  editable: boolean;
  can_repair: boolean;
  can_finalize: boolean;
  lines: MaintenanceLine[];
  /** Empleados asignables a las tareas (vacío si la ficha no es editable). */
  employees: { id: number; name: string }[];
};

/**
 * Pantalla Mantenimiento. Fichas donde el empleado es Responsable: activas (Abierta / En Reparación) e historial
 * (`can_fichas`). `can_checklists`: es Auditor de Checklist. `checklist_url`: link para realizar un checklist.
 */
export type Maintenance = {
  active: MaintenanceOrder[];
  history: MaintenanceOrder[];
  can_fichas?: boolean;
  can_checklists?: boolean;
  checklist_url?: string;
};

/** Cambios de una tarea: solo se envían las claves modificadas. */
export type MaintenanceLineChange = {
  id: number;
  is_pending?: boolean;
  is_done?: boolean;
  employee_id?: number | null;
  start?: string | null;
  end?: string | null;
};

export type MaintenanceChanges = { lines?: MaintenanceLineChange[]; notes?: string; productos_cargados?: boolean };

export type MaintenanceError =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation"
  | "not_editable"
  | "invalid_value"
  | "invalid_action"
  | "timeout"
  | "unavailable";

/** `message` trae el texto de Odoo para mostrar al empleado cuando `error` es "validation". */
export type MaintenanceResult<T> = { ok: true; data: T } | { ok: false; error: MaintenanceError; message?: string };

const MAINTENANCE_ERRORS = ["not_editable", "invalid_value", "invalid_action", "invalid_json"];

/** Guardar o cambiar el estado puede tardar más que una consulta. Menor que `maxDuration` de las páginas. */
const MAINTENANCE_WRITE_TIMEOUT_MS = 45_000;

async function maintenanceRequest<T>(path: string, token: string, init: RequestInit): Promise<MaintenanceResult<T>> {
  try {
    const { res, data } = await odooFetch(`/tms/api/portal/maintenance${path}`, {
      ...init,
      token,
      timeoutMs: init.method === "POST" ? MAINTENANCE_WRITE_TIMEOUT_MS : undefined,
    });
    if (res.ok && data?.ok) return { ok: true, data: data.data };
    if (res.status === 401) return { ok: false, error: "unauthorized" };
    if (res.status === 403) return { ok: false, error: "forbidden" };
    if (res.status === 404) return { ok: false, error: "not_found" };
    if (res.status === 400 && data?.error === "validation") {
      return { ok: false, error: "validation", message: String(data.message ?? "") };
    }
    if (res.status === 400 && MAINTENANCE_ERRORS.includes(data?.error)) {
      return { ok: false, error: data.error === "invalid_json" ? "invalid_value" : data.error };
    }
    console.error("[odoo] mantenimiento: respuesta inesperada", path, res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] mantenimiento: no se pudo conectar", path, error);
    if (error instanceof DOMException && error.name === "TimeoutError") return { ok: false, error: "timeout" };
  }
  return { ok: false, error: "unavailable" };
}

export function odooGetMaintenance(token: string) {
  return maintenanceRequest<Maintenance>("", token, { method: "GET" });
}

export function odooGetMaintenanceOrder(token: string, id: number) {
  return maintenanceRequest<MaintenanceOrderDetail>(`/${id}`, token, { method: "GET" });
}

/** Guarda tareas (Pendiente / Hecho, empleado, inicio y fin), notas y Productos Cargados. */
export function odooSaveMaintenanceOrder(token: string, id: number, changes: MaintenanceChanges) {
  return maintenanceRequest<MaintenanceOrderDetail>(`/${id}/save`, token, {
    method: "POST",
    body: JSON.stringify(changes),
  });
}

/** Iniciar (inicio = ahora, borra el fin) o Detener (fin = ahora) una tarea. */
export function odooMaintenanceLineAction(token: string, id: number, lineId: number, action: "start" | "stop") {
  return maintenanceRequest<MaintenanceOrderDetail>(`/${id}/line/${lineId}/${action}`, token, { method: "POST" });
}

/** Abierta → En Reparación (`repair`) → Finalizada (`finalize`). */
export function odooMaintenanceState(token: string, id: number, action: "repair" | "finalize") {
  return maintenanceRequest<MaintenanceOrderDetail>(`/${id}/state`, token, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
}

/** Chequeo / Checklist (resumen). Fechas ISO con zona horaria. */
export type ChecklistSummary = {
  id: number;
  name: string;
  date: string | null;
  vehicle: string;
  vehicle2: string;
  driver: string;
  location: string;
  type: string;
  type_label: string;
  /** draft, audit (En Auditoría), done (Completado), cancel. */
  state: string;
  state_label: string;
  audit_state: "audited" | "not_audited";
  audited_by: string;
  observation_count: number;
  from_mobile: boolean;
};

/** Estado de un ítem: OK, Con Observaciones, No Aplica o No Revisado. */
export type ChecklistLineStatus = "ok" | "not_ok" | "na" | "no";

export type ChecklistLine = {
  id: number;
  number: number;
  code: string;
  status: ChecklistLineStatus;
  observations: string;
  tasks: string[];
  maintenance_order: string;
};

export type ChecklistDetail = ChecklistSummary & {
  odometer: number;
  received_from: string;
  delivered_to: string;
  template: string;
  notes: string;
  audit_date: string | null;
  audit_count: number;
  /** Completado: se puede pasar a En Auditoría. */
  can_audit: boolean;
  /** En Auditoría: se corrigen los ítems y se completa. */
  editable: boolean;
  lines: ChecklistLine[];
};

export type ChecklistPage = { items: ChecklistSummary[]; total: number; page: number; page_size: number };

export type ChecklistFilters = { q?: string; state?: string; audit?: string; type?: string; page?: number };

export type ChecklistChanges = {
  lines?: { id: number; status?: ChecklistLineStatus; observations?: string }[];
  notes?: string;
};

/** Historial de Chequeos / Checklist (Auditores de Checklist): búsqueda por palabras y filtros. */
export function odooGetChecklists(token: string, filters: ChecklistFilters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const query = params.toString();
  return maintenanceRequest<ChecklistPage>(`/checklists${query ? `?${query}` : ""}`, token, { method: "GET" });
}

export function odooGetChecklist(token: string, id: number) {
  return maintenanceRequest<ChecklistDetail>(`/checklists/${id}`, token, { method: "GET" });
}

/** audit: Completado → En Auditoría · save: guarda ítems y notas · complete: guarda y completa la auditoría. */
export function odooChecklistAction(
  token: string,
  id: number,
  action: "audit" | "save" | "complete",
  changes: ChecklistChanges = {},
) {
  return maintenanceRequest<ChecklistDetail>(`/checklists/${id}/${action}`, token, {
    method: "POST",
    body: action === "audit" ? undefined : JSON.stringify(changes),
  });
}

export type Payslip = {
  id: number;
  number: string;
  name: string;
  /** "Julio 2026" o el rango de fechas si el recibo no es mensual. */
  period: string;
  date_from: string | null;
  date_to: string | null;
  net: number;
  currency: string;
  company: string;
  state: "validated" | "paid";
  paid: boolean;
};

/** Recibos de sueldo validados o pagados del empleado (los más recientes primero). */
export async function odooGetPayslips(token: string): Promise<Payslip[] | null> {
  try {
    const { res, data } = await odooFetch("/tms/api/portal/payslips", { method: "GET", token });
    if (res.ok && data?.ok) return data.payslips;
    console.error("[odoo] recibos: respuesta inesperada", res.status, data);
  } catch (error) {
    unstable_rethrow(error);
    console.error("[odoo] recibos: no se pudo conectar", error);
  }
  return null;
}
