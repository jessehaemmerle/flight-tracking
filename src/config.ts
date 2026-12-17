// Public configuration. Everything here ends up in the page source.

/**
 * CARTO API key, sent with every CARTO basemap tile request. It is meant to
 * be public. Set VITE_CARTO_API_KEY at build time to use a different one, or
 * an empty value to request the tiles without a key.
 */
export const CARTO_API_KEY: string = import.meta.env.VITE_CARTO_API_KEY ?? "cb1_5rjk_1_6e87b5ec546658a386a503b6";

/**
 * Proxy that forwards the flight-data APIs with CORS headers and caching
 * (see proxy/). Set VITE_PROXY_URL at build time to change it, or to an empty
 * value to call the APIs directly. When the proxy is unreachable the page
 * falls back to direct requests on its own.
 */
export const PROXY_URL: string = (import.meta.env.VITE_PROXY_URL ?? "https://flights.apps.haemmerle.cloud").replace(/\/+$/, "");
