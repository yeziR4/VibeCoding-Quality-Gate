import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { ws } from "@shared/routes";

export type StatusEvent = {
  stage: string;
  message: string;
  progress?: number;
};

export function useSocket(sessionId?: string) {
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const handlers = useRef<Map<string, (data: unknown) => void>>(new Map());

  useEffect(() => {
    if (!sessionId) return;

    // Connect to same host, assuming socket.io is bound to the same HTTP server
    const socket = io({
      path: "/socket.io/",
      reconnectionDelayMax: 10000,
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      setError(null);
      // Automatically join the session room
      socket.emit("join", sessionId);
    });

    socket.on("connect_error", (err) => {
      console.error("[Socket] Connection error:", err);
      setError(err.message);
      setConnected(false);
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    // Listen for our specific status event
    socket.on("status", (rawData: unknown) => {
      try {
        const validated = ws.receive.status.parse(rawData);
        const handler = handlers.current.get("status");
        if (handler) {
          handler(validated);
        }
      } catch (err) {
        console.error("[Socket] Failed to parse status event:", err);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [sessionId]);

  const onStatus = (handler: (data: StatusEvent) => void) => {
    handlers.current.set("status", handler as (data: unknown) => void);
  };

  return { connected, error, onStatus, socket: socketRef };
}
