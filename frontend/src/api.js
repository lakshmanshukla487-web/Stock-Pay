import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(status, body) {
    super(body.message || "Something went wrong.");
    this.status = status;
    this.code = body.code || "error";
    this.fields = body.fields || {};
    this.params = body.params || {};
  }
}

const cookie = (name) => document.cookie.split("; ").find((c) => c.startsWith(name + "="))?.split("=")[1];

export async function api(path, { method, body, form } = {}) {
  const verb = method || (body || form ? "POST" : "GET");
  const headers = { Accept: "application/json" };
  if (verb !== "GET") headers["X-CSRFToken"] = cookie("csrftoken") || "";
  if (body) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch("/api/" + path, { method: verb, headers, body: form || (body ? JSON.stringify(body) : undefined), credentials: "same-origin" });
  } catch {
    throw new ApiError(0, { code: "offline", message: "Can't reach Stock Pay. Check your connection and try again." });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event("stockpay:signed-out"));
    throw new ApiError(response.status, data);
  }
  return data;
}

// Loads a path, refreshes every `every` ms while the tab is visible, and keeps
// the last good answer on screen while it does.
export function useApi(path, { every = 15000 } = {}) {
  const [state, setState] = useState({ data: null, error: null });
  const live = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const run = ++live.current;
    try {
      const data = await api(path);
      if (run === live.current) setState({ data, error: null });
    } catch (error) {
      if (run === live.current) setState((s) => ({ data: s.data, error }));
    }
  }, [path]);
  useEffect(() => {
    setState({ data: null, error: null });
    load();
    const tick = () => document.visibilityState === "visible" && load();
    const timer = every ? setInterval(tick, every) : null;
    window.addEventListener("focus", tick);
    return () => { live.current++; clearInterval(timer); window.removeEventListener("focus", tick); };
  }, [load, every]);
  return { ...state, reload: load, setData: (data) => { live.current++; setState({ data, error: null }); } };
}

// Runs one action at a time and keeps its error.
export function useAction(fn) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const lock = useRef(false);
  const run = async (...args) => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(true);
    setError(null);
    try { return await fn(...args); }
    catch (e) {
      if (!(e instanceof ApiError)) throw e;
      setError(e);
      return undefined;
    } finally { lock.current = false; setBusy(false); }
  };
  return { run, busy, error, setError };
}
