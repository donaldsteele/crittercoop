import { showTab, type Route } from '../router';

const LINKS: { label: string; hash: string }[] = [
  { label: 'Yard', hash: '#/' },
  { label: 'Backpack', hash: '#/backpack' },
];

/**
 * A tab tap: a plain tap switches the screen in place (see showTab: a navigation per tab tap could freeze the screen
 * on some Android phones); a modified click keeps the link's own behavior. The backpack's links use it too.
 */
export function tabTap(hash: string): (e: MouseEvent) => void {
  return (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    showTab(hash);
  };
}

/** Bottom navigation: Yard · Backpack. Yard is current on the yard itself; every other screen sits in the backpack. */
export function NavBar({ current }: { current: Route['name'] }) {
  return (
    <nav class="navbar">
      {LINKS.map((l) => {
        const on = l.hash === '#/' ? current === 'home' : current !== 'home';
        return (
          <a key={l.hash} href={l.hash} class="notch" onClick={tabTap(l.hash)} aria-current={on ? 'page' : undefined}>
            {l.label}
          </a>
        );
      })}
    </nav>
  );
}
