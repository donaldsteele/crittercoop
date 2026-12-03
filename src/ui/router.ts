import { signal } from '@preact/signals';

export type JournalTab = 'species' | 'recipes' | 'trinkets' | 'family';
const JOURNAL_TABS: readonly string[] = ['recipes', 'trinkets', 'family'] satisfies JournalTab[];

export type Route =
  | { name: 'home' } | { name: 'pet'; id: string } | { name: 'meadow' } | { name: 'adopt' }
  | { name: 'adoptCode'; code: string } | { name: 'share'; id: string } | { name: 'settings' }
  | { name: 'spar'; petId: string } | { name: 'sparCode'; code: string } | { name: 'quest'; id: string } | { name: 'note'; id: string }
  | { name: 'play'; id: string } | { name: 'combine'; id: string }
  | { name: 'journal'; tab: JournalTab; focus?: string }
  | { name: 'devSprites' };

/**
 * Hash routes: `#/pet/<id>`, `#/meadow`, `#/adopt`, `#/adopt/<code>`, `#/share/<id>`, `#/settings`,
 * `#/spar/pet/<petId>`, `#/spar/<code>`, `#/quest/<id>`, `#/note/<id>`, `#/play/<id>`, `#/combine/<id>`,
 * `#/journal` (Species), `#/journal/recipes`, `#/journal/trinkets`, `#/journal/family` and `#/journal/family/<shortId>`.
 * Anything else is home.
 */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/');
  if (parts.length === 3 && parts[0] === 'spar' && parts[1] === 'pet' && parts[2] !== '') {
    return { name: 'spar', petId: parts[2]! };
  }
  if (parts.length === 3 && parts[0] === 'journal' && parts[1] === 'family' && parts[2] !== '') {
    return { name: 'journal', tab: 'family', focus: parts[2]! };
  }
  const [first = '', second, ...rest] = parts;
  if (rest.length > 0 || second === '') return { name: 'home' };
  if (second === undefined) {
    if (first === 'meadow') return { name: 'meadow' };
    if (first === 'adopt') return { name: 'adopt' };
    if (first === 'settings') return { name: 'settings' };
    if (first === 'journal') return { name: 'journal', tab: 'species' };
    return { name: 'home' };
  }
  if (first === 'pet') return { name: 'pet', id: second };
  if (first === 'share') return { name: 'share', id: second };
  if (first === 'quest') return { name: 'quest', id: second };
  if (first === 'note') return { name: 'note', id: second };
  if (first === 'play') return { name: 'play', id: second };
  if (first === 'combine') return { name: 'combine', id: second };
  if (first === 'journal') return JOURNAL_TABS.includes(second) ? { name: 'journal', tab: second as JournalTab } : { name: 'home' };
  if (first === 'adopt' || first === 'spar') {
    // A tapped link can pick up the punctuation after it ("…CODE)."), as pasted text can.
    const code = second.replace(/[^A-Za-z0-9_-]+$/, '');
    if (code === '') return { name: 'home' };
    return first === 'adopt' ? { name: 'adoptCode', code } : { name: 'sparCode', code };
  }
  if (import.meta.env.DEV && first === 'dev' && second === 'sprites') return { name: 'devSprites' };
  return { name: 'home' };
}
const hasWindow = typeof window !== 'undefined';
const route = signal<Route>(parseRoute(hasWindow ? location.hash : ''));

if (hasWindow) {
  window.addEventListener('hashchange', () => {
    route.value = parseRoute(location.hash);
  });
}

/** The current route; components re-render when it changes. */
export function useRoute(): Route {
  return route.value;
}

export function navigate(hash: string): void {
  if (location.hash !== hash) location.hash = hash;
  route.value = parseRoute(hash);
}
