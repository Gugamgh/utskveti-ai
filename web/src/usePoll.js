import { useCallback, useEffect, useState } from 'react'

// Loads data and refreshes it every `ms`, so the dashboard updates live while the bot writes records.
export default function usePoll(load, deps, ms = 5000) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const refresh = useCallback(() => load().then(setData, (e) => setError(e.message)), deps)

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, ms)
    return () => clearInterval(t)
  }, [refresh, ms])

  return { data, error, refresh }
}
