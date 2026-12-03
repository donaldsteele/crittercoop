/**
 * Messengers sometimes escape the '#' in a share link (`https://crittercoop.com/%23/adopt/<code>`), which turns the
 * hash route into a path. Returns the hash form at `/` (`/#/adopt/<code>`) for such a path, or null.
 * public/404.html carries the same rule inline (its test checks they agree).
 */
export function escapedHashTarget(pathname: string): string | null {
  const m = /^.*?(?:%(?:25)*23|#)\/(.*)$/i.exec(pathname);
  return m ? `/#/${m[1]}` : null;
}
