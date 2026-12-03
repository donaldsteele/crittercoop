import type { Route } from '../router';

const LINKS: { label: string; hash: string; route: Route['name'][] }[] = [
  { label: 'Coop', hash: '#/', route: ['home', 'pet', 'share', 'spar', 'sparCode', 'quest', 'note', 'play', 'combine', 'journal'] },
  { label: 'Meadow', hash: '#/meadow', route: ['meadow'] },
  { label: 'Adopt', hash: '#/adopt', route: ['adopt', 'adoptCode'] },
  { label: 'Settings', hash: '#/settings', route: ['settings'] },
];

/** Bottom navigation: Coop · Meadow · Adopt · Settings. */
export function NavBar({ current }: { current: Route['name'] }) {
  return (
    <nav class="navbar">
      {LINKS.map((l) => (
        <a key={l.hash} href={l.hash} class="notch" aria-current={l.route.includes(current) ? 'page' : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}
