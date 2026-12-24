import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { sfx } from '../audio/sfx';
import { sitterOn } from '../core/sitter';
import type { CoopState } from '../core/types';
import { Banner } from './components/Banner';
import { BondToast } from './components/BondToast';
import { TOAST_STACK_ID } from './components/EventToast';
import { GoalToast } from './components/GoalToast';
import { TitleToast } from './components/TitleToast';
import { FestivalToast } from './components/FestivalToast';
import { WelcomeToast } from './components/WelcomeToast';
import { CorruptSaveBanner } from './components/SaveRescue';
import { UpdatePrompt } from './components/UpdatePrompt';
import { useRoute } from './router';
import type { Route } from './router';
import { GiftLinkScreen } from './screens/GiftLinkScreen';
import { GiftScreen } from './screens/GiftScreen';
import { AdoptLinkScreen } from './screens/AdoptLinkScreen';
import { AdoptScreen } from './screens/AdoptScreen';
import { CombineScreen } from './screens/CombineScreen';
import { FestivalScreen } from './screens/FestivalScreen';
import { DecorateScreen } from './screens/DecorateScreen';
import { CookScreen, GatherScreen, KitchenScreen } from './screens/KitchenScreen';
import { DuoGameScreen } from './screens/DuoGameScreen';
import { GameNightScreen } from './screens/GameNightScreen';
import { HostGameNightScreen } from './screens/HostGameNightScreen';
import { JoinGameNightScreen, JoinLinkScreen } from './screens/JoinGameNightScreen';
import { JournalScreen } from './screens/JournalScreen';
import { MoveReceiveScreen } from './screens/MoveReceiveScreen';
import { MoveSendScreen } from './screens/MoveSendScreen';
import { NewerSave } from './screens/NewerSave';
import { Onboarding } from './screens/Onboarding';
import { MeadowScreen } from './screens/MeadowScreen';
import { NoteScreen } from './screens/NoteScreen';
import { DiaryScreen } from './screens/DiaryScreen';
import { PostcardScreen } from './screens/PostcardScreen';
import { PetScreen } from './screens/PetScreen';
import { PlayScreen } from './screens/PlayScreen';
import { QuestScreen } from './screens/QuestScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ShareScreen } from './screens/ShareScreen';
import { SitterScreen } from './screens/SitterScreen';
import { TeamLinkScreen } from './screens/TeamLinkScreen';
import { SparLinkScreen } from './screens/SparLinkScreen';
import { SparScreen } from './screens/SparScreen';
import { TrophyLinkScreen, TrophyScreen } from './screens/TrophyScreen';
import { clearPendingAdopt, clearPendingSpar } from './sharing';
import { useComfort } from './comfort';
import { coop, onboarding, storage } from './state';
import { WorldScreen } from './world/WorldScreen';

const UNAVAILABLE = "Progress can't be saved in this browser. Install the app or leave private browsing to keep your pets.";

/** Reachable while the pet sitter has the pets. Moving a coop is a Settings job, so its two screens count as Settings. */
const SITTER_OK: Route['name'][] = ['settings', 'moveSend', 'moveReceive'];

/** Dev-only sprite gallery at #/dev/sprites; the import is dead code (and dropped) in production builds. */
function DevGallery() {
  const [Gallery, setGallery] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (import.meta.env.DEV) void import('./dev/SpriteGallery').then((m) => setGallery(() => m.SpriteGallery));
  }, []);
  return Gallery ? <Gallery /> : null;
}

/** Screens for a ready coop. Adopt and spar links and the receive side of a move are routed in App, since they also work before there is a coop. */
function Screen({ route, c }: { route: Route; c: CoopState }) {
  if (route.name === 'pet') return <PetScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'diary') return <DiaryScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'postcard') return <PostcardScreen key={`${route.id}/${route.entry ?? ''}`} c={c} id={route.id} entry={route.entry} />;
  if (route.name === 'meadow') return <MeadowScreen c={c} />;
  if (route.name === 'settings') return <SettingsScreen c={c} />;
  if (route.name === 'share') return <ShareScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'moveSend') return <MoveSendScreen c={c} />;
  if (route.name === 'moveReceive') return <MoveReceiveScreen />;
  if (route.name === 'adopt') return <AdoptScreen />;
  if (route.name === 'quest') return <QuestScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'play') return <PlayScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'note') return <NoteScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'combine') return <CombineScreen key={route.id} c={c} id={route.id} />;
  if (route.name === 'journal') return <JournalScreen c={c} tab={route.tab} focus={route.focus} />;
  if (route.name === 'kitchen') return <KitchenScreen c={c} />;
  if (route.name === 'kitchenGame') return <GatherScreen key={route.game} game={route.game} />;
  if (route.name === 'cook') return <CookScreen key={route.dishId} c={c} dishId={route.dishId} />;
  if (route.name === 'spar') return <SparScreen key={route.petId} c={c} petId={route.petId} />;
  if (route.name === 'gameNight') return <GameNightScreen />;
  if (route.name === 'duoGame') return <DuoGameScreen key={route.game} c={c} game={route.game} />;
  if (route.name === 'gameNightJoin') return <JoinGameNightScreen c={c} />;
  if (route.name === 'gameNightHost') return <HostGameNightScreen c={c} />;
  if (route.name === 'gameNightTrophy') return <TrophyScreen />;
  if (route.name === 'trophyCode') return <TrophyLinkScreen key={route.code} code={route.code} />;
  if (route.name === 'joinCode') return <JoinLinkScreen />;
  if (route.name === 'festival') return <FestivalScreen c={c} />;
  if (route.name === 'decorate') return <DecorateScreen c={c} />;
  if (route.name === 'gift') return <GiftScreen c={c} />;
  if (route.name === 'giftThanks') return <GiftScreen key={route.reportId} c={c} thanksFor={route.reportId} />;
  // Home and the backpack share this one place, so the world (and its keeper) is kept when the backpack opens or closes.
  return <WorldScreen c={c} backpack={route.name === 'backpack'} />;
}

export function App() {
  const route = useRoute();
  const c = coop.value;
  const muted = c?.settings.muted ?? false;
  useEffect(() => sfx.setMuted(muted), [muted]);
  useComfort(c);
  // A code stashed for after onboarding only counts while its adopt or spar link is open.
  useEffect(() => {
    if (route.name !== 'adoptCode') clearPendingAdopt();
    if (route.name !== 'sparCode') clearPendingSpar();
  }, [route.name]);
  if (route.name === 'devSprites') return <DevGallery />;
  if (storage.value === 'newer') return <NewerSave />;
  return (
    <>
      <UpdatePrompt />
      <div class="toast-stack" id={TOAST_STACK_ID}>
        <GoalToast />
        <TitleToast />
        <FestivalToast />
        <BondToast />
        <WelcomeToast />
      </div>
      {storage.value === 'unavailable' && <Banner>{UNAVAILABLE}</Banner>}
      {storage.value === 'corrupt' && <CorruptSaveBanner />}
      {c && !onboarding.value && sitterOn(c) && !SITTER_OK.includes(route.name) ? (
        // Every screen but Settings and the move screens (part of Settings) waits behind the sitter; an adopt or spar link stays in the address and opens after "I'm back".
        <SitterScreen c={c} route={route} />
      ) : route.name === 'adoptCode' ? (
        <AdoptLinkScreen key={route.code} code={route.code} c={c} />
      ) : route.name === 'sparCode' ? (
        <SparLinkScreen key={route.code} code={route.code} c={c} />
      ) : route.name === 'giftCode' ? (
        <GiftLinkScreen key={route.code} code={route.code} c={c} />
      ) : route.name === 'teamCode' ? (
        <TeamLinkScreen key={route.code} code={route.code} c={c} />
      ) : route.name === 'moveReceive' ? (
        <MoveReceiveScreen />
      ) : onboarding.value || !c ? (
        <Onboarding />
      ) : (
        <Screen route={route} c={c} />
      )}
    </>
  );
}
