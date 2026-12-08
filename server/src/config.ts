import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

function bool(v: string | undefined): boolean | undefined {
  if (v == null || v === '') return undefined;
  return /^(1|true|yes|on)$/i.test(v);
}

/** Without SESSION_SECRET, generate one once and keep it in the data folder so sign-ins survive restarts. */
function generatedSecret(): string {
  const dir = path.resolve(process.env.DATA_DIR || './data');
  const file = path.join(dir, '.session-secret');
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
    const secret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, secret, { mode: 0o600 });
    return secret;
  } catch (err) {
    throw new Error(`Can't write to the data folder ${dir}. In Docker, set PUID/PGID to the folder's owner (Unraid: 99/100). ${(err as Error).message}`);
  }
}

function list(v: string | undefined): string[] {
  return (v || '').split(',').map((s) => s.trim()).filter(Boolean);
}

const googleClientId = process.env.GOOGLE_CLIENT_ID || '';
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
const msClientId = process.env.MICROSOFT_CLIENT_ID || '';
const msClientSecret = process.env.MICROSOFT_CLIENT_SECRET || '';
const port = Number(process.env.PORT || 8080);

export const config = {
  port,
  host: process.env.HOST || '0.0.0.0',
  // Only believe X-Forwarded-* headers from proxies on this machine or the local network, so nobody on the
  // internet can fake their address or protocol. Set TRUST_PROXY to a list of IPs/CIDRs to change it.
  trustProxy: (process.env.TRUST_PROXY || 'loopback,linklocal,uniquelocal').split(',').map((s) => s.trim()).filter(Boolean),
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  dataDir: path.resolve(process.env.DATA_DIR || './data'),
  sessionSecret: process.env.SESSION_SECRET && process.env.SESSION_SECRET !== 'change-me'
    ? process.env.SESSION_SECRET
    : generatedSecret(),
  google: googleClientId && googleClientSecret ? { clientId: googleClientId, clientSecret: googleClientSecret } : null,
  // Outlook / Microsoft 365 calendars (two-way calendar sync only, not sign-in). See docs/calendar-sync.md.
  microsoft: msClientId && msClientSecret ? { clientId: msClientId, clientSecret: msClientSecret, tenant: process.env.MICROSOFT_TENANT || 'common' } : null,
  // Name-only "quick sign-in" for parents: off, lan (home network addresses only) or anywhere. Admins can change it in the app.
  // ALLOW_LOCAL_LOGIN=true from older versions now means "lan".
  localLogin: process.env.LOCAL_LOGIN
    || (bool(process.env.ALLOW_LOCAL_LOGIN) === false ? 'off' : bool(process.env.ALLOW_LOCAL_LOGIN) ? 'lan' : null)
    || (googleClientId && googleClientSecret ? 'off' : 'lan'),
  // Lets quick sign-in open a server admin's account from the network again. Only for getting back in: turn it off after.
  adminQuickSignin: bool(process.env.ADMIN_QUICK_SIGNIN) === true,
  // Who may create an account: open, invite (needs a home join code) or closed. The first account is always allowed.
  signupMode: process.env.SIGNUP_MODE || 'invite',
  // Any OpenID Connect provider (Authentik, Authelia, Keycloak, Pocket ID, Zitadel...), next to Google.
  oidc: process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID
    ? {
      issuer: process.env.OIDC_ISSUER,
      clientId: process.env.OIDC_CLIENT_ID,
      clientSecret: process.env.OIDC_CLIENT_SECRET || '',
      name: process.env.OIDC_NAME || 'single sign-on',
      scopes: process.env.OIDC_SCOPES || 'openid email profile',
    }
    : null,
  // Trust a username header from a reverse proxy that already signed the person in (TinyAuth, Authelia, Authentik
  // outposts, oauth2-proxy...). Only honored on requests that come straight from FORWARD_AUTH_TRUSTED addresses.
  forwardAuth: process.env.FORWARD_AUTH_HEADER
    ? {
      userHeader: process.env.FORWARD_AUTH_HEADER.toLowerCase(),
      emailHeader: (process.env.FORWARD_AUTH_EMAIL_HEADER || 'remote-email').toLowerCase(),
      nameHeader: (process.env.FORWARD_AUTH_NAME_HEADER || 'remote-name').toLowerCase(),
      // Default: this machine and Docker networks (where a proxy container lives), not every LAN device, which could
      // otherwise send the header straight to the published port and sign in as anyone.
      trusted: list(process.env.FORWARD_AUTH_TRUSTED || 'loopback,docker'),
    }
    : null,
  // Fallback time zone for homes whose browser didn't say (each home stores its own).
  defaultTimezone: process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  // App files (Windows EXE, Android APK...) the server offers on its /download page. Drop them in this folder.
  downloadsDir: path.resolve(process.env.DOWNLOADS_DIR || path.join(process.env.DATA_DIR || './data', 'downloads')),
  // Where the /download page sends people when the folder has no file for their device: the newest GitHub release
  // by default, or "off". The release workflow publishes copies with fixed names so these links never go stale.
  downloadsFallback: process.env.DOWNLOADS_FALLBACK === 'off' ? null
    : (process.env.DOWNLOADS_FALLBACK || 'https://github.com/Spacegoose02/Den-Duty/releases/latest/download').replace(/\/$/, ''),
  webDist: path.resolve(process.env.WEB_DIST || fileURLToPath(new URL('../../web/dist', import.meta.url))),
};
