import { useCallback, useEffect, useState } from 'react';
import { api, errMsg } from '../services/api.js';

/** GET a resource with loading / error state. Pass null url to skip. */
export function useApi(url, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!!url);
  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true); setError(null);
    try { setData((await api.get(url)).data); } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}
