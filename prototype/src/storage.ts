import type { Work } from './data'

const db = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('mira', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('history', { keyPath: 'id' })
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

export async function historyList(): Promise<Work[]> {
  const database = await db
  return new Promise((resolve, reject) => {
    const query = database.transaction('history').objectStore('history').getAll()
    query.onsuccess = () => resolve(query.result.sort((a, b) => b.time - a.time))
    query.onerror = () => reject(query.error)
  })
}

export async function changeHistory(add: Work[], remove?: string) {
  const database = await db
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction('history', 'readwrite')
    const table = tx.objectStore('history')
    if (remove) table.delete(remove)
    add.forEach(work => table.put(work))
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
