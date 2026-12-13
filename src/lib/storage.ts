export type ThemePreference = 'system' | 'light' | 'dark';
export type ModelPreference = 'lite' | 'expressive';

export interface StudioSettings {
  modelPreference: ModelPreference;
  defaultSpeed: number;
  autoPlay: boolean;
}

export interface StudioDraft {
  script: string;
  voiceName: string;
  languageCode: string | null;
  stylePreset: string;
  customStyle: string;
}

export interface HistoryItem {
  id: string;
  createdAt: number;
  text: string;
  voiceName: string;
  languageCode: string | null;
  languageLabel: string;
  styleLabel: string;
  customStyle: string;
  durationSec: number;
  modelUsed: string;
  chunkCount: number;
  wavBlob: Blob;
  peaks: number[];
}

const DB_NAME = 'vox-studio-db';
const DB_VERSION = 1;
const STORE_HISTORY = 'history';
const STORE_PREVIEWS = 'voicePreviews';
const MAX_HISTORY_ITEMS = 40;

const THEME_KEY = 'vox_theme';
const SETTINGS_KEY = 'vox_settings';
const DRAFT_KEY = 'vox_draft';

export const DEFAULT_SETTINGS: StudioSettings = {
  modelPreference: 'lite',
  defaultSpeed: 1,
  autoPlay: true,
};

export function loadThemePreference(): ThemePreference {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

export function saveThemePreference(theme: ThemePreference): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function loadStudioSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    return {
      modelPreference: parsed.modelPreference === 'expressive' ? 'expressive' : 'lite',
      defaultSpeed:
        typeof parsed.defaultSpeed === 'number' &&
        parsed.defaultSpeed >= 0.5 &&
        parsed.defaultSpeed <= 2
          ? parsed.defaultSpeed
          : 1,
      autoPlay: typeof parsed.autoPlay === 'boolean' ? parsed.autoPlay : true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveStudioSettings(settings: StudioSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadStudioDraft(): Partial<StudioDraft> {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<StudioDraft>;
  } catch {
    return {};
  }
}

export function saveStudioDraft(draft: StudioDraft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const store = db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PREVIEWS)) {
        db.createObjectStore(STORE_PREVIEWS, { keyPath: 'voiceName' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

export async function getAllHistory(): Promise<HistoryItem[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readonly');
      const store = tx.objectStore(STORE_HISTORY);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as HistoryItem[]) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function addHistoryItem(item: HistoryItem): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      const store = tx.objectStore(STORE_HISTORY);
      store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Trim oldest entries beyond MAX_HISTORY_ITEMS
    const all = await getAllHistory();
    if (all.length > MAX_HISTORY_ITEMS) {
      const toDelete = all.slice(MAX_HISTORY_ITEMS);
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      const store = tx.objectStore(STORE_HISTORY);
      for (const old of toDelete) {
        store.delete(old.id);
      }
    }
  } catch {
    // Non-fatal if browser blocks IndexedDB (e.g. private mode)
  }
}

export async function deleteHistoryItem(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      tx.objectStore(STORE_HISTORY).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function clearAllHistory(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      tx.objectStore(STORE_HISTORY).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function getCachedVoicePreview(voiceName: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PREVIEWS, 'readonly');
      const req = tx.objectStore(STORE_PREVIEWS).get(voiceName);
      req.onsuccess = () => {
        const record = req.result as { voiceName: string; wavBlob: Blob } | undefined;
        resolve(record?.wavBlob ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveCachedVoicePreview(voiceName: string, wavBlob: Blob): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PREVIEWS, 'readwrite');
      tx.objectStore(STORE_PREVIEWS).put({
        voiceName,
        wavBlob,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function getCachedVoicePreviewCount(): Promise<number> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PREVIEWS, 'readonly');
      const req = tx.objectStore(STORE_PREVIEWS).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return 0;
  }
}

export async function getCachedVoicePreviewTimestamps(): Promise<number[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PREVIEWS, 'readonly');
      const req = tx.objectStore(STORE_PREVIEWS).getAll();
      req.onsuccess = () => {
        const records = (req.result as Array<{ updatedAt?: number }>) ?? [];
        resolve(records.map((r) => r.updatedAt ?? 0).filter((t) => t > 0));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function clearVoicePreviewCache(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PREVIEWS, 'readwrite');
      tx.objectStore(STORE_PREVIEWS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}
