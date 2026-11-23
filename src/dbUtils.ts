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
 * Converts a File or Blob into a self-contained in-memory Blob backed by an ArrayBuffer
 * so clearing <input type="file"> never invalidates the underlying file handle or ObjectURL.
 */
export async function toMemoryBlob(fileOrBlob: Blob | File, fallbackMime: string = 'video/mp4'): Promise<Blob> {
  try {
    const arrayBuffer = await fileOrBlob.arrayBuffer();
    let mime = fileOrBlob.type;
    if (!mime && 'name' in fileOrBlob && typeof fileOrBlob.name === 'string') {
      const lower = fileOrBlob.name.toLowerCase();
      if (lower.endsWith('.webm')) mime = 'video/webm';
      else if (lower.endsWith('.mov')) mime = 'video/quicktime';
      else if (lower.endsWith('.png')) mime = 'image/png';
      else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
      else if (lower.endsWith('.webp')) mime = 'image/webp';
    }
    return new Blob([arrayBuffer], { type: mime || fallbackMime });
  } catch {
    return new Blob([fileOrBlob], { type: fileOrBlob.type || fallbackMime });
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, sub as unknown as number[]);
  }
  return btoa(binary);
}

/**
 * Uploads a Blob to the server in 256KB JSON base64 chunks with automatic retries
 * so videos of any size reliably pass through reverse proxies and persist in /uploads/.
 */
export async function uploadBlobToServer(
  key: string,
  blob: Blob,
  filename?: string,
  onProgress?: (percent: number) => void
): Promise<string | null> {
  try {
    const totalBytes = blob.size;
    if (!totalBytes || totalBytes <= 0) return null;

    const CHUNK_SIZE = 256 * 1024; // 256KB per chunk (~341KB JSON payload)
    const totalChunks = Math.max(1, Math.ceil(totalBytes / CHUNK_SIZE));
    let ext = 'mp4';
    const mime = (blob.type || '').toLowerCase();
    const fname = (filename || '').toLowerCase();
    if (mime.includes('png') || fname.endsWith('.png')) ext = 'png';
    else if (mime.includes('jpeg') || mime.includes('jpg') || fname.endsWith('.jpg') || fname.endsWith('.jpeg')) ext = 'jpg';
    else if (mime.includes('webp') || fname.endsWith('.webp')) ext = 'webp';
    else if (mime.includes('webm') || fname.endsWith('.webm')) ext = 'webm';
    else if (mime.includes('quicktime') || mime.includes('mov') || fname.endsWith('.mov')) ext = 'mov';
    else if (fname.endsWith('.m4v')) ext = 'm4v';
    else if (fname.endsWith('.mkv')) ext = 'mkv';

    let finalUrl: string | null = null;
    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(totalBytes, start + CHUNK_SIZE);
      const sliceBuffer = await blob.slice(start, end).arrayBuffer();
      const chunkBase64 = arrayBufferToBase64(sliceBuffer);

      let chunkSucceeded = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch('/api/upload-media-chunk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              key,
              chunkIndex: i,
              totalChunks,
              ext,
              chunkBase64,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.url) {
              finalUrl = data.url;
            }
            chunkSucceeded = true;
            break;
          }
        } catch (chunkErr) {
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
          }
        }
      }

      if (!chunkSucceeded) {
        return null;
      }

      if (onProgress) {
        onProgress(Math.min(100, Math.round(((i + 1) / totalChunks) * 100)));
      }
    }
    return finalUrl;
  } catch (err) {
    console.warn("uploadBlobToServer notice:", err);
    return null;
  }
}

/**
 * Persists media as an inline ArrayBuffer record (with Blob fallback) in IndexedDB.
 * Returns true ONLY if IndexedDB committed successfully; false if quota/storage failed.
 */
export async function saveMedia(
  key: string,
  dataUrlOrBlob: string | Blob,
): Promise<boolean> {
  try {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
        navigator.storage.persist().catch(() => {});
      }
    } catch (e) {}

    const updatedAt = Date.now();
    let toStore: any = dataUrlOrBlob;
    if (dataUrlOrBlob instanceof Blob) {
      const mimeType = dataUrlOrBlob.type || 'video/mp4';
      try {
        const arrayBuffer = await dataUrlOrBlob.arrayBuffer();
        toStore = {
          arrayBuffer,
          mimeType,
          updatedAt,
        };
      } catch {
        toStore = dataUrlOrBlob;
      }
    }

    const db = await openDB();
    const putRecord = (payload: any): Promise<boolean> =>
      new Promise((resolve) => {
        try {
          const tx = db.transaction("media", "readwrite");
          const store = tx.objectStore("media");
          store.put(payload, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = (e) => {
            console.warn("saveMedia tx error:", e);
            resolve(false);
          };
          tx.onabort = () => resolve(false);
        } catch (innerErr) {
          console.warn("saveMedia tx create error:", innerErr);
          resolve(false);
        }
      });

    const ok = await putRecord(toStore);
    if (!ok && dataUrlOrBlob instanceof Blob && !(toStore instanceof Blob)) {
      // Fallback: try storing raw Blob reference if inline ArrayBuffer exceeded memory limit
      return await putRecord(dataUrlOrBlob);
    }
    return ok;
  } catch (e) {
    console.warn("saveMedia error:", e);
    return false;
  }
}

export async function deleteMedia(key: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("media", "readwrite");
      const store = tx.objectStore("media");
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (e) {
    console.warn("deleteMedia error:", e);
  }
}

export interface LoadedMediaDetails {
  url: string;
  isVideo: boolean;
  blob?: Blob;
  updatedAt?: number;
}

/**
 * Loads media from IndexedDB (supporting both inline ArrayBuffer records and legacy Blobs)
 * and returns a fresh in-memory Object URL + Blob.
 */
export async function loadMediaDetails(key: string): Promise<LoadedMediaDetails | null> {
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
        // 1. Inline ArrayBuffer record (primary durable format)
        if (typeof res === "object" && res.arrayBuffer instanceof ArrayBuffer) {
          if (res.arrayBuffer.byteLength === 0) {
            resolve(null);
            return;
          }
          try {
            const mime = String(res.mimeType || "");
            const isVideo = Boolean(
              mime.startsWith("video/") ||
              mime === "" ||
              mime === "application/octet-stream" ||
              key.startsWith("trigger_video_") ||
              key === "talkingMedia"
            );
            const finalMime = isVideo
              ? (mime.startsWith("video/") ? mime : "video/mp4")
              : (mime || "image/jpeg");
            const blob = new Blob([res.arrayBuffer], { type: finalMime });
            const url = URL.createObjectURL(blob);
            resolve({ url, isVideo, blob, updatedAt: Number(res.updatedAt) || 0 });
          } catch (err) {
            resolve(null);
          }
          return;
        }
        // 2. Legacy Blob record
        if (res instanceof Blob) {
          if (res.size === 0) {
            resolve(null);
            return;
          }
          try {
            const isVideo = Boolean(
              res.type.startsWith("video/") ||
              res.type === "" ||
              res.type === "application/octet-stream" ||
              key.startsWith("trigger_video_") ||
              key === "talkingMedia"
            );
            const normalizedBlob =
              isVideo && (!res.type || res.type === "application/octet-stream")
                ? new Blob([res], { type: "video/mp4" })
                : res;
            const url = URL.createObjectURL(normalizedBlob);
            resolve({ url, isVideo, blob: normalizedBlob });
          } catch (err) {
            console.warn("Error creating object URL for blob:", err);
            resolve(null);
          }
        } else if (typeof res === "string") {
          if (res.startsWith("blob:")) {
            resolve(null);
          } else {
            const isVideo =
              res.startsWith("data:video") ||
              /\.(mp4|webm|mov|m4v|mkv|avi)(\?|$)/i.test(res);
            resolve({ url: res, isVideo });
          }
        } else {
          resolve(null);
        }
      };
      request.onerror = () => resolve(null);
      tx.onerror = () => resolve(null);
    });
  } catch (e) {
    console.warn("loadMediaDetails error:", e);
    return null;
  }
}

/**
 * Loads media from IndexedDB and returns a playable object URL or string.
 */
export async function loadMedia(key: string): Promise<string | null> {
  const details = await loadMediaDetails(key);
  return details ? details.url : null;
}

/**
 * Saves trigger video file or blob safely into BOTH IndexedDB media store AND server disk.
 */
export async function saveTriggerVideoBlob(
  id: string,
  fileOrBlob: Blob | string,
  filename?: string,
  onProgress?: (percent: number) => void
): Promise<{ serverUrl: string | null; idbSaved: boolean }> {
  let serverUrl: string | null = null;
  let idbSaved = false;
  const key = `trigger_video_${id}`;

  const idbPromise = saveMedia(key, fileOrBlob).then((ok) => {
    idbSaved = ok;
    return ok;
  }).catch(() => false);

  const serverPromise = (async () => {
    try {
      if (fileOrBlob instanceof Blob) {
        const fname = filename || ('name' in fileOrBlob && typeof (fileOrBlob as File).name === 'string' ? (fileOrBlob as File).name : undefined);
        serverUrl = await uploadBlobToServer(key, fileOrBlob, fname, onProgress);
      } else if (typeof fileOrBlob === 'string' && fileOrBlob.startsWith('data:')) {
        const uploadRes = await fetch('/api/upload-media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, fileData: fileOrBlob })
        });
        if (uploadRes.ok) {
          const data = await uploadRes.json();
          if (data.url) serverUrl = data.url;
        }
      }
    } catch (uErr) {
      console.warn("Trigger server upload notice:", uErr);
    }
  })();

  await Promise.all([idbPromise, serverPromise]);
  return { serverUrl, idbSaved };
}

const LEGACY_DEFAULT_TRIGGER_IDS = new Set(['1', '2', '3', '4']);

/**
 * Saves all manually uploaded triggers and keeps metadata synced across server, IndexedDB, and localStorage.
 */
export async function saveTriggers(triggers: any[]): Promise<void> {
  try {
    if (!Array.isArray(triggers)) return;

    const validTriggers = triggers.filter(
      (t) =>
        t &&
        typeof t === 'object' &&
        !LEGACY_DEFAULT_TRIGGER_IDS.has(String(t.id)) &&
        Boolean(t.videoDataUrl && String(t.videoDataUrl).trim())
    );

    // 1. Persist directly to backend server disk
    try {
      await fetch(`/api/triggers${validTriggers.length === 0 ? '?forceClear=true' : ''}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validTriggers)
      });
    } catch (sErr) {
      console.warn("Server triggers save notice:", sErr);
    }

    // 2. Persist to IndexedDB (clearing out any deleted or legacy entries first)
    try {
      const db = await openDB();
      await new Promise<void>((resolve) => {
        const tx = db.transaction("triggers", "readwrite");
        const store = tx.objectStore("triggers");
        store.clear();
        for (const t of validTriggers) {
          store.put({
            id: String(t.id || Date.now()),
            keyword: String(t.keyword || ''),
            videoDataUrl: String(t.videoDataUrl || '').startsWith('blob:') ? '' : String(t.videoDataUrl || ''),
            hasMedia: true,
          });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } catch (idbErr) {
      console.warn("IDB triggers save notice:", idbErr);
    }

    // 3. Backup to localStorage (light metadata only)
    try {
      const light = validTriggers.map(t => ({
        id: String(t.id || ''),
        keyword: String(t.keyword || ''),
        videoDataUrl:
          String(t.videoDataUrl || '').startsWith('data:') ||
          String(t.videoDataUrl || '').startsWith('blob:')
            ? ''
            : String(t.videoDataUrl || '')
      }));
      localStorage.setItem('companionTriggers', JSON.stringify(light));
    } catch (e) {}
  } catch (e) {
    console.warn("saveTriggers error:", e);
  }
}

/**
 * Loads manually uploaded triggers from IndexedDB & server and links playable URLs for all stored video blobs.
 * Performs two-way self-healing between IndexedDB and server disk so videos never have to be re-uploaded.
 */
export async function loadTriggers(): Promise<any[]> {
  try {
    // 1. Check IndexedDB triggers immediately (zero network latency)
    let idbTriggers: any[] = [];
    try {
      const db = await openDB();
      idbTriggers = await new Promise<any[]>((resolve) => {
        const tx = db.transaction("triggers", "readonly");
        const store = tx.objectStore("triggers");
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => resolve([]);
        tx.onerror = () => resolve([]);
      });
    } catch (e) {}

    // 2. Fetch server manifest and triggers with a short 2s timeout
    let manifest: Record<string, string> = {};
    let serverList: any[] = [];
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const [manifestRes, sRes] = await Promise.allSettled([
        fetch('/api/media-manifest', { signal: controller.signal }),
        fetch('/api/triggers', { signal: controller.signal })
      ]);
      clearTimeout(timer);
      if (manifestRes.status === 'fulfilled' && manifestRes.value.ok) {
        manifest = await manifestRes.value.json();
      }
      if (sRes.status === 'fulfilled' && sRes.value.ok) {
        const parsed = await sRes.value.json();
        if (Array.isArray(parsed)) serverList = parsed;
      }
    } catch (e) {}

    // Merge unique non-legacy triggers from IndexedDB, server, and localStorage
    const combinedMap = new Map<string, any>();
    const addCandidate = (item: any) => {
      if (!item || typeof item !== 'object') return;
      const id = String(item.id || '');
      if (!id || LEGACY_DEFAULT_TRIGGER_IDS.has(id)) return;
      if (!combinedMap.has(id)) {
        combinedMap.set(id, item);
      }
    };

    for (const item of idbTriggers) addCandidate(item);
    for (const item of serverList) addCandidate(item);

    try {
      const lsTriggers = localStorage.getItem('companionTriggers');
      if (lsTriggers) {
        const parsedLs = JSON.parse(lsTriggers);
        if (Array.isArray(parsedLs)) {
          for (const item of parsedLs) addCandidate(item);
        }
      }
    } catch (e) {}

    const rawList = Array.from(combinedMap.values());
    if (rawList.length === 0) {
      return [];
    }

    // 3. Resolve IndexedDB Blob URL first (fastest & offline-proof), or verified server URL
    const populated = await Promise.all(rawList.map(async (t) => {
      const id = String(t.id);
      const keyword = String(t.keyword || '').trim().toLowerCase();
      let videoUrl = '';

      const idbMedia =
        (await loadMediaDetails(`trigger_video_${id}`)) ||
        (keyword ? await loadMediaDetails(`trigger_video_${keyword}`) : null);

      const serverMediaUrl =
        manifest[`trigger_video_${id}`] ||
        (keyword ? manifest[`trigger_video_${keyword}`] : '') ||
        (String(t.videoDataUrl || '').startsWith('/uploads/') ? String(t.videoDataUrl) : '');

      if (idbMedia?.url) {
        videoUrl = idbMedia.url;
        // If server lost this trigger video after a container restart, quietly re-sync in background after 3s
        if (!serverMediaUrl && idbMedia.blob) {
          setTimeout(() => {
            uploadBlobToServer(`trigger_video_${id}`, idbMedia.blob!).catch(() => {});
          }, 3000);
        }
      } else if (serverMediaUrl) {
        videoUrl = serverMediaUrl;
        // Cache server trigger video into local IndexedDB in background
        fetch(serverMediaUrl)
          .then(r => (r.ok ? r.blob() : null))
          .then(b => {
            if (b && b.size > 0) saveMedia(`trigger_video_${id}`, b).catch(() => {});
          })
          .catch(() => {});
      }

      return {
        id,
        keyword: keyword || 'action',
        videoDataUrl: videoUrl
      };
    }));

    return populated.filter((t) => Boolean(t.videoDataUrl));
  } catch (err) {
    console.warn("loadTriggers error:", err);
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
