/// <reference types="vite/client" />
/**
 * Background / Invisible Cloudflare Turnstile helper.
 *
 * When VITE_TURNSTILE_SITE_KEY is configured in Vercel Environment Variables,
 * this runs Turnstile silently in the background (`appearance: 'interaction-only'`)
 * so real teachers never see a puzzle while automated bots are blocked.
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
      'error-callback'?: () => void;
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
let pendingResolve: ((token: string | undefined) => void) | null = null;

function ensureContainer(): HTMLElement {
  let el = document.getElementById('kp-turnstile-bg');
  if (!el) {
    el = document.createElement('div');
    el.id = 'kp-turnstile-bg';
    el.style.position = 'fixed';
    el.style.bottom = '8px';
    el.style.right = '8px';
    el.style.zIndex = '9999';
    document.body.appendChild(el);
  }
  return el;
}

/**
 * Pre-warms the background Turnstile widget on page visit so verification
 * happens silently before the user even clicks Sign In or Register.
 */
export function initBackgroundTurnstile(): void {
  const siteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim();
  if (!siteKey || typeof window === 'undefined' || !window.turnstile || cachedWidgetId) return;

  const container = ensureContainer();
  cachedWidgetId = window.turnstile.render(container, {
    sitekey: siteKey,
    execution: 'execute',
    appearance: 'interaction-only',
    callback: (token: string) => {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve?.(token);
    },
    'error-callback': () => {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve?.(undefined);
    },
    'expired-callback': () => {
      if (cachedWidgetId && window.turnstile) {
        window.turnstile.reset(cachedWidgetId);
      }
    },
  });
}

/**
 * Executes a silent background Turnstile verification and returns a fresh token.
 * Resolves to `undefined` if Turnstile is not configured or times out.
 */
export async function getBackgroundTurnstileToken(): Promise<string | undefined> {
  const siteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim();
  if (!siteKey || typeof window === 'undefined') return undefined;

  if (!window.turnstile) {
    // Wait briefly if the async Turnstile script is still loading
    await new Promise((r) => window.setTimeout(r, 400));
  }
  if (!window.turnstile) return undefined;

  if (!cachedWidgetId) {
    initBackgroundTurnstile();
  }
  if (!cachedWidgetId) return undefined;

  return new Promise<string | undefined>((resolve) => {
    const timeout = window.setTimeout(() => {
      if (pendingResolve === done) pendingResolve = null;
      resolve(undefined);
    }, 5000);

    const done = (token: string | undefined) => {
      window.clearTimeout(timeout);
      resolve(token);
    };

    pendingResolve = done;
    try {
      window.turnstile?.reset(cachedWidgetId!);
      window.turnstile?.execute(cachedWidgetId!);
    } catch {
      window.clearTimeout(timeout);
      pendingResolve = null;
      resolve(undefined);
    }
  });
}
