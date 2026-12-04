// Vite's `import.meta.glob`, available in Vitest. Declared here because vite is not a direct dependency.
interface ImportMeta {
  glob<T = unknown>(pattern: string, options?: { eager?: false }): Record<string, () => Promise<T>>;
}
