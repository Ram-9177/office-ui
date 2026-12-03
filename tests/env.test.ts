import { describe, expect, it } from 'vitest';
import { apiBase, apiUrl } from '../src/env';

describe('where the web app finds the API', () => {
  it('under the dev server with nothing set: the local office-server', () => {
    expect(apiUrl({}, true)).toBe('http://localhost:3000');
  });

  it('uses the address it is given, without a slash at the end', () => {
    expect(apiUrl({ VITE_API_URL: 'https://office.example.test/' }, true)).toBe(
      'https://office.example.test',
    );
  });

  it('treats an empty value as not set, as in a copied .env.example', () => {
    expect(apiUrl({ VITE_API_URL: '  ' }, true)).toBe('http://localhost:3000');
  });

  it('in a build nothing is assumed: a missing address is refused', () => {
    expect(() => apiUrl({}, false)).toThrowError(/VITE_API_URL is missing/);
    expect(() => apiUrl({ VITE_API_URL: '' }, false)).toThrowError(/VITE_API_URL is missing/);
  });

  it('under the dev server the app calls /api on its own address; a build calls the API itself', () => {
    const env = { VITE_API_URL: 'https://office.example.test' };

    expect(apiBase(env, true)).toBe('/api');
    expect(apiBase(env, false)).toBe('https://office.example.test');
    expect(() => apiBase({}, false)).toThrowError(/VITE_API_URL is missing/);
  });

  it('refuses an address that is not http or https', () => {
    expect(() => apiUrl({ VITE_API_URL: 'localhost:3000' }, true)).toThrowError(/VITE_API_URL/);
    expect(() => apiUrl({ VITE_API_URL: 'javascript:alert(1)' }, false)).toThrowError(
      /VITE_API_URL/,
    );
  });
});
