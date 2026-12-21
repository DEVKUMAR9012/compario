interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenError {
  type?: string;
  message?: string;
}

interface GoogleOAuth2Client {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsNamespace {
  id?: {
    initialize: (config: {
      client_id: string;
      auto_select: boolean;
      callback: (response: { credential?: string }) => void;
    }) => void;
    prompt: () => void;
    cancel: () => void;
    disableAutoSelect: () => void;
  };
  oauth2: {
    initTokenClient: (config: {
      client_id: string;
      scope: string;
      callback: (response: GoogleTokenResponse) => void;
      error_callback?: (error: GoogleTokenError) => void;
    }) => GoogleOAuth2Client;
  };
}

declare global {
  interface Window {
    google?: {
      accounts?: GoogleAccountsNamespace;
    };
  }
}

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let gsiLoadPromise: Promise<void> | null = null;

/** Dynamically load Google Identity Services once and retry if a previous load failed. */
export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In is only available in the browser.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gsiLoadPromise) {
    return gsiLoadPromise;
  }

  gsiLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT_SRC}"]`);
    if (existing) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          existing.remove();
          gsiLoadPromise = null;
          reject(new Error('Failed to load Google Sign-In script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      gsiLoadPromise = null;
      reject(new Error('Failed to load Google Sign-In script. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

const SIGNED_OUT = 'compario_google_signed_out';

export function disableGoogleAutoSignIn() {
  // Restored sessions may never have loaded GIS, so keep the opt-out across reloads.
  localStorage.setItem(SIGNED_OUT, '1');
  window.google?.accounts?.id?.disableAutoSelect();
}

export function allowGoogleAutoSignIn() {
  localStorage.removeItem(SIGNED_OUT);
}

/** One attempt after session restoration. Google decides whether consent or a chooser is needed. */
export async function startGoogleOneTap(
  getConfig: () => Promise<{ googleClientId: string }>,
  signIn: (credential: string) => Promise<unknown>,
  signal: AbortSignal,
) {
  const stopped = () => signal.aborted || Boolean(localStorage.getItem(SIGNED_OUT));
  if (stopped()) return;
  const { googleClientId } = await getConfig();
  if (!googleClientId || stopped()) return;
  await loadGoogleIdentityScript();
  const id = window.google?.accounts?.id;
  if (!id || stopped()) return;

  let received = false;
  id.initialize({
    client_id: googleClientId,
    auto_select: true,
    callback: ({ credential }) => {
      if (received || !credential || stopped()) return;
      received = true;
      // A rejected credential must leave all manual sign-in options available.
      void signIn(credential).catch(() => {});
    },
  });
  signal.addEventListener('abort', () => id.cancel(), { once: true });
  id.prompt();
}

/** Open the Google OAuth account picker popup and resolve with an OAuth access token. */
export async function requestGoogleAccessToken(clientId: string): Promise<string> {
  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth client failed to initialize.');
  }

  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      callback: (response) => {
        if (response.error) {
          reject(new Error(response.error_description || response.error || 'Google sign-in failed.'));
          return;
        }
        if (!response.access_token) {
          reject(new Error('No access token returned by Google.'));
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          reject(new Error('Google sign-in window was closed before completing.'));
          return;
        }
        if (err.type === 'popup_failed_to_open') {
          reject(new Error('Popup was blocked by your browser. Please allow popups and try again.'));
          return;
        }
        reject(new Error(err.message || 'Google sign-in could not start.'));
      },
    });

    client.requestAccessToken({ prompt: 'select_account' });
  });
}
