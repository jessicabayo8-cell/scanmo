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
      theme?: 'auto' | 'light' | 'dark';
      callback?: (token: string) => void;
      'error-callback'?: (errorCode?: unknown) => void;
      'expired-callback'?: () => void;
    },
  ) => string;
  execute: (containerOrWidgetId?: HTMLElement | string, options?: Record<string, unknown>) => void;
  reset: (widgetId?: string) => void;
  remove?: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let cachedWidgetId: string | null = null;
let cachedContainer: HTMLElement | null = null;
let latestToken: string | null = null;
let pendingResolve: ((token: string | undefined) => void) | null = null;

const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAGr8P0s83I7bnkY_';

function getSiteKey(): string {
  return (
    (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ||
    DEFAULT_TURNSTILE_SITE_KEY
  );
}

function removeLegacyFloatingContainer(): void {
  if (typeof document === 'undefined') return;
  const legacy = document.getElementById('kp-turnstile-bg');
  if (legacy && legacy.parentNode) {
    legacy.parentNode.removeChild(legacy);
  }
}

function renderIntoContainer(container: HTMLElement): string | null {
  const siteKey = getSiteKey();
  if (!siteKey || typeof window === 'undefined' || !window.turnstile) return null;

  if (cachedWidgetId && cachedContainer === container) {
    return cachedWidgetId;
  }

  // Clean up any previous widget instance before rendering into the new inline container
  if (cachedWidgetId) {
    try {
      window.turnstile.remove?.(cachedWidgetId);
    } catch {
      // ignore
    }
    cachedWidgetId = null;
  }

  container.innerHTML = '';
  cachedContainer = container;
  cachedWidgetId = window.turnstile.render(container, {
    sitekey: siteKey,
    execution: 'render',
    appearance: 'always',
    theme: 'auto',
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
 * Mounts the Cloudflare Turnstile widget inline inside the LoginPage container.
 * Never floats over app tabs or appears outside the login screen.
 */
export function mountInlineTurnstile(container: HTMLElement): () => void {
  removeLegacyFloatingContainer();
  if (!getSiteKey() || typeof window === 'undefined') return () => {};
  let cancelled = false;
  void waitForTurnstileScript(6000).then((ready) => {
    if (!cancelled && ready) {
      renderIntoContainer(container);
    }
  });
  return () => {
    cancelled = true;
    unmountTurnstile();
  };
}

/**
 * Unmounts and clears the Turnstile widget so nothing stays visible after login.
 */
export function unmountTurnstile(): void {
  removeLegacyFloatingContainer();
  if (typeof window !== 'undefined' && cachedWidgetId && window.turnstile) {
    try {
      window.turnstile.remove?.(cachedWidgetId);
    } catch {
      // ignore
    }
  }
  if (cachedContainer) {
    cachedContainer.innerHTML = '';
  }
  cachedWidgetId = null;
  cachedContainer = null;
  latestToken = null;
  if (pendingResolve) {
    const r = pendingResolve;
    pendingResolve = null;
    r(undefined);
  }
}

/**
 * Kept as a safe cleanup helper so legacy callers never create a floating widget.
 */
export function initBackgroundTurnstile(): void {
  removeLegacyFloatingContainer();
}

/**
 * Returns a fresh Turnstile token from the inline LoginPage widget.
 * Never creates a floating global widget outside the login page.
 */
export async function getBackgroundTurnstileToken(): Promise<string | undefined> {
  if (!getSiteKey() || typeof window === 'undefined') return undefined;

  if (latestToken) {
    const tok = latestToken;
    latestToken = null;
    if (cachedWidgetId && window.turnstile) {
      try {
        window.turnstile.reset(cachedWidgetId);
      } catch {
        // ignore
      }
    }
    return tok;
  }

  if (!cachedWidgetId || !window.turnstile) {
    return undefined;
  }

  const widgetId = cachedWidgetId;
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
