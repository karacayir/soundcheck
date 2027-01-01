import { useEffect, useState } from 'react'

/** Which of these sections, by their ids, is in the middle of the screen. Between two of them, it is the last one. */
export function useReading(ids: readonly string[]): number {
  const [at, setAt] = useState(0)
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setAt(ids.indexOf(entry.target.id))
      },
      { rootMargin: '-50% 0px -50% 0px' },
    )
    for (const id of ids) observer.observe(document.getElementById(id)!)
    return () => observer.disconnect()
  }, [ids])
  return at
}
