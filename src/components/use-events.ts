"use client";

import { useEffect, useRef } from "react";
import { subscribeLiveEvents, type EventHandlers } from "@/lib/live-events";

export type { EventHandlers } from "@/lib/live-events";

/** Cada componente recibe callbacks actuales sobre una única conexión SSE. */
export function useEvents(handlers: EventHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  useEffect(() => subscribeLiveEvents(() => handlersRef.current), []);
}
