export async function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      if (typeof window === "undefined" || !window.indexedDB)
        return reject(new Error("No indexedDB"));
    } catch (e) {
      return reject(e);
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open("CompanionDB", 6);
    } catch (e) {
      return reject(e);
    }
    request.onupgradeneeded = (e: any) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("media")) {
        db.createObjectStore("media");
      }
      if (!db.objectStoreNames.contains("triggers")) {
        db.createObjectStore("triggers", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("memories")) {
        db.createObjectStore("memories", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Persists binary Blob or Data URL in IndexedDB media store.
 * Storing Blobs avoids base64 memory bloat and prevents browser tab crashes.
 */
export async function saveMedia(
  key: string,
  dataUrlOrBlob: string | Blob,
): Promise<void> {
  try {
    const db = await openDB();
    // Normalize File to standard Blob to prevent detached handle errors in Chromium
    let toStore: Blob | string = dataUrlOrBlob;
    if (typeof File !== 'undefined' && dataUrlOrBlob instanceof File) {
      toStore = new Blob([dataUrlOrBlob], { type: dataUrlOrBlob.type || 'video/mp4' });
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction("media", "readwrite");
      const store = tx.objectStore("media");
      const request = store.put(toStore, key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (e) {
    console.warn("saveMedia error:", e);
  }
}

export async function deleteMedia(key: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("media", "readwrite");
      const store = tx.objectStore("media");
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (e) {
    console.warn("deleteMedia error:", e);
  }
}

/**
 * Loads media from IndexedDB and returns a playable object URL or string.
 */
export async function loadMedia(key: string): Promise<string | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction("media", "readonly");
      const store = tx.objectStore("media");
      const request = store.get(key);
      request.onsuccess = () => {
        const res = request.result;
        if (!res) {
          resolve(null);
          return;
        }
        if (res instanceof Blob) {
          try {
            resolve(URL.createObjectURL(res));
          } catch (err) {
            console.warn("Error creating object URL for blob:", err);
            resolve(null);
          }
        } else if (typeof res === "string") {
          // If stored as an expired "blob:..." string from an older session, ignore it!
          if (res.startsWith('blob:')) {
            resolve(null);
          } else {
            resolve(res);
          }
        } else {
          resolve(null);
        }
      };
      request.onerror = () => resolve(null);
      tx.onerror = () => resolve(null);
    });
  } catch (e) {
    console.warn("loadMedia error:", e);
    return null;
  }
}

/**
 * Saves trigger video file or blob safely into IndexedDB media store.
 * Converts data URLs to Blobs to preserve performance.
 */
export async function saveTriggerVideoBlob(id: string, fileOrBlob: Blob | string): Promise<string | null> {
  let serverUrl: string | null = null;
  try {
    let fileData = '';
    if (typeof fileOrBlob === 'string' && fileOrBlob.startsWith('data:')) {
      fileData = fileOrBlob;
    } else if (fileOrBlob instanceof Blob) {
      fileData = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(fileOrBlob);
      });
    }

    if (fileData) {
      const uploadRes = await fetch('/api/upload-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: `trigger_video_${id}`, fileData })
      });
      if (uploadRes.ok) {
        const data = await uploadRes.json();
        if (data.url) serverUrl = data.url;
      }
    }
  } catch (uErr) {
    console.warn("Failed trigger server upload:", uErr);
  }

  await saveMedia(`trigger_video_${id}`, fileOrBlob);
  return serverUrl;
}

/**
 * Saves all triggers and keeps metadata synced
 */
export async function saveTriggers(triggers: any[]): Promise<void> {
  try {
    if (!Array.isArray(triggers)) return;
    const db = await openDB();
    const tx = db.transaction("triggers", "readwrite");
    const store = tx.objectStore("triggers");
    
    // Save metadata in triggers store (without ephemeral blob URLs)
    for (const t of triggers) {
      if (!t || typeof t !== 'object') continue;
      const isBlobUrl = typeof t.videoDataUrl === 'string' && t.videoDataUrl.startsWith('blob:');
      store.put({
        id: String(t.id || Date.now()),
        keyword: String(t.keyword || ''),
        videoDataUrl: isBlobUrl ? '' : String(t.videoDataUrl || ''),
        hasMedia: !!t.videoDataUrl,
      });
    }

    // Save lightweight backup to localStorage
    try {
      const light = triggers
        .filter(t => t && typeof t === 'object')
        .map(t => ({ id: String(t.id || ''), keyword: String(t.keyword || '') }));
      localStorage.setItem('companionTriggers', JSON.stringify(light));
    } catch (e) {}

    return new Promise((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (e) {
    console.warn("saveTriggers error:", e);
  }
}

/**
 * Loads triggers from IndexedDB and links fresh object URLs for all stored video blobs.
 */
export async function loadTriggers(): Promise<any[]> {
  try {
    const db = await openDB();
    const idbTriggers = await new Promise<any[]>((resolve) => {
      const tx = db.transaction("triggers", "readonly");
      const store = tx.objectStore("triggers");
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => resolve([]);
      tx.onerror = () => resolve([]);
    });

    let rawList = idbTriggers;

    if (!rawList || rawList.length === 0) {
      const lsTriggers = localStorage.getItem('companionTriggers');
      if (lsTriggers) {
        try {
          rawList = JSON.parse(lsTriggers);
        } catch (e) {}
      }
    }

    if (!rawList || !Array.isArray(rawList)) {
      return [];
    }

    // Fetch server media manifest for persistent cross-tab video links
    let manifest: Record<string, string> = {};
    try {
      const manifestRes = await fetch('/api/media-manifest');
      if (manifestRes.ok) manifest = await manifestRes.json();
    } catch (mErr) {}

    // For each trigger, load its permanent server video or binary blob from media store if available
    const populated = await Promise.all(rawList.map(async (t) => {
      const id = String(t.id);
      const keyword = String(t.keyword || '');
      
      let videoUrl = (t.videoDataUrl && !t.videoDataUrl.startsWith('blob:')) ? t.videoDataUrl : '';

      // Check server manifest for permanent URL
      if (manifest[`trigger_video_${id}`]) {
        videoUrl = manifest[`trigger_video_${id}`];
      } else {
        // Check if a binary blob exists for this trigger in media store
        const storedMedia = await loadMedia(`trigger_video_${id}`);
        if (storedMedia) {
          videoUrl = storedMedia;
        }
      }

      return {
        id,
        keyword,
        videoDataUrl: videoUrl,
      };
    }));

    return populated;
  } catch (e) {
    console.warn("loadTriggers error:", e);
    return [];
  }
}

export interface MemoryEntry {
  id: string;
  summary: string;
  date: string;
  emotions?: any;
  recentSnippet?: string;
}

export async function saveMemoryEntry(entry: MemoryEntry): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('memories', 'readwrite');
    const store = tx.objectStore('memories');
    store.put(entry).onsuccess = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadMemories(): Promise<MemoryEntry[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('memories', 'readonly');
    const store = tx.objectStore('memories');
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

export async function clearMemories(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('memories', 'readwrite');
    const store = tx.objectStore('memories');
    store.clear().onsuccess = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
