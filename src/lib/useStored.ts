import { useEffect, useState } from 'react'

type Item<T> = {
  getValue: () => Promise<T>
  watch: (changed: (value: T) => void) => () => void
}

/** A stored value that stays current. Null until it has been read. */
export function useStored<T>(item: Item<T>) {
  const [value, setValue] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    item
      .getValue()
      .then(setValue)
      .catch(() => setFailed(true))
    return item.watch(setValue)
  }, [item])
  return [value, failed] as const
}
