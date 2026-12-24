"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { CheckIcon, SpinnerIcon, XIcon } from "@/components/icons";
import type { ActivityDetail, RouletteIcon, RoulettePlay, RouletteSpin, RouletteTheme } from "@/lib/odoo";
import { empezarRuleta, girarRuleta, responderRuleta } from "./actions";
import { BackToMaterialLink } from "./back-to-material-link";
import { DEFAULT_FAILED_MESSAGE, DEFAULT_PASSED_MESSAGE } from "./activity-types";

const OPTION_LETTERS = ["A", "B", "C"];
const SPIN_MS = 3600;
const SPIN_MS_REDUCED = 600;

type Phase = "intro" | "wheel" | "spinning" | "question" | "answered" | "end";

const primaryButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-8 text-sm font-medium text-white transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex h-10 items-center rounded-xl border border-line bg-surface px-5 text-sm font-medium text-ink transition hover:border-accent hover:text-accent";

/** Dibujo (trazo 24x24) de cada ícono que RRHH puede elegir para un tema. */
const THEME_ICON_PATHS: Record<RouletteIcon, ReactNode> = {
  gota: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z" />,
  sol: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  ojo: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  neumatico: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 3v5.5M12 15.5V21M3 12h5.5M15.5 12H21" />
    </>
  ),
  prohibido: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </>
  ),
  volante: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2" />
      <path d="M3.5 10.5h6.5M14 10.5h6.5M12 14v7" />
    </>
  ),
  celular: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2" />
      <path d="M11 18h2" />
    </>
  ),
  reloj: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  luna: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />,
  alerta: <path d="M12 3 2 20h20L12 3ZM12 10v4M12 17h.01" />,
  cono: <path d="M9.5 4h5l4 15h-13l4-15ZM7.6 10h8.8M6.6 14h10.8M3 20h18" />,
  escudo: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3ZM9 12l2 2 4-4" />,
};

function ThemeIcon({ icon, className }: { icon: RouletteIcon; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {THEME_ICON_PATHS[icon] ?? THEME_ICON_PATHS.alerta}
    </svg>
  );
}

/** Cono de las vidas: naranja si queda, gris si se perdió. */
function LifeCone({ alive }: { alive: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`size-5 ${alive ? "text-[#f0862a]" : "text-line"}`}>
      <path d="M9.5 3h5l4.2 16H5.3L9.5 3Z" fill="currentColor" />
      <path d="M7.9 9h8.2M6.9 13h10.2" stroke="white" strokeWidth={1.6} opacity={alive ? 1 : 0.5} />
      <rect x="3" y="19" width="18" height="2.5" rx="1" fill="currentColor" />
    </svg>
  );
}

/** Insignias del juego (una por tema) y vidas restantes. */
function GameStatus({
  themes,
  won,
  lives,
  maxLives,
}: {
  themes: RouletteTheme[];
  won: number[];
  lives: number;
  maxLives: number;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-end gap-2 text-xs font-medium text-muted">
        Vidas
        <span className="flex gap-0.5" aria-label={`${lives} de ${maxLives} vidas`}>
          {Array.from({ length: maxLives }, (_, index) => (
            <LifeCone key={index} alive={index < lives} />
          ))}
        </span>
      </div>
      <ul
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(64px, 1fr))" }}
        aria-label="Insignias"
      >
        {themes.map((theme) => {
          const earned = won.includes(theme.id);
          return (
            <li
              key={theme.id}
              className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center ${
                earned ? "border-transparent bg-surface shadow-sm" : "border-dashed border-line"
              }`}
            >
              <span
                className={`grid size-8 place-items-center rounded-full ${earned ? "text-white" : "bg-surface-muted text-muted"}`}
                style={earned ? { backgroundColor: theme.color } : undefined}
              >
                <ThemeIcon icon={theme.icon} className="size-4" />
              </span>
              <span className={`text-[11px] leading-tight ${earned ? "font-semibold text-ink" : "text-muted"}`}>
                {theme.name}
              </span>
              <span className="sr-only">{earned ? "ganada" : "pendiente"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Punto de la circunferencia en el ángulo `deg` (0 = arriba, sentido horario). */
function polar(deg: number, radius: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: radius * Math.sin(rad), y: -radius * Math.cos(rad) };
}

function Wheel({
  themes,
  won,
  rotation,
  durationMs,
}: {
  themes: RouletteTheme[];
  won: number[];
  rotation: number;
  durationMs: number;
}) {
  const radius = 100;
  const step = 360 / themes.length;
  return (
    <div className="relative mx-auto w-full max-w-[280px]">
      {/* Indicador fijo arriba: el tema que queda debajo es el que tocó. */}
      <svg viewBox="0 0 24 30" aria-hidden="true" className="absolute left-1/2 top-0 z-10 h-9 -translate-x-1/2 -translate-y-1 text-ink">
        <path d="M12 29 3.5 14A9.5 9.5 0 1 1 20.5 14L12 29Z" fill="currentColor" />
        <circle cx="12" cy="10" r="3.5" fill="white" />
      </svg>
      <svg
        viewBox="-104 -104 208 208"
        role="img"
        aria-label="Ruleta de temas"
        className="block w-full"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: `transform ${durationMs}ms cubic-bezier(0.17, 0.67, 0.21, 1)`,
        }}
      >
        {themes.map((theme, index) => {
          const start = polar(index * step, radius);
          const end = polar((index + 1) * step, radius);
          const iconAt = polar((index + 0.5) * step, radius * 0.62);
          const faded = won.includes(theme.id);
          return (
            <g key={theme.id} opacity={faded ? 0.3 : 1}>
              {themes.length === 1 ? (
                <circle r={radius} fill={theme.color} />
              ) : (
                <path
                  d={`M0 0L${start.x} ${start.y}A${radius} ${radius} 0 ${step > 180 ? 1 : 0} 1 ${end.x} ${end.y}Z`}
                  fill={theme.color}
                  stroke="white"
                  strokeWidth={2}
                />
              )}
              <g transform={`translate(${iconAt.x - 12} ${iconAt.y - 12})`} className="text-white">
                <ThemeIcon icon={theme.icon} className="size-6" />
              </g>
            </g>
          );
        })}
        <circle r={radius * 0.24} className="fill-ink" stroke="white" strokeWidth={3} />
        <text
          textAnchor="middle"
          dominantBaseline="central"
          className="fill-surface text-[15px] font-semibold"
          transform={`rotate(${-rotation})`}
        >
          {won.length}/{themes.length}
        </text>
      </svg>
    </div>
  );
}

/**
 * Juego de la ruleta: Odoo elige el tema y la pregunta en cada giro, controla el tiempo y lleva las vidas
 * e insignias. Se aprueba al juntar todas las insignias; cada error o pregunta sin responder resta un cono.
 */
export function RouletteGame({ activity }: { activity: ActivityDetail }) {
  const game = activity.game;
  const themes = game?.themes ?? [];
  const maxLives = game?.lives ?? 3;

  const [phase, setPhase] = useState<Phase>("intro");
  const [lives, setLives] = useState(maxLives);
  const [won, setWon] = useState<number[]>([]);
  const [rotation, setRotation] = useState(0);
  const [durationMs, setDurationMs] = useState(SPIN_MS);
  const [spin, setSpin] = useState<RouletteSpin | null>(null);
  const [questionNumber, setQuestionNumber] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [play, setPlay] = useState<RoulettePlay | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const answering = useRef(false);

  const start = useCallback(() => {
    setError(null);
    startTransition(async () => {
      const response = await empezarRuleta(activity.id);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setLives(response.state.lives);
      setWon(response.state.won);
      setQuestionNumber(0);
      setSpin(null);
      setPlay(null);
      setPhase("wheel");
    });
  }, [activity.id]);

  const answer = useCallback(
    (option: string | null) => {
      if (answering.current) return;
      answering.current = true;
      setChosen(option);
      setError(null);
      startTransition(async () => {
        const response = await responderRuleta(activity.id, option);
        if (!response.ok) {
          answering.current = false;
          setError(response.error);
          return;
        }
        setPlay(response.play);
        setLives(response.play.lives);
        setWon(response.play.won);
        setPhase("answered");
      });
    },
    [activity.id],
  );

  // Cuenta regresiva de la pregunta: al llegar a 0 se envía sin respuesta (pierde un cono).
  useEffect(() => {
    if (phase !== "question") return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) {
        window.clearInterval(timer);
        answer(null);
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [phase, deadline, answer]);

  // Next conserva esta página al salir de ella: si la partida ya terminó, al volver tiene que empezar de cero.
  useEffect(() => {
    if (phase !== "end") return;
    return () => {
      setPhase("intro");
      setLives(maxLives);
      setWon([]);
    };
  }, [phase, maxLives]);

  function spinWheel() {
    setError(null);
    startTransition(async () => {
      const response = await girarRuleta(activity.id);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      const index = Math.max(0, themes.findIndex((theme) => theme.id === response.spin.theme_id));
      const step = 360 / themes.length;
      const center = (index + 0.5) * step;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const duration = reduced ? SPIN_MS_REDUCED : SPIN_MS;
      setDurationMs(duration);
      setRotation((prev) => prev + (reduced ? 360 : 360 * 5) + ((((-center - prev) % 360) + 360) % 360));
      setPhase("spinning");
      window.setTimeout(() => {
        const current = Date.now();
        answering.current = false;
        setSpin(response.spin);
        setChosen(null);
        setPlay(null);
        setQuestionNumber((n) => n + 1);
        setNow(current);
        setDeadline(current + response.spin.seconds_left * 1000);
        setPhase("question");
      }, duration + 250);
    });
  }

  if (!game || themes.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">
        Este juego todavía no tiene preguntas cargadas.
      </p>
    );
  }

  const remaining = themes.length - won.length;
  const theme = spin ? themes.find((t) => t.id === spin.theme_id) : undefined;
  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  const timeShare = game.seconds > 0 ? Math.max(0, Math.min(1, (deadline - now) / (game.seconds * 1000))) : 0;
  const result = play?.result;

  return (
    <div className="flex flex-col gap-4">
      <GameStatus themes={themes} won={won} lives={lives} maxLives={maxLives} />

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          <span className="min-w-0 flex-1">{error}</span>
          {phase !== "intro" && (
            <button type="button" onClick={start} disabled={pending} className="font-semibold underline">
              Empezar de nuevo
            </button>
          )}
        </div>
      )}

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
        {phase === "intro" && (
          <div className="flex flex-col gap-4">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">{game.title}</h2>
            {game.intro && <p className="whitespace-pre-line text-sm text-muted">{game.intro}</p>}
            <ol className="flex flex-col gap-3 text-sm text-ink">
              {[
                "Girá la ruleta: te toca un tema.",
                `Respondé antes de que se termine el tiempo (${game.seconds} segundos).`,
                "Si acertás, ganás la insignia de ese tema. Si te equivocás, perdés un cono.",
                `Ganás cuando juntás las ${themes.length} insignias. Tenés ${maxLives} ${maxLives === 1 ? "cono" : "conos"}.`,
              ].map((rule, index) => (
                <li key={rule} className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-surface">
                    {index + 1}
                  </span>
                  {rule}
                </li>
              ))}
            </ol>
            <button type="button" onClick={start} disabled={pending} className={`${primaryButtonClass} w-full`}>
              {pending && <SpinnerIcon className="size-4 animate-spin" />}
              Empezar el viaje
            </button>
          </div>
        )}

        {(phase === "wheel" || phase === "spinning") && (
          <div className="flex flex-col items-center gap-4 text-center">
            <div>
              <h2 className="text-xl font-semibold text-ink">Seguí el viaje</h2>
              <p className="mt-1 text-sm text-muted">
                Te {remaining === 1 ? "falta 1 insignia" : `faltan ${remaining} insignias`}.
              </p>
            </div>
            <Wheel themes={themes} won={won} rotation={rotation} durationMs={durationMs} />
            <button
              type="button"
              onClick={spinWheel}
              disabled={pending || phase === "spinning"}
              className={primaryButtonClass}
            >
              {(pending || phase === "spinning") && <SpinnerIcon className="size-4 animate-spin" />}
              {phase === "spinning" ? "Girando…" : "Girar la ruleta"}
            </button>
          </div>
        )}

        {(phase === "question" || phase === "answered") && spin && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              {theme && (
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-xl text-white"
                  style={{ backgroundColor: theme.color }}
                >
                  <ThemeIcon icon={theme.icon} className="size-5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: theme?.color }}>
                  {theme?.name}
                </p>
                <p className="text-sm text-muted">Pregunta {questionNumber}</p>
              </div>
              {phase === "question" && (
                <span
                  className={`tabular-nums text-sm font-semibold ${secondsLeft <= 5 ? "text-danger" : "text-muted"}`}
                  aria-live="off"
                >
                  {secondsLeft}s
                </span>
              )}
            </div>

            {phase === "question" && (
              <div
                className="h-2 overflow-hidden rounded-full bg-surface-muted"
                role="progressbar"
                aria-label="Tiempo restante"
                aria-valuemin={0}
                aria-valuemax={game.seconds}
                aria-valuenow={secondsLeft}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ease-linear ${
                    secondsLeft <= 5 ? "bg-danger" : "bg-accent"
                  }`}
                  style={{ width: `${timeShare * 100}%` }}
                />
              </div>
            )}

            <h2 className="text-lg font-semibold leading-snug text-ink sm:text-xl">{spin.question.text}</h2>

            <div className="grid gap-2">
              {spin.question.options.map((option, index) => {
                const key = String(index + 1);
                const isCorrect = phase === "answered" && play?.correct_option === key;
                const isWrongPick = phase === "answered" && chosen === key && !play?.correct;
                const state = isCorrect
                  ? "border-success bg-success-soft text-success"
                  : isWrongPick
                    ? "border-danger bg-danger-soft text-danger"
                    : chosen === key
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-line bg-surface text-ink enabled:hover:border-accent";
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={phase !== "question" || pending}
                    onClick={() => answer(key)}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-3 text-left text-sm font-medium transition disabled:cursor-default ${state}`}
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-muted text-xs font-bold text-ink">
                      {OPTION_LETTERS[index]}
                    </span>
                    <span className="min-w-0 flex-1">{option}</span>
                    {isCorrect && <CheckIcon className="size-4 shrink-0" />}
                    {isWrongPick && <XIcon className="size-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {phase === "answered" && play && (
              <div
                role="status"
                className={`rounded-xl px-4 py-3 text-sm ${
                  play.correct ? "bg-success-soft text-success" : "bg-danger-soft text-danger"
                }`}
              >
                <p className="font-semibold">
                  {play.correct
                    ? `¡Correcto! Ganaste la insignia ${theme?.name ?? ""}.`
                    : play.timeout
                      ? "Se terminó el tiempo. Perdiste un cono."
                      : "Incorrecto. Perdiste un cono."}
                </p>
                {play.feedback && <p className="mt-1 whitespace-pre-line">{play.feedback}</p>}
              </div>
            )}

            {phase === "answered" && (
              <button
                type="button"
                onClick={() => setPhase(play?.finished ? "end" : "wheel")}
                className={`${primaryButtonClass} self-start`}
              >
                {play?.finished ? "Ver resultado" : "Seguir el viaje"}
              </button>
            )}
          </div>
        )}

        {phase === "end" && result && (
          <div
            role="status"
            className={`rounded-2xl border p-5 ${
              result.passed ? "border-success bg-success-soft text-success" : "border-danger bg-danger-soft text-danger"
            }`}
          >
            <p className="flex items-center gap-2 text-lg font-semibold">
              {result.passed ? <CheckIcon className="size-5 shrink-0" /> : <XIcon className="size-5 shrink-0" />}
              {result.passed ? "¡Llegaste a destino!" : "Te quedaste sin conos"}
            </p>
            <p className="mt-2 whitespace-pre-line text-sm">
              {result.message || (result.passed ? DEFAULT_PASSED_MESSAGE : DEFAULT_FAILED_MESSAGE)}
            </p>
            <p className="mt-2 text-xs opacity-80">
              Insignias: {won.length} de {themes.length} ({result.score}%).
              {result.passed && activity.final && " Vuelve al curso para firmar y descargar tu certificado."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <BackToMaterialLink activity={activity} />
              {!result.passed && result.allow_retry && (
                <button type="button" onClick={start} disabled={pending} className={secondaryButtonClass}>
                  Volver a jugar
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
