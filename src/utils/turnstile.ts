/// <reference types="vite/client" />
/**
 * Background / Invisible Cloudflare Turnstile helper.
 *
 * When VITE_TURNSTILE_SITE_KEY is configured in Vercel Environment Variables,
 * this renders Turnstile silently in the background (`appearance: 'interaction-only'`)
 * as soon as the page loads so the token is already ready before the user clicks Sign In.
 * When VITE_TURNSTILE_SITE_KEY is unset, it resolves immediately with `undefined`.
 */

interface TurnstileApi {
  render: (
    container: HTMLElement | string,
    options: {
      sitekey: string;
      execution?: 'render' | 'execute';
      appearance?: 'always' | 'execute' | 'interaction-only';
      callback?: (token: string) => void;
      'error-callback'?: (errorCode?: unknown) => void;
      'expired-callback'?: () => void;
    },
  ) => string;
  execute: (containerOrWidgetId?: HTMLElement | string, options?: Record<string, unknown>) => void;
  reset: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let cachedWidgetId: string | null = null;
let latestToken: string | null = null;
let pendingResolve: ((token: string | undefined) => void) | null = null;
let initStarted = false;

const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAGr8P0s83I7bnkY_';

function getSiteKey(): string {
  return (
    (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ||
    DEFAULT_TURNSTILE_SITE_KEY
  );
}

function ensureContainer(): HTMLElement {
  let el = document.getElementById('kp-turnstile-bg');
  if (!el) {
    el = document.createElement('div');
    el.id = 'kp-turnstile-bg';
    el.style.position = 'fixed';
    el.style.bottom = '4px';
    el.style.right = '4px';
    el.style.zIndex = '9999';
    el.style.transform = 'scale(0.8)';
    el.style.transformOrigin = 'bottom right';
    document.body.appendChild(el);
  }
  return el;
}

function renderWidget(): string | null {
  const siteKey = getSiteKey();
  if (!siteKey || typeof window === 'undefined' || !window.turnstile) return null;
  if (cachedWidgetId) return cachedWidgetId;

  const container = ensureContainer();
  cachedWidgetId = window.turnstile.render(container, {
    sitekey: siteKey,
    execution: 'render',
    appearance: 'interaction-only',
    callback: (token: string) => {
      latestToken = token;
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve?.(token);
    },
    'error-callback': () => {
      latestToken = null;
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve?.(undefined);
    },
    'expired-callback': () => {
      latestToken = null;
      if (cachedWidgetId && window.turnstile) {
        try {
          window.turnstile.reset(cachedWidgetId);
        } catch {
          // ignore
        }
      }
    },
  });
  return cachedWidgetId;
}

async function waitForTurnstileScript(maxWaitMs = 3000): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.turnstile) return true;
  const started = Date.now();
  while (Date.now() - started < maxWaitMs) {
    await new Promise((r) => window.setTimeout(r, 150));
    if (window.turnstile) return true;
  }
  return Boolean(window.turnstile);
}

/**
 * Pre-warms the background Turnstile widget on page visit so verification
 * happens silently before the user even clicks Sign In or Register.
 */
export function initBackgroundTurnstile(): void {
  if (!getSiteKey() || typeof window === 'undefined' || initStarted) return;
  initStarted = true;
  void waitForTurnstileScript(6000).then((ready) => {
    if (ready) renderWidget();
  });
}

/**
 * Returns a fresh Turnstile token from the background widget.
 * Uses the pre-solved token if available, or waits briefly / resets for a new one.
 * Resolves to `undefined` if Turnstile is not configured or unavailable.
 */
export async function getBackgroundTurnstileToken(): Promise<string | undefined> {
  if (!getSiteKey() || typeof window === 'undefined') return undefined;

  if (latestToken) {
    const tok = latestToken;
    latestToken = null;
    // Pre-solve next token in background for subsequent requests
    if (cachedWidgetId && window.turnstile) {
      try {
        window.turnstile.reset(cachedWidgetId);
      } catch {
        // ignore
      }
    }
    return tok;
  }

  const ready = await waitForTurnstileScript(3000);
  if (!ready) return undefined;

  const widgetId = renderWidget();
  if (!widgetId) return undefined;

  return new Promise<string | undefined>((resolve) => {
    const timeout = window.setTimeout(() => {
      if (pendingResolve === done) pendingResolve = null;
      resolve(undefined);
    }, 6000);

    const done = (token: string | undefined) => {
      window.clearTimeout(timeout);
      if (token) {
        latestToken = null;
        if (cachedWidgetId && window.turnstile) {
          try {
            window.turnstile.reset(cachedWidgetId);
          } catch {
            // ignore
          }
        }
      }
      resolve(token);
    };

    pendingResolve = done;
    try {
      window.turnstile?.reset(widgetId);
    } catch {
      window.clearTimeout(timeout);
      pendingResolve = null;
      resolve(undefined);
    }
  });
}
