import { useState, useCallback, useEffect, useRef } from "react";
import { ApiError } from "./base";

export interface UseApiResponse<T> {
  data: T | null;
  error: ApiError | Error | null;
  isLoading: boolean;
  execute: (...args: any[]) => Promise<T>;
}

/**
 * Standard hook for executing API calls with loading and error states.
 */
export function useApi<T>(
  apiCall: (...args: any[]) => Promise<T>
): UseApiResponse<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Scope state writes to the most recent execution of this mounted hook.
  // Each caller still receives its original promise result/rejection; this is
  // not request cancellation, session invalidation, or an authorization check.
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);

  const execute = useCallback(
    async (...args: any[]): Promise<T> => {
      const requestGeneration = ++generation.current;
      // A previous result is not evidence of current authorization or readiness.
      setData(null);
      setIsLoading(true);
      setError(null);
      try {
        const result = await apiCall(...args);
        if (generation.current === requestGeneration) setData(result);
        return result;
      } catch (err) {
        const apiErr = err instanceof Error ? err : new Error(String(err));
        if (generation.current === requestGeneration) {
          setData(null);
          setError(apiErr);
        }
        throw apiErr;
      } finally {
        if (generation.current === requestGeneration) setIsLoading(false);
      }
    },
    [apiCall]
  );

  return { data, error, isLoading, execute };
}
