import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { escapedHashTarget } from './escapedHash';

const CODE = 'AQKhssPU5fbA_-4BAAECAAIAAABl';

describe('escapedHashTarget', () => {
  it('turns an escaped # in the path back into the hash route at /', () => {
    expect(escapedHashTarget(`/%23/adopt/${CODE}`)).toBe(`/#/adopt/${CODE}`);
    expect(escapedHashTarget(`/%23/spar/${CODE}`)).toBe(`/#/spar/${CODE}`);
    expect(escapedHashTarget(`/%2523/spar/${CODE}`)).toBe(`/#/spar/${CODE}`); // escaped twice
    expect(escapedHashTarget(`/%23/adopt/${CODE}).`)).toBe(`/#/adopt/${CODE}).`); // parseRoute tidies the end
  });

  it('accepts lowercase hex and a literal #/ that reached the path', () => {
    expect(escapedHashTarget(`/%23/settings`)).toBe('/#/settings');
    expect(escapedHashTarget(`/x/#/adopt/${CODE}`)).toBe(`/#/adopt/${CODE}`);
  });

  it('leaves ordinary paths alone', () => {
    expect(escapedHashTarget('/')).toBeNull();
    expect(escapedHashTarget('/index.html')).toBeNull();
    expect(escapedHashTarget('/adopt/abc')).toBeNull();
  });
});

describe('public/404.html', () => {
  const html = readFileSync(resolve(process.cwd(), 'public/404.html'), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;

  /** Run the page's script against a fake location and return where it sends the browser. */
  function landing(pathname: string, search = '', hash = ''): string {
    let target = '';
    runInNewContext(script, { location: { pathname, search, hash, replace: (to: string) => void (target = to) } });
    return target;
  }

  it('sends an escaped-hash link to the same hash route at /', () => {
    expect(landing(`/%23/adopt/${CODE}`)).toBe(`/#/adopt/${CODE}`);
    expect(landing(`/%23/spar/${CODE}`)).toBe(`/#/spar/${CODE}`);
    expect(landing(`/%2523/spar/${CODE}`)).toBe(`/#/spar/${CODE}`);
  });

  it('agrees with escapedHashTarget', () => {
    for (const path of [`/%23/adopt/${CODE}`, `/x/#/spar/${CODE}`, '/%23/settings', '/%2523/meadow']) {
      expect(landing(path)).toBe(escapedHashTarget(path));
    }
  });

  it('sends any other missing page home', () => {
    expect(landing('/nope')).toBe('/');
  });

  it('refers to no other origin', () => {
    expect(html).not.toMatch(/https?:\/\//);
  });
});
