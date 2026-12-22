// NAP login (OAuth2 "password" grant). Gets an access token with NAP_USERNAME / NAP_PASSWORD
// and renews it shortly before it expires. The token never leaves this server.

const cfg = {
  tokenUrl: process.env.NAP_TOKEN_URL || 'https://b2b.nap.si/uc/user/token',
  username: process.env.NAP_USERNAME ?? '',
  password: process.env.NAP_PASSWORD ?? '',
};

export const napConfigured = () => !!cfg.username && !!cfg.password;

let login = { token: '', expiresAt: 0 };

export async function accessToken(force = false) {
  if (!napConfigured()) throw new Error('NAP_USERNAME / NAP_PASSWORD not set in server/.env');
  if (!force && login.token && Date.now() < login.expiresAt - 60_000) return login.token;
  const res = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    // URLSearchParams encodes special characters in the password (&, +, = ...) correctly
    body: new URLSearchParams({ grant_type: 'password', username: cfg.username, password: cfg.password }),
    signal: AbortSignal.timeout(10_000),
  });
  // Never log the response body: on success it contains the token.
  if (!res.ok) throw new Error(`NAP login failed: HTTP ${res.status} (check NAP_USERNAME / NAP_PASSWORD)`);
  const json = await res.json();
  if (!json.access_token) throw new Error('NAP login: no access_token in response');
  const lifetimeSec = Number(json.expires_in) > 0 ? Number(json.expires_in) : 30 * 60;
  login = { token: json.access_token, expiresAt: Date.now() + lifetimeSec * 1000 };
  console.log(`[${new Date().toISOString()}] NAP login OK, token valid for ${Math.round(lifetimeSec / 60)} min`);
  return login.token;
}

/** Is the login set up and working? Used by /health. Never returns the token. */
export async function checkLogin() {
  try {
    await accessToken();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
