import { signal } from '@preact/signals';
import { record, screenName } from '../platform/diagnostics';
import { KITCHEN_GAMES } from '../data';
import type { GatherKey } from '../data';

export type JournalTab = 'species' | 'recipes' | 'trinkets' | 'family' | 'titles';
const JOURNAL_TABS: readonly string[] = ['recipes', 'trinkets', 'family', 'titles'] satisfies JournalTab[];

const GATHER_KEYS: readonly string[] = KITCHEN_GAMES.filter((g) => g.key !== 'stir').map((g) => g.key);

export type DuoGameKey = 'match' | 'copy' | 'bop';
const DUO_GAMES: readonly string[] = ['match', 'copy', 'bop'] satisfies DuoGameKey[];
const GAME_NIGHT_SCREENS = { join: 'gameNightJoin', host: 'gameNightHost', trophy: 'gameNightTrophy' } as const;

export type Route =
  | { name: 'home' } | { name: 'pet'; id: string } | { name: 'meadow' } | { name: 'adopt' }
  | { name: 'adoptCode'; code: string } | { name: 'share'; id: string } | { name: 'settings' }
  | { name: 'spar'; petId: string } | { name: 'sparCode'; code: string } | { name: 'quest'; id: string } | { name: 'note'; id: string }
  | { name: 'diary'; id: string } | { name: 'postcard'; id: string; entry?: number }
  | { name: 'play'; id: string } | { name: 'combine'; id: string }
  | { name: 'journal'; tab: JournalTab; focus?: string }
  | { name: 'kitchen' } | { name: 'kitchenGame'; game: GatherKey } | { name: 'cook'; dishId: number }
  | { name: 'moveSend' } | { name: 'moveReceive' }
  | { name: 'gameNight' } | { name: 'gameNightJoin' } | { name: 'gameNightHost' } | { name: 'gameNightTrophy' }
  | { name: 'joinCode'; code: string } | { name: 'trophyCode'; code: string } | { name: 'duoGame'; game: DuoGameKey }
  | { name: 'gift' } | { name: 'giftThanks'; reportId: string } | { name: 'giftCode'; code: string } | { name: 'teamCode'; code: string }
  | { name: 'festival' } | { name: 'decorate' } | { name: 'backpack' } | { name: 'devSprites' };

/**
 * Hash routes: `#/pet/<id>`, `#/meadow`, `#/adopt`, `#/adopt/<code>`, `#/share/<id>`, `#/settings`,
 * `#/spar/pet/<petId>`, `#/spar/<code>`, `#/quest/<id>`, `#/note/<id>`, `#/play/<id>`, `#/combine/<id>`,
 * `#/journal` (Species), `#/journal/recipes`, `#/journal/trinkets`, `#/journal/family`, `#/journal/family/<shortId>`, `#/journal/titles`,
 * `#/pet/<id>/diary`, `#/pet/<id>/postcard` and `#/pet/<id>/postcard/<index>`.
 * `#/kitchen`, `#/kitchen/<berry-patch|pond|forage>` and `#/kitchen/cook/<dishId>`.
 * `#/move/send` and `#/move/receive` (moving a coop to a new phone).
 * Game night: `#/gamenight`, `#/gamenight/<join|host|trophy>`, `#/gamenight/play/<match|copy|bop>`, `#/join/<code>` and
 * `#/trophy/<code>`.
 * Gifts: `#/gift`, `#/gift/thanks/<reportId>`, `#/gift/<code>` and `#/team/<code>`.
 * `#/festival` (this week's festival), `#/decorate` (decorating the coop yard) and `#/backpack` (the world with its
 * backpack open). Anything else is home: the walkable yard.
 */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/');
  if (parts.length === 3 && parts[0] === 'spar' && parts[1] === 'pet' && parts[2] !== '') {
    return { name: 'spar', petId: parts[2]! };
  }
  if (parts[0] === 'pet' && parts[1] && (parts.length === 3 || parts.length === 4)) {
    const id = parts[1];
    if (parts.length === 3 && parts[2] === 'diary') return { name: 'diary', id };
    if (parts.length === 3 && parts[2] === 'postcard') return { name: 'postcard', id };
    if (parts.length === 4 && parts[2] === 'postcard' && /^\d+$/.test(parts[3]!)) return { name: 'postcard', id, entry: Number(parts[3]) };
    return { name: 'home' };
  }
  if (parts.length === 3 && parts[0] === 'journal' && parts[1] === 'family' && parts[2] !== '') {
    return { name: 'journal', tab: 'family', focus: parts[2]! };
  }
  if (parts.length === 3 && parts[0] === 'kitchen' && parts[1] === 'cook') {
    return /^\d+$/.test(parts[2]!) ? { name: 'cook', dishId: Number(parts[2]) } : { name: 'home' };
  }
  if (parts.length === 3 && parts[0] === 'gamenight' && parts[1] === 'play') {
    return DUO_GAMES.includes(parts[2]!) ? { name: 'duoGame', game: parts[2] as DuoGameKey } : { name: 'home' };
  }
  if (parts.length === 2 && parts[0] === 'gamenight') {
    const key = parts[1]!;
    return Object.hasOwn(GAME_NIGHT_SCREENS, key) ? { name: GAME_NIGHT_SCREENS[key as keyof typeof GAME_NIGHT_SCREENS] } : { name: 'home' };
  }
  if (parts.length === 3 && parts[0] === 'gift' && parts[1] === 'thanks') {
    return parts[2] !== '' ? { name: 'giftThanks', reportId: parts[2]! } : { name: 'home' };
  }
  if (parts.length === 2 && parts[0] === 'move') {
    if (parts[1] === 'send') return { name: 'moveSend' };
    if (parts[1] === 'receive') return { name: 'moveReceive' };
    return { name: 'home' };
  }
  const [first = '', second, ...rest] = parts;
  if (rest.length > 0 || second === '') return { name: 'home' };
  if (second === undefined) {
    if (first === 'meadow') return { name: 'meadow' };
    if (first === 'adopt') return { name: 'adopt' };
    if (first === 'settings') return { name: 'settings' };
    if (first === 'journal') return { name: 'journal', tab: 'species' };
    if (first === 'kitchen') return { name: 'kitchen' };
    if (first === 'gamenight') return { name: 'gameNight' };
    if (first === 'gift') return { name: 'gift' };
    if (first === 'festival') return { name: 'festival' };
    if (first === 'decorate') return { name: 'decorate' };
    if (first === 'backpack') return { name: 'backpack' };
    return { name: 'home' };
  }
  if (first === 'pet') return { name: 'pet', id: second };
  if (first === 'share') return { name: 'share', id: second };
  if (first === 'quest') return { name: 'quest', id: second };
  if (first === 'note') return { name: 'note', id: second };
  if (first === 'play') return { name: 'play', id: second };
  if (first === 'combine') return { name: 'combine', id: second };
  if (first === 'kitchen') return GATHER_KEYS.includes(second) ? { name: 'kitchenGame', game: second as GatherKey } : { name: 'home' };
  if (first === 'journal') return JOURNAL_TABS.includes(second) ? { name: 'journal', tab: second as JournalTab } : { name: 'home' };
  if (first === 'adopt' || first === 'spar' || first === 'join' || first === 'trophy' || first === 'gift' || first === 'team') {
    // A tapped link can pick up the punctuation after it ("…CODE)."), as pasted text can.
    const code = second.replace(/[^A-Za-z0-9_-]+$/, '');
    if (code === '') return { name: 'home' };
    if (first === 'join') return { name: 'joinCode', code };
    if (first === 'trophy') return { name: 'trophyCode', code };
    if (first === 'gift') return { name: 'giftCode', code };
    if (first === 'team') return { name: 'teamCode', code };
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
  dropBackWatcher();
  if (location.hash !== hash) location.hash = hash;
  route.value = parseRoute(hash);
}

/**
 * Bottom-nav tab switches change the screen without a navigation: no hash change, no history entry.
 *
 * Why: on Chrome for Android a same-page navigation now also prepares the back-gesture animation, and on some phones
 * (seen on an Adreno 840, Chrome 158) the screen then stops updating for seconds, or until Back, while the page itself
 * keeps running. Freeze reports showed every freeze starting within a few ms of a nav-tap hashchange. Not navigating
 * for tab switches takes the app out of that path.
 *
 * Back still works: while a tab shows a screen other than the one the address names, a CloseWatcher (Chrome 120+)
 * catches the Back button and returns to that screen. Where CloseWatcher is missing, Back goes through history as usual.
 */
interface CloseWatcherLike { destroy(): void; onclose: (() => void) | null }
type CloseWatcherCtor = new () => CloseWatcherLike;
let backWatcher: CloseWatcherLike | null = null;

function dropBackWatcher(): void {
  const w = backWatcher;
  backWatcher = null;
  if (w) {
    w.onclose = null;
    w.destroy();
  }
}

if (hasWindow) {
  window.addEventListener('hashchange', dropBackWatcher);
  // A link to the screen the address already names fires no hashchange, yet after a tab switch another screen may be
  // showing: follow the link anyway.
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
    if (!a || e.defaultPrevented || a.getAttribute('href') !== location.hash) return;
    dropBackWatcher();
    route.value = parseRoute(location.hash);
  });
}

/** Show a bottom-nav tab's screen in place, without a navigation. */
export function showTab(hash: string): void {
  const next = parseRoute(hash);
  const fromAddress = parseRoute(location.hash);
  route.value = next;
  record('screen', `${screenName(hash)} (tab)`);
  if (next.name === fromAddress.name) {
    dropBackWatcher(); // the address already names this screen: Back can take its usual course
    return;
  }
  const Ctor = (window as unknown as { CloseWatcher?: CloseWatcherCtor }).CloseWatcher;
  if (!Ctor || backWatcher) return;
  try {
    const w = new Ctor();
    w.onclose = () => {
      if (backWatcher === w) backWatcher = null;
      route.value = parseRoute(location.hash);
    };
    backWatcher = w;
  } catch {
    // no watcher: Back uses history
  }
}
