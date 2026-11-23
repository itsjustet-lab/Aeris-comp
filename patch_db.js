import fs from 'fs';
let code = fs.readFileSync('src/dbUtils.ts', 'utf8');

code = code.replace(/export async function loadMedia\(key: string\): Promise<string \| null> \{/, `
export async function clearCorruptedDataUrls(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction('media', 'readwrite');
    const store = tx.objectStore('media');
    const request = store.getAll();
    request.onsuccess = () => {
      const all = request.result;
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const keys = keysReq.result;
        for (let i = 0; i < all.length; i++) {
          if (typeof all[i] === 'string' && all[i].startsWith('data:') && all[i].length > 1000000) {
            store.delete(keys[i]);
          }
        }
        resolve();
      };
    };
  });
}

export async function loadMedia(key: string): Promise<string | null> {
`);

fs.writeFileSync('src/dbUtils.ts', code);
