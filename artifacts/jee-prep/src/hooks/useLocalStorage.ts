import { useState, useEffect, useRef } from "react";

const SAME_TAB_STORAGE_EVENT = "jee-local-storage-sync";

export function useLocalStorage<T>(key: string, initialValue: T) {
  // Do not double-prefix: if the caller already passes a jee_-prefixed key, use it as-is.
  const prefixedKey = key.startsWith("jee_") ? key : `jee_${key}`;
  const isFirstRenderRef = useRef(true);

  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const item = window.localStorage.getItem(prefixedKey);
      if (item !== null) {
        try {
          return JSON.parse(item);
        } catch {
          return item as unknown as T;
        }
      }

      if (key.startsWith("jee_")) {
        const legacyKey = `jee_${key}`;
        const legacyItem = window.localStorage.getItem(legacyKey);
        if (legacyItem !== null) {
          try {
            window.localStorage.setItem(prefixedKey, legacyItem);
            window.localStorage.removeItem(legacyKey);
            try {
              return JSON.parse(legacyItem);
            } catch {
              return legacyItem as unknown as T;
            }
          } catch {
            return initialValue;
          }
        }
      }

      return initialValue;
    } catch {
      return initialValue;
    }
  });

  // Skip unnecessary write on mount if the key already exists in localStorage
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      if (window.localStorage.getItem(prefixedKey) !== null) return;
    }
    try {
      const serialized = JSON.stringify(storedValue);
      if (window.localStorage.getItem(prefixedKey) !== serialized) {
        window.localStorage.setItem(prefixedKey, serialized);
        window.dispatchEvent(
          new CustomEvent(SAME_TAB_STORAGE_EVENT, { detail: { key: prefixedKey, value: serialized } })
        );
      }
    } catch (error) {
      console.warn(`Error setting localStorage key "${prefixedKey}":`, error);
    }
  }, [prefixedKey, storedValue]);

  // Keep multiple same-tab and cross-tab consumers in sync live (e.g. TodoTrackerCard + TodoSystem)
  useEffect(() => {
    const applyRaw = (raw: string | null) => {
      if (raw === null) return;
      try {
        const parsed = JSON.parse(raw) as T;
        setStoredValue((prev) => (JSON.stringify(prev) === raw ? prev : parsed));
      } catch {
        setStoredValue(raw as unknown as T);
      }
    };

    const onSameTab = (e: Event) => {
      const detail = (e as CustomEvent<{ key: string; value: string }>).detail;
      if (detail?.key === prefixedKey) applyRaw(detail.value);
    };
    const onCrossTab = (e: StorageEvent) => {
      if (e.key === prefixedKey) applyRaw(e.newValue);
    };

    window.addEventListener(SAME_TAB_STORAGE_EVENT, onSameTab);
    window.addEventListener("storage", onCrossTab);
    return () => {
      window.removeEventListener(SAME_TAB_STORAGE_EVENT, onSameTab);
      window.removeEventListener("storage", onCrossTab);
    };
  }, [prefixedKey]);

  return [storedValue, setStoredValue] as const;
}
