import { useMemo } from "react";

const KEY = "briefready_session_id";
let memo = null;

function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
}

// Plain function so api/client.js can use it outside React.
export function getSessionId() {
  if (memo) return memo;
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = uuid();
      localStorage.setItem(KEY, id);
    }
    memo = id;
  } catch {
    memo = uuid(); // storage blocked: session lasts until reload
  }
  return memo;
}

export function useSession() {
  return useMemo(getSessionId, []);
}
