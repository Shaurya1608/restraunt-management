"use client";

import { useEffect, useRef, useState } from "react";
import { createRealtimeSocket } from "@/lib/socket";

const ALL_REALTIME_EVENTS = [
  "order:created",
  "order:updated",
  "order:item-ready",
  "order:served",
  "table:created",
  "table:status-updated",
  "table:assigned",
  "service:requested",
  "service:updated",
  "bill:generated",
  "payment:completed",
  "menu:availability-updated",
  "menu:updated",
  "staff:updated"
];

export function useRealtime({
  qrToken = null,
  kdsToken = null,
  handlers = {},
  onSync = null,
  deps = []
} = {}) {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);
  const onSyncRef = useRef(onSync);
  handlersRef.current = handlers;
  onSyncRef.current = onSync;

  useEffect(() => {
    const socket = createRealtimeSocket({ qrToken, kdsToken });
    let hasConnectedOnce = false;

    socket.on("connect", () => {
      setConnected(true);
      if (hasConnectedOnce && onSyncRef.current) {
        onSyncRef.current();
      }
      hasConnectedOnce = true;
    });

    socket.on("disconnect", () => setConnected(false));

    for (const evt of ALL_REALTIME_EVENTS) {
      socket.on(evt, (payload) => {
        if (handlersRef.current?.[evt]) {
          handlersRef.current[evt](payload);
        }
      });
    }

    const handleVisibleOrFocus = () => {
      if (document.visibilityState === "visible" && onSyncRef.current) {
        onSyncRef.current();
      }
    };

    window.addEventListener("focus", handleVisibleOrFocus);
    document.addEventListener("visibilitychange", handleVisibleOrFocus);

    return () => {
      window.removeEventListener("focus", handleVisibleOrFocus);
      document.removeEventListener("visibilitychange", handleVisibleOrFocus);
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrToken, kdsToken, ...deps]);

  return { connected };
}
