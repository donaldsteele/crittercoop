import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Credentials {
  bluesky?: { handle: string; appPassword: string };
  mastodon?: { server: string; handle: string; accessToken: string };
  /** Why a platform is unavailable (never contains secrets). */
  reasons: { bluesky?: string; mastodon?: string };
}

/** Removes any known secret from a message. */
export function redact(msg: string, c: Credentials): string {
  let out = msg;
  for (const s of [c.bluesky?.appPassword, c.mastodon?.accessToken]) if (s) out = out.split(s).join('[redacted]');
  return out;
}

export function credentialsPath(): string {
  return process.env.CRITTERCOOP_SOCIAL_CREDENTIALS || join(homedir(), '.config', 'critter-coop', 'credentials.json');
}

const isUnset = (v: unknown): boolean => typeof v !== 'string' || v.trim() === '' || /^PASTE-.*-HERE$/i.test(v.trim());

/** Reads the credentials file. Never echoes its contents in errors. */
export function loadCredentials(path: string = credentialsPath()): Credentials {
  let mode: number;
  try {
    mode = statSync(path).mode;
  } catch {
    throw new Error(`No credentials file at ${path}. Create it (see tools/social-mcp/README.md), then run: chmod 600 ${path}`);
  }
  if (mode & 0o077) {
    throw new Error(
      `Refusing to start: ${path} is readable by group or others (mode ${(mode & 0o777).toString(8)}). Fix it with: chmod 600 ${path}`,
    );
  }
  let raw: any;
  try {
    raw = JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    throw new Error(`Credentials file ${path} is not valid JSON.`);
  }
  const out: Credentials = { reasons: {} };
  const b = raw?.bluesky;
  if (b && !isUnset(b.handle) && !isUnset(b.appPassword)) out.bluesky = { handle: String(b.handle).replace(/^@/, ''), appPassword: b.appPassword };
  else out.reasons.bluesky = 'not set up in the credentials file';
  const m = raw?.mastodon;
  if (m && !isUnset(m.server) && !isUnset(m.handle) && !isUnset(m.accessToken)) {
    let https = false;
    try {
      https = new URL(String(m.server)).protocol === 'https:';
    } catch {
      /* not a URL */
    }
    if (https) out.mastodon = { server: String(m.server).replace(/\/+$/, ''), handle: String(m.handle).replace(/^@/, ''), accessToken: m.accessToken };
    else out.reasons.mastodon = 'mastodon.server must be an https:// URL (the token is never sent over plain http)';
  } else out.reasons.mastodon = 'not set up in the credentials file';
  return out;
}
