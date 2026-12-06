import { useCallback, useState } from "react";
import { api } from "../api/client";

export function useAnalysis() {
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [error, setError] = useState(null);

  const run = useCallback(async (rawText, projectType) => {
    setStatus("loading");
    setError(null);
    try {
      const brief = await api.analyze(rawText, projectType);
      setStatus("done");
      return brief;
    } catch (e) {
      setError({
        code: e.code || "UNKNOWN",
        message: e.message || "Something went wrong.",
      });
      setStatus("error");
      return null;
    }
  }, []);

  const reset = useCallback(() => {
    setStatus("idle");
    setError(null);
  }, []);

  return { status, error, run, reset, loading: status === "loading" };
}
