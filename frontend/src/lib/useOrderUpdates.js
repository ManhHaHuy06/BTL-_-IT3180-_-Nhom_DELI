import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { BASE } from "./api";

export function useOrderUpdates(enabled, refresh) {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);

  useEffect(() => {
    if (!enabled) return;
    const socket = io(new URL(BASE, window.location.href).origin, {
      auth: { token: localStorage.getItem("cskh_token") },
      autoConnect: false
    });
    // Reconcile changes missed before connecting or while offline.
    socket.on("connect", () => latest.current());
    socket.on("orders:changed", ({ orderId }) => latest.current(orderId));
    socket.connect();
    return () => { socket.disconnect(); };
  }, [enabled]);
}
