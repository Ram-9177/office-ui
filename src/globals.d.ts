/**
 * True only while Vite's own dev server is serving the app: `npm run dev`, and the tests.
 * It is false in every build, whatever NODE_ENV says on the machine that makes the build, so that
 * what is for development only (the dev page, the `/api` pass-through) can never ship.
 * `vite.config.ts` writes the value in.
 */
declare const __OFFICE_DEV_SERVER__: boolean;

/** The names the web app reads from the environment (`src/env.ts` lists the same ones). */
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}
