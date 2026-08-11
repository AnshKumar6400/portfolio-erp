import '@testing-library/jest-dom';

// Node 26 can expose a non-browser `localStorage` placeholder that leaves
// jsdom's window.localStorage undefined. Install a complete per-test-process
// Storage implementation so theme persistence is tested with browser semantics.
const values = new Map<string, string>();
const storage: Storage = {
  get length() {
    return values.size;
  },
  clear: () => values.clear(),
  getItem: (key) => values.get(key) ?? null,
  key: (index) => [...values.keys()][index] ?? null,
  removeItem: (key) => values.delete(key),
  setItem: (key, value) => values.set(String(key), String(value)),
};

Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: storage,
});
