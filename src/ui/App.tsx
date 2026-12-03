import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import type { CoopState } from '../core/types';
import { Banner } from './components/Banner';
import { NavBar } from './components/NavBar';
import { useRoute } from './router';
import type { Route } from './router';
import { NewerSave } from './screens/NewerSave';
import { Onboarding } from './screens/Onboarding';
import { coop, onboarding, storage } from './state';

const UNAVAILABLE = "Progress can't be saved in this browser. Install the app or leave private browsing to keep your pets.";

/** Dev-only sprite gallery at #/dev/sprites; the import is dead code (and dropped) in production builds. */
function DevGallery() {
  const [Gallery, setGallery] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV) void import('./dev/SpriteGallery').then((m) => setGallery(() => m.SpriteGallery));
  }, []);
  return Gallery ? <Gallery /> : null;
}

// Placeholder screens until Tasks 13–15 build the real ones.
function Placeholder({ route, c }: { route: Route; c: CoopState }) {
  let body;
  if (route.name === 'pet') {
    const entry = c.pets[route.id];
    body = entry ? <h2>{entry.pet.name}</h2> : <p>That pet isn't here.</p>;
  } else if (route.name === 'home') {
    body = (
      <>
        <h2>{c.coopName}</h2>
        <ul>
          {Object.values(c.pets).map((e) => (
            <li key={e.pet.id}>
              <a href={`#/pet/${e.pet.id}`}>{e.pet.name}</a>
            </li>
          ))}
        </ul>
        {c.eggs.length > 0 && <p>Eggs: {c.eggs.length}</p>}
      </>
    );
  } else {
    body = <h2>Coming soon</h2>;
  }
  return (
    <main class="screen">
      {body}
      <NavBar current={route.name} />
    </main>
  );
}

export function App() {
  const route = useRoute();
  const c = coop.value;
  if (route.name === 'devSprites') return <DevGallery />;
  if (storage.value === 'newer') return <NewerSave />;
  return (
    <>
      {storage.value === 'unavailable' && <Banner>{UNAVAILABLE}</Banner>}
      {onboarding.value || !c ? <Onboarding /> : <Placeholder route={route} c={c} />}
    </>
  );
}
