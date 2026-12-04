/** Every name the web app reads from the environment. `.env.example` lists exactly these. */
export const ENV_NAMES = ['VITE_API_URL'] as const;

/** The part of Vite's `import.meta.env` this file needs. */
export interface AppEnv {
  VITE_API_URL?: string;
}

/** A fresh copy on a laptop has no .env, so the dev server falls back to the local office-server. */
const LOCAL_API_URL = 'http://localhost:3000';

/**
 * Where the API is.
 * Under Vite's dev server (`npm run dev`, and the tests) a missing address falls back to the local
 * office-server. A build is what ships, so nothing is assumed there: a missing address is refused.
 * `devServer` says which of the two it is. It never follows NODE_ENV, which can be set to anything
 * on the machine that makes the build.
 */
export function apiUrl(env: AppEnv, devServer: boolean): string {
  const value = env.VITE_API_URL?.trim();

  if (value === undefined || value === '') {
    if (!devServer) {
      throw new Error('VITE_API_URL is missing. A build needs the address of the API.');
    }
    return LOCAL_API_URL;
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error('VITE_API_URL must be an address that starts with http:// or https://.');
  }
  return value.replace(/\/+$/, '');
}

/**
 * The address the web app calls.
 * Under the dev server it is `/api` on the web app's own address, and Vite passes each call on to
 * the API (`vite.config.ts`), so the browser never calls another site. A build calls `VITE_API_URL`.
 */
export function apiBase(env: AppEnv, devServer: boolean): string {
  return devServer ? '/api' : apiUrl(env, false);
}
