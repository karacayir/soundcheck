/**
 * Files that somebody gave the app and that are not where they have to go yet.
 * A phone closes an app in the background without asking, and nobody wants to
 * look for the same file twice. Where a browser does not keep any, such as in a
 * private window, everything here quietly does nothing.
 */
const STORE = 'files'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const asked = indexedDB.open('soundcheck', 1)
    asked.onupgradeneeded = () => asked.result.createObjectStore(STORE)
    asked.onsuccess = () => resolve(asked.result)
    asked.onerror = () => reject(asked.error ?? new Error('No files can be kept.'))
    asked.onblocked = () => reject(new Error('No files can be kept.'))
  })
}

async function using<T>(mode: IDBTransactionMode, how: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open()
    try {
      return await new Promise<T>((resolve, reject) => {
        const moved = db.transaction(STORE, mode)
        const asked = how(moved.objectStore(STORE))
        // Written only when all of it is, not when it was asked for.
        moved.oncomplete = () => resolve(asked.result)
        moved.onerror = moved.onabort = () => reject(moved.error ?? new Error('No files can be kept.'))
      })
    } finally {
      db.close()
    }
  } catch {
    return undefined
  }
}

export const keepFile = async (name: string, file: unknown): Promise<void> => void (await using('readwrite', (store) => store.put(file, name)))
export const keptFile = <T>(name: string): Promise<T | undefined> => using<T>('readonly', (store) => store.get(name) as IDBRequest<T>)

/** Everything else goes. It is asked about each file when its turn comes: there can be new ones by then. */
export async function keepOnly(isWanted: (name: string) => boolean): Promise<void> {
  const all = await using('readonly', (store) => store.getAllKeys())
  for (const name of all ?? []) if (!isWanted(String(name))) await using('readwrite', (store) => store.delete(name))
}
