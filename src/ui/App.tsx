import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';

const DEV_SPRITES_HASH = '#/dev/sprites';

/** Dev-only sprite gallery at #/dev/sprites; the import is dead code (and dropped) in production builds. */
function useDevGallery(): ComponentType | null {
  const [Gallery, setGallery] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV && location.hash === DEV_SPRITES_HASH) {
      void import('./dev/SpriteGallery').then((m) => setGallery(() => m.SpriteGallery));
    }
  }, []);
  return Gallery;
}

export function App() {
  const Gallery = useDevGallery();
  if (Gallery) return <Gallery />;
  return (
    <main>
      <h1>Critter Coop</h1>
    </main>
  );
}
