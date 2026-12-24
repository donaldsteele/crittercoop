import { showTab, type Route } from '../router';

const LINKS: { label: string; hash: string; route: Route['name'][] }[] = [
  { label: 'Coop', hash: '#/', route: ['home', 'pet', 'share', 'spar', 'sparCode', 'quest', 'note', 'play', 'combine', 'diary', 'postcard', 'journal', 'kitchen', 'kitchenGame', 'cook', 'gameNight', 'gameNightJoin', 'gameNightHost', 'gameNightTrophy', 'trophyCode', 'joinCode', 'duoGame', 'gift', 'giftThanks', 'giftCode', 'teamCode'] },
  { label: 'Meadow', hash: '#/meadow', route: ['meadow'] },
  { label: 'Adopt', hash: '#/adopt', route: ['adopt', 'adoptCode'] },
  { label: 'Settings', hash: '#/settings', route: ['settings', 'moveSend', 'moveReceive'] },
];

/**
 * Bottom navigation: Coop · Meadow · Adopt · Settings. A plain tap switches the screen in place (see showTab: a
 * navigation per tab tap could freeze the screen on some Android phones); a modified click keeps the link's own behavior.
 */
export function NavBar({ current }: { current: Route['name'] }) {
  const tap = (hash: string) => (e: MouseEvent): void => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    showTab(hash);
  };
  return (
    <nav class="navbar">
      {LINKS.map((l) => (
        <a key={l.hash} href={l.hash} class="notch" onClick={tap(l.hash)} aria-current={l.route.includes(current) ? 'page' : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}
