import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { sfx } from '../audio/sfx';
import type { CoopState } from '../core/types';
import { Banner } from './components/Banner';
import { NavBar } from './components/NavBar';
import { useRoute } from './router';
import type { Route } from './router';
import { CoopScreen } from './screens/CoopScreen';
import { NewerSave } from './screens/NewerSave';
import { Onboarding } from './screens/Onboarding';
import { MeadowScreen } from './screens/MeadowScreen';
import { PetScreen } from './screens/PetScreen';
import { SettingsScreen } from './screens/SettingsScreen';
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

// Placeholder for the screens Task 15 builds.
function ComingSoon({ route }: { route: Route }) {
  return (
    <main class="screen">
      <h2>Coming soon</h2>
      <NavBar current={route.name} />
    </main>
  );
}

function Screen({ route, c }: { route: Route; c: CoopState }) {
  if (route.name === 'home') return <CoopScreen c={c} />;
  if (route.name === 'pet') return <PetScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'meadow') return <MeadowScreen c={c} />;
  if (route.name === 'settings') return <SettingsScreen c={c} />;
  return <ComingSoon route={route} />;
}

export function App() {
  const route = useRoute();
  const c = coop.value;
  const muted = c?.settings.muted ?? false;
  useEffect(() => sfx.setMuted(muted), [muted]);
  if (route.name === 'devSprites') return <DevGallery />;
  if (storage.value === 'newer') return <NewerSave />;
  return (
    <>
      {storage.value === 'unavailable' && <Banner>{UNAVAILABLE}</Banner>}
      {onboarding.value || !c ? <Onboarding /> : <Screen route={route} c={c} />}
    </>
  );
}
