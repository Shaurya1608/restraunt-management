import { io } from "socket.io-client";
import { apiRequest, getStoredBranchId } from "@/services/api";

function resolveSocketUrl() {
  const configured = process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:5000";
  if (typeof window !== "undefined" && configured.includes("localhost")) {
    return `${window.location.protocol}//${window.location.hostname}:5000`;
  }
  return configured;
}

export function createRealtimeSocket({ qrToken = null, kdsToken = null } = {}) {
  const SOCKET_URL = resolveSocketUrl();

  return io(SOCKET_URL, {
    withCredentials: true,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    auth: async (cb) => {
      const branchId = getStoredBranchId();
      if (qrToken) {
        cb({ qrToken, ...(branchId ? { branchId } : {}) });
        return;
      }
      if (kdsToken) {
        cb({ kdsToken });
        return;
      }

      let token = null;
      try {
        const data = await apiRequest("/auth/socket-token");
        token = data.token;
      } catch {
        token = null;
      }

      cb({
        ...(token ? { token } : {}),
        ...(branchId ? { branchId } : {})
      });
    }
  });
}
