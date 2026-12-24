"use client";

import { useEffect } from "react";
import { classElementId } from "./class-anchor";

/** "Volver al material": abre la clase indicada (y su sección) y lleva la pantalla hasta ella. */
export function OpenClass({ contentId }: { contentId: number }) {
  useEffect(() => {
    const target = document.getElementById(classElementId(contentId));
    if (!target) return;
    for (let node: HTMLElement | null = target; node; node = node.parentElement) {
      if (node instanceof HTMLDetailsElement) node.open = true;
    }
    const content = target.querySelector("details");
    if (content) content.open = true;
    // Un cuadro después: Next lleva la pantalla arriba al terminar la navegación.
    const frame = requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [contentId]);

  return null;
}
