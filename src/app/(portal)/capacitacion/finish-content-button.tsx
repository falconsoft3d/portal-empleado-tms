"use client";

import { useState, useTransition } from "react";
import { CheckIcon, SpinnerIcon } from "@/components/icons";
import { terminarContenido } from "./actions";

/** Botón "Marcar como terminado", solo para contenidos sin actividades (los demás se terminan solos). */
export function FinishContentButton({ contentId }: { contentId: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(async () => setError(await terminarContenido(contentId)))}
        className="inline-flex h-9 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-white transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? <SpinnerIcon className="size-4 animate-spin" /> : <CheckIcon className="size-4" />}
        Marcar como terminado
      </button>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
      )}
    </div>
  );
}
