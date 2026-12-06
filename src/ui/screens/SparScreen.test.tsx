import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { adopt, makeShare, movePet, newCoop, tick } from '../../core/coop';
import { testEnv } from '../../core/env';
import { decodeAnyCode, encodeEntryCode, encodeSparCode, extractLink } from '../../core/sharecode';
import { makeSparPayload } from '../../core/sparOps';
import { simulateSpar } from '../../core/spar';
import type { CoopState } from '../../core/types';
import { FOODS, LEAGUE, TUNING } from '../../data';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave } from '../../store/save';
import { App } from '../App';
import { navigate } from '../router';
import { LOCKED_SPAR_KEY, PENDING_SPAR_KEY } from '../sharing';
import { boot, coop, createCoop, onboarding, resetState, runOp, runTick } from '../state';

const fake = vi.hoisted(() => ({
  instances: [] as { onDecode: (r: { data: string }) => void }[],
}));

vi.mock('qr-scanner', async () => {
  const { vi: v } = await import('vitest');
  class FakeScanner {
    static hasCamera = v.fn(async () => true);
    start = v.fn(() => Promise.resolve());
    stop = v.fn();
    destroy = v.fn();
    constructor(_video: HTMLVideoElement, public onDecode: (r: { data: string }) => void) {
      fake.instances.push(this);
    }
  }
  return { default: FakeScanner };
});

const T0 = Date.UTC(2026, 2, 14);
const HOUR = 3_600_000;

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  fake.instances.length = 0;
  resetState();
  resetSaveStore();
  await clear(saveStore());
  sessionStorage.clear();
  localStorage.clear();
  location.hash = '';
});

afterEach(() => {
  cleanup();
  resetState();
  vi.unstubAllGlobals();
});

/** Another coop ("Sunny barn") with one hatched pet. */
function friendCoop(): { coop: CoopState; env: ReturnType<typeof testEnv> } {
  const env = testEnv(T0 - HOUR, 99);
  const made = newCoop('Sunny barn', env);
  if (!made.ok) throw new Error('newCoop failed');
  env.advance(TUNING.hatchMs);
  return { coop: tick(made.coop, env).coop, env };
}

/** A friend's spar code, locked with the plan Pounce, Guard, Trick: an opener, or a reply to `replyTo`. */
function friendSparCode(replyTo = 0) {
  const { coop: c, env } = friendCoop();
  const pet = Object.values(c.pets)[0]!.pet;
  const payload = makeSparPayload(c, pet.id, ['pounce', 'guard', 'trick'], env, replyTo);
  return { code: encodeSparCode(payload), payload, pet };
}

/** Boot a coop ("Moon barn") with its starter pet, `hours` after it hatched. */
async function bootWithCoop(hours = 1) {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  env.advance(hours * HOUR);
  const id = Object.keys(coop.value!.pets)[0]!;
  return { env, id, pet: coop.value!.pets[id]!.pet };
}

/** Adopt a copy of the friend's pet as a second Coop pet. */
async function addSecondPet() {
  const { coop: c, env } = friendCoop();
  const pet = Object.values(c.pets)[0]!.pet;
  const code = makeShare(c, pet.id, 'copy', env).code;
  const d = decodeAnyCode(code);
  if (!d.ok || d.kind === 'spar') throw new Error('bad copy code');
  const r = await runOp((s, e) => adopt(s, d.payload, e));
  if (!r.ok) throw new Error(r.error);
  return pet;
}

const specials = (c: CoopState): number => FOODS.filter((f) => !f.basic).reduce((n, f) => n + (c.inventory[f.id] ?? 0), 0);

async function lockFriendPlan(): Promise<string> {
  fireEvent.click(screen.getByRole('button', { name: /Friend nearby/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Lock plan' }));
  const link = await screen.findByTestId('spar-link');
  return link.textContent!.trim();
}

/** The payload behind a spar link shown on screen. */
function sparPayloadOf(link: string) {
  const d = decodeAnyCode(extractLink(link)!.code);
  if (!d.ok || d.kind !== 'spar') throw new Error('bad spar link');
  return d.payload;
}

const WRONG_REPLY = 'This code answers a different plan. Swap new codes to spar.';

function pasteLink(text: string): void {
  fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Spar from link' }));
}

describe('Spar button on the pet screen', () => {
  it('opens the spar screen when the pet can spar', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Spar' }));
    await waitFor(() => expect(location.hash).toBe(`#/spar/pet/${id}`));
    expect(await screen.findByRole('button', { name: /Round 1/ })).toBeTruthy();
  });

  it('is disabled while the pet is asleep', async () => {
    const { id, pet } = await bootWithCoop();
    navigate(`#/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Rest' }));
    await waitFor(() => expect(screen.getByText(`${pet.name} is asleep`)).toBeTruthy());
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Spar' }).disabled).toBe(true);
  });

  it('is disabled when the pet is too tired', async () => {
    const { id, pet } = await bootWithCoop(30);
    navigate(`#/pet/${id}`);
    render(<App />);
    expect(screen.getByText(`${pet.name} is too tired. Cook a treat in the Kitchen?`)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Spar' }).disabled).toBe(true);
  });

  it('is disabled while the pet rests in the Meadow', async () => {
    const { id, pet } = await bootWithCoop();
    navigate(`#/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'To Meadow' }));
    await waitFor(() => expect(coop.value!.pets[id]!.life.place).toBe('meadow'));
    navigate(`#/pet/${id}`);
    await waitFor(() => expect(screen.getByText(new RegExp(`^${pet.name} is resting in the Meadow`))).toBeTruthy());
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Spar' }).disabled).toBe(true);
  });

  it('shows the ribbon count on the trait card', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/pet/${id}`);
    render(<App />);
    expect(screen.getByText('Ribbons: 0')).toBeTruthy();
  });
});

describe('SparScreen', () => {
  it('runs a practice spar: playback, Skip, then the result, with needs, w/l and the reward saved', async () => {
    const { id } = await bootWithCoop();
    const other = await addSecondPet();
    const before = coop.value!;
    navigate(`#/spar/pet/${id}`);
    render(<App />);

    // The plan slots cycle Pounce → Guard → Trick.
    const slot = screen.getByRole('button', { name: 'Round 1: Pounce' });
    fireEvent.click(slot);
    expect(screen.getByRole('button', { name: 'Round 1: Guard' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Practice/ }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(other.name) }));
    fireEvent.click(screen.getByRole('button', { name: 'Start spar' }));

    expect(await screen.findByTestId('narration')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rematch' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(within(screen.getByTestId('spar-rounds')).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(/^\+1 /)).toBeTruthy();

    const after = coop.value!;
    const mine = after.pets[id]!.life;
    const theirs = after.pets[other.id]!.life;
    expect(mine.spar!.w + mine.spar!.l).toBe(1);
    expect(theirs.spar!.w + theirs.spar!.l).toBe(1);
    expect(mine.spar!.ribbons).toBe(0);
    expect(mine.needs.energy).toBeLessThan(before.pets[id]!.life.needs.energy);
    // A spar goal rolled for today may also pay 2 of a special food, so count the spar reward apart from it.
    const goalFoods = 2 * (after.goals?.items.filter((i) => i.done).length ?? 0);
    expect(specials(after) - goalFoods).toBe(specials(before) + 1);

    const saved = await loadSave();
    if (saved.status !== 'ok') throw new Error('not saved');
    expect(saved.save.coop.pets[id]!.life.spar).toEqual(mine.spar);
    expect(saved.save.coop.inventory).toEqual(after.inventory);

    fireEvent.click(screen.getByRole('button', { name: 'Rematch' }));
    expect(await screen.findByRole('button', { name: 'Start spar' })).toBeTruthy();
  });

  it('refuses your own code, pasted or scanned', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const link = await lockFriendPlan();
    expect(extractLink(link)?.route).toBe('spar');
    pasteLink(link);
    expect(await screen.findByText("That's your own spar code.")).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Scan friend' }));
    await waitFor(() => expect(fake.instances).toHaveLength(1));
    fake.instances[0]!.onDecode({ data: link });
    expect(await screen.findByText("That's your own spar code.")).toBeTruthy();
    expect(coop.value!.sparSeen).toEqual([]);
  });

  it('refuses a pet code pasted into Spar', async () => {
    const { id } = await bootWithCoop();
    const { coop: c, env } = friendCoop();
    const code = makeShare(c, Object.keys(c.pets)[0]!, 'copy', env).code;
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    pasteLink(`http://localhost/#/adopt/${code}`);
    expect(await screen.findByText("That's a pet code. Open it from Adopt.")).toBeTruthy();
  });

  it('refuses a Game night entry code pasted into Spar', async () => {
    const { id } = await bootWithCoop();
    const { coop: c } = friendCoop();
    const pet = Object.values(c.pets)[0]!.pet;
    const code = encodeEntryCode({ pet, senderCoopId: c.coopId, senderCoopName: c.coopName, nonce: 9 });
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    pasteLink(`http://localhost/#/join/${code}`);
    expect(await screen.findByText("That's a Game night code. Open Game night to use it.")).toBeTruthy();
    expect(coop.value!.sparSeen).toEqual([]);
  });

  it("fights a friend's scanned code and saves them as a rival", async () => {
    const { id } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    fireEvent.click(screen.getByRole('button', { name: 'Scan friend' }));
    await waitFor(() => expect(fake.instances).toHaveLength(1));
    fake.instances[0]!.onDecode({ data: `https://crittercoop.com/#/spar/${friend.code}` });
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(coop.value!.rivals!.map((r) => r.petId)).toEqual([friend.pet.id]);
  });

  it('keeps your locked code on the friend result, in case they have not scanned it yet', async () => {
    const { id } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const link = await lockFriendPlan();
    expect(sparPayloadOf(link).replyTo).toBe(0); // a lock made here is an opener
    pasteLink(friend.code);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(screen.getByText("If Sunny barn hasn't scanned yours yet, show them this.")).toBeTruthy();
    expect(screen.getByTestId('spar-link').textContent!.trim()).toBe(link);
  });

  it('fights a reply to your locked plan', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const mine = sparPayloadOf(await lockFriendPlan());
    const reply = friendSparCode(mine.nonce);
    pasteLink(reply.code);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(coop.value!.sparSeen).toEqual([simulateSpar(mine, reply.payload).key]);
  });

  it('refuses a reply to a different plan', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const mine = sparPayloadOf(await lockFriendPlan());
    pasteLink(friendSparCode((mine.nonce + 1) >>> 0).code);
    expect(await screen.findByText(WRONG_REPLY)).toBeTruthy();
    expect(coop.value!.sparSeen ?? []).toEqual([]);
  });

  it('a repeat fight shows the replay message and changes nothing', async () => {
    const { id } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const link = await lockFriendPlan();
    // Mark this exact fight as already applied, as if it ran in another tab.
    const mine = decodeAnyCode(extractLink(link)!.code);
    if (!mine.ok || mine.kind !== 'spar') throw new Error('bad own code');
    const key = simulateSpar(mine.payload, friend.payload).key;
    await runOp((c) => ({ ok: true, coop: { ...c, sparSeen: [key] } }));
    const before = coop.value!;

    pasteLink(friend.code);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByText("You've already had this fight. Here's the replay.")).toBeTruthy();
    expect(coop.value).toBe(before);
  });
});

describe('locked friend plans', () => {
  it('a lock survives leaving the screen, and Start over drops it', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const link = await lockFriendPlan();
    expect(JSON.parse(localStorage.getItem(LOCKED_SPAR_KEY)!).petId).toBe(id);
    navigate(`#/pet/${id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Spar' }));
    expect((await screen.findByTestId('spar-link')).textContent!.trim()).toBe(link);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'Lock plan' })).toBeTruthy();
  });

  it("opening the friend's link after locking watches the same fight with the locked plan", async () => {
    const { id } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const link = await lockFriendPlan();
    const mine = decodeAnyCode(extractLink(link)!.code);
    if (!mine.ok || mine.kind !== 'spar') throw new Error('bad own code');

    navigate(`#/spar/${friend.code}`); // the camera app opened the friend's QR
    fireEvent.click(await screen.findByRole('button', { name: /Watch with your locked plan/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(coop.value!.sparSeen).toEqual([simulateSpar(mine.payload, friend.payload).key]);
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).toBeNull();
    // Your locked code stays on the result, in case the friend has not scanned it yet.
    expect(screen.getByText("If Sunny barn hasn't scanned yours yet, show them this.")).toBeTruthy();
    expect(screen.getByTestId('spar-link').textContent!.trim()).toBe(link);
  });

  it("the camera opening the friend's reply to your lock plays that fight at once", async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const link = await lockFriendPlan();
    const mine = sparPayloadOf(link);
    const reply = friendSparCode(mine.nonce);

    navigate(`#/spar/${reply.code}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(coop.value!.sparSeen).toEqual([simulateSpar(mine, reply.payload).key]);
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pick a different plan' })).toBeNull();
    expect(screen.getByTestId('spar-link').textContent!.trim()).toBe(link);
  });

  it('a reply opened with no lock is refused', async () => {
    await bootWithCoop();
    const reply = friendSparCode(0x1234abcd);
    navigate(`#/spar/${reply.code}`);
    render(<App />);
    expect(await screen.findByText(WRONG_REPLY)).toBeTruthy();
    expect(screen.queryByText(/Pick a pet to spar with/)).toBeNull();
    expect(coop.value!.sparSeen ?? []).toEqual([]);
  });

  it('a reply opened with a different lock is refused and keeps the lock', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    const mine = sparPayloadOf(await lockFriendPlan());
    navigate(`#/spar/${friendSparCode((mine.nonce + 1) >>> 0).code}`);
    expect(await screen.findByText(WRONG_REPLY)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Watch with your locked plan/ })).toBeNull();
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).not.toBeNull();
  });

  it('picking a different plan warns that the friend saw another fight', async () => {
    const { id } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    navigate(`#/spar/${friend.code}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Pick a different plan' }));
    expect(screen.getByText('This starts a different fight from the one your friend saw.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(`Pick a pet to spar with ${friend.pet.name}`)).toBeTruthy();
  });

  it('a fight with a different plan also drops the lock', async () => {
    const { id, pet } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    navigate(`#/spar/${friend.code}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Pick a different plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(pet.name) }));
    fireEvent.click(await screen.findByRole('button', { name: 'Lock plan' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).toBeNull();
  });

  it('forgets a lock whose pet went to the Meadow', async () => {
    const { id } = await bootWithCoop();
    await addSecondPet(); // the coop still has a pet to pick
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    await runOp((c, e) => movePet(c, id, 'meadow', e));
    navigate(`#/spar/${friend.code}`);
    expect(await screen.findByText(`Pick a pet to spar with ${friend.pet.name}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Watch with your locked plan/ })).toBeNull();
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).toBeNull();
  });

  it('forgets a malformed lock', async () => {
    await bootWithCoop();
    const friend = friendSparCode();
    localStorage.setItem(LOCKED_SPAR_KEY, '{not json');
    navigate(`#/spar/${friend.code}`);
    render(<App />);
    expect(await screen.findByText(`Pick a pet to spar with ${friend.pet.name}`)).toBeTruthy();
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).toBeNull();
  });

  it('forgets a lock older than 30 minutes', async () => {
    const { id, env } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    env.advance(31 * 60_000);
    navigate(`#/spar/${friend.code}`);
    expect(await screen.findByText(`Pick a pet to spar with ${friend.pet.name}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Watch with your locked plan/ })).toBeNull();
    expect(localStorage.getItem(LOCKED_SPAR_KEY)).toBeNull();
  });

  it("refuses a friend's code already used in another fight", async () => {
    const { id } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    await lockFriendPlan();
    pasteLink(friend.code);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Rematch' }));
    await lockFriendPlan();
    pasteLink(friend.code);
    expect(await screen.findByText("You've already sparred with this code. Swap new codes for a rematch.")).toBeTruthy();
    expect(coop.value!.sparSeen).toHaveLength(1);
  });
});

describe('SparLinkScreen', () => {
  it('a pet code opened on #/spar/ points to Adopt', async () => {
    await bootWithCoop();
    const { coop: c, env } = friendCoop();
    const code = makeShare(c, Object.keys(c.pets)[0]!, 'copy', env).code;
    navigate(`#/spar/${code}`);
    render(<App />);
    expect(screen.getByText("That's a pet code. Open it from Adopt.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open in Adopt' }));
    await waitFor(() => expect(location.hash).toBe(`#/adopt/${code}`));
  });

  it('fights from a link and then shows your code for the friend', async () => {
    const { pet } = await bootWithCoop();
    const friend = friendSparCode();
    navigate(`#/spar/${friend.code}`);
    render(<App />);
    expect(screen.getByText('From Sunny barn')).toBeTruthy();
    expect(screen.getByText(`Pick a pet to spar with ${friend.pet.name}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(pet.name) }));
    fireEvent.click(await screen.findByRole('button', { name: 'Lock plan' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(screen.getByText('Show your code to Sunny barn so they can watch too.')).toBeTruthy();
    const link = screen.getByTestId('spar-link').textContent!;
    expect(extractLink(link)?.route).toBe('spar');
    // The code answers the friend's opener.
    expect(sparPayloadOf(link).replyTo).toBe(friend.payload.nonce);
    expect(coop.value!.sparSeen).toHaveLength(1);
  });

  it('shows the broken message for a corrupt code', async () => {
    await bootWithCoop();
    navigate(`#/spar/${friendSparCode().code.slice(0, -3)}AAA`);
    render(<App />);
    expect(screen.getByText('This code looks broken.')).toBeTruthy();
  });

  it('refuses your own spar code', async () => {
    const { id, env } = await bootWithCoop();
    const own = encodeSparCode(makeSparPayload(coop.value!, id, ['guard', 'guard', 'guard'], env));
    navigate(`#/spar/${own}`);
    render(<App />);
    expect(screen.getByText("That's your own spar code.")).toBeTruthy();
  });

  it('keeps a pending spar link through onboarding', async () => {
    const env = testEnv(T0, 3);
    await boot(env);
    const friend = friendSparCode();
    navigate(`#/spar/${friend.code}`);
    render(<App />);
    await waitFor(() => expect(screen.getByLabelText('Name your coop')).toBeTruthy());
    expect(sessionStorage.getItem(PENDING_SPAR_KEY)).toBe(friend.code);
    await createCoop('Moon barn');
    env.advance(TUNING.hatchMs);
    await runTick();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByText(`Pick a pet to spar with ${friend.pet.name}`)).toBeTruthy());
    expect(location.hash).toBe(`#/spar/${friend.code}`);
    expect(sessionStorage.getItem(PENDING_SPAR_KEY)).toBeNull();
  });

  it('forgets a pending spar link when the user leaves it', async () => {
    await boot(testEnv(T0, 3));
    navigate(`#/spar/${friendSparCode().code}`);
    render(<App />);
    await waitFor(() => expect(sessionStorage.getItem(PENDING_SPAR_KEY)).not.toBeNull());
    navigate('#/');
    await waitFor(() => expect(sessionStorage.getItem(PENDING_SPAR_KEY)).toBeNull());
  });
});

describe('spar codes on the Adopt screens', () => {
  it('a spar code opened on #/adopt/ points to Spar', async () => {
    await bootWithCoop();
    const { code } = friendSparCode();
    navigate(`#/adopt/${code}`);
    render(<App />);
    expect(screen.getByText("That's a spar code. Open it from Spar.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open in Spar' }));
    await waitFor(() => expect(location.hash).toBe(`#/spar/${code}`));
  });

  it('a spar link pasted into Adopt points to Spar', async () => {
    await bootWithCoop();
    const { code } = friendSparCode();
    navigate('#/adopt');
    render(<App />);
    fireEvent.input(screen.getByLabelText('Paste link'), { target: { value: `https://crittercoop.com/#/spar/${code}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt from link' }));
    expect(await screen.findByText("That's a spar code. Open it from Spar.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open in Spar' }));
    await waitFor(() => expect(location.hash).toBe(`#/spar/${code}`));
  });
});

/** Put the starter pet at a league state, with top stats so its fights are won. */
async function setLeague(id: string, league?: { tier: number; beaten: number[] }, power = 100): Promise<void> {
  const r = await runOp((s) => {
    const e = s.pets[id]!;
    const stats = { brawn: power, speed: power, wits: power, charm: power };
    return {
      ok: true,
      coop: { ...s, pets: { ...s.pets, [id]: { pet: { ...e.pet, stats }, life: { ...e.life, ...(league ? { league } : {}) } } } },
    };
  });
  if (!r.ok) throw new Error('setLeague failed');
}

const MOVE_ORDER = ['Pounce', 'Guard', 'Trick'] as const;
const moveButton = (name: string): HTMLButtonElement => screen.getByRole<HTMLButtonElement>('button', { name });

/** Pick one move, skip that round's playback and wait for the next pick (or the finale). */
async function playRound(name: string): Promise<void> {
  await waitFor(() => expect(moveButton(name).disabled).toBe(false));
  fireEvent.click(moveButton(name));
  fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
}

/** Play all three rounds round by round, skip the finale, and land on the result card. */
async function playFight(moves: readonly (typeof MOVE_ORDER)[number][] = ['Pounce', 'Guard', 'Trick']): Promise<void> {
  for (const m of moves) await playRound(m);
  await waitFor(() => {
    const skip = screen.queryByRole('button', { name: 'Skip' });
    if (skip) fireEvent.click(skip);
    expect(screen.queryByRole('heading', { name: / wins!$/ })).toBeTruthy();
  });
}

describe('League and Sparring partner', () => {
  it('offers League and Sparring partner next to the other opponents', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    expect(screen.getByRole('button', { name: /^League/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Sparring partner/ })).toBeTruthy();
  });

  it('shows Tier 1 Sprout with its three opponents and the locked tiers', async () => {
    const { id } = await bootWithCoop();
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^League/ }));
    expect(screen.getByText('Tier 1 Sprout')).toBeTruthy();
    const names = LEAGUE.filter((o) => o.tier === 1);
    expect(names).toHaveLength(3);
    for (const o of names) expect(screen.getByRole('button', { name: new RegExp(`^${o.pet.name}`) })).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Tier 2 Pebble, locked' }).disabled).toBe(true);
    // An opponent's card shows its traits.
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${names[0]!.pet.name}`) }));
    expect(screen.getByLabelText(`About ${names[0]!.pet.name}`)).toBeTruthy();
  });

  it('fights a league opponent to a result and shows the first-win ribbon', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id);
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^League/ }));
    const o = LEAGUE[0]!;
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${o.pet.name}`) }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    await playFight();
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(screen.getByText(`First win against ${o.pet.name}: +1 ribbon`)).toBeTruthy();
    expect(coop.value!.pets[id]!.life.league!.beaten).toEqual([0]);
  });

  it('announces the next tier when a win completes one', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id, { tier: 1, beaten: [0, 1] });
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^League/ }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${LEAGUE[2]!.pet.name}`) }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    await playFight();
    expect(await screen.findByText('Tier 2 Pebble unlocked!')).toBeTruthy();
  });

  it('fights a Sparring partner with no ribbon line, and a rematch keeps the same partner', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id);
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^Sparring partner/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    await playFight();
    expect(await screen.findByRole('heading', { name: / wins!$/ })).toBeTruthy();
    expect(screen.queryByText(/ribbon/)).toBeNull();
    const rounds = screen.getByTestId('spar-rounds');
    const names = [...rounds.querySelectorAll('[data-name]')].map((n) => (n as HTMLElement).dataset.name);
    fireEvent.click(screen.getByRole('button', { name: 'Rematch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    await playFight();
    await screen.findByRole('heading', { name: / wins!$/ });
    const again = [...screen.getByTestId('spar-rounds').querySelectorAll('[data-name]')].map((n) => (n as HTMLElement).dataset.name);
    expect(new Set(again)).toEqual(new Set(names));
  });

  async function fightLeague(id: string, index: number): Promise<void> {
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^League/ }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${LEAGUE[index]!.pet.name}`) }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    await playFight();
    await screen.findByRole('heading', { name: / wins!$/ });
  }

  it('shows no ribbon line for a win against an already-beaten opponent', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id, { tier: 1, beaten: [0] });
    await fightLeague(id, 0);
    expect(screen.queryByText(/ribbon/)).toBeNull();
    expect(coop.value!.pets[id]!.life.league!.beaten).toEqual([0]);
  });

  it('shows no ribbon line for a loss', async () => {
    const { id } = await bootWithCoop();
    const top = LEAGUE.filter((o) => o.tier === 8)[0]!.index;
    await setLeague(id, { tier: 8, beaten: [] }, 0);
    await fightLeague(id, top);
    expect(coop.value!.pets[id]!.life.spar!.l).toBe(1);
    expect(screen.queryByText(/ribbon/)).toBeNull();
  });

  it('crowns a champion when the last tier-8 opponent falls', async () => {
    const { id, pet } = await bootWithCoop();
    const t8 = LEAGUE.filter((o) => o.tier === 8);
    await setLeague(id, { tier: 8, beaten: [t8[0]!.index, t8[1]!.index] });
    await fightLeague(id, t8[2]!.index);
    expect(screen.getByText(`${pet.name} is a League Champion!`)).toBeTruthy();
    expect(coop.value!.pets[id]!.life.league!.champion).toBe(true);
  });

  it('shows the new tier opponents after a tier-up and Rematch', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id, { tier: 1, beaten: [0, 1] });
    await fightLeague(id, 2);
    await screen.findByText('Tier 2 Pebble unlocked!');
    fireEvent.click(screen.getByRole('button', { name: 'Rematch' }));
    fireEvent.click(screen.getByRole('button', { name: /^League/ }));
    expect(screen.getByText('Tier 2 Pebble')).toBeTruthy();
    for (const o of LEAGUE.filter((x) => x.tier === 2)) expect(screen.getByRole('button', { name: new RegExp(`^${o.pet.name}`) })).toBeTruthy();
  });

  async function startLeague(id: string, index = 0): Promise<void> {
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^League/ }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${LEAGUE[index]!.pet.name}`) }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
  }

  it('shows no up-front plan picker for League or Sparring partner, and starts live', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id);
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^League/ }));
    expect(screen.queryByRole('button', { name: 'Round 1: Pounce' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Sparring partner/ }));
    expect(screen.queryByRole('button', { name: 'Round 1: Pounce' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    expect(await screen.findByRole('heading', { name: 'Round 1 of 3' })).toBeTruthy();
    expect(coop.value!.sparSeen ?? []).toEqual([]);
  });

  it('shows the tell and read, plays one round at a time and applies once after round 3', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id);
    await startLeague(id);
    expect(await screen.findByRole('heading', { name: 'Round 1 of 3' })).toBeTruthy();
    expect(screen.getByText(/(crouches low|plants its feet|has a sly look)\.$/)).toBeTruthy();
    expect(screen.getByText(/^(Sharp|Fair|Shaky) read$/)).toBeTruthy();
    for (const m of MOVE_ORDER) expect(moveButton(m).disabled).toBe(false);
    await playRound('Pounce');
    expect(await screen.findByRole('heading', { name: 'Round 2 of 3' })).toBeTruthy();
    expect(coop.value!.sparSeen ?? []).toEqual([]);
    await playRound('Guard');
    expect(await screen.findByRole('heading', { name: 'Round 3 of 3' })).toBeTruthy();
    await playRound('Trick');
    await waitFor(() => expect(coop.value!.sparSeen).toHaveLength(1));
    await waitFor(() => {
      const skip = screen.queryByRole('button', { name: 'Skip' });
      if (skip) fireEvent.click(skip);
      expect(screen.queryByRole('heading', { name: / wins!$/ })).toBeTruthy();
    });
    expect(coop.value!.sparSeen).toHaveLength(1);
    expect(coop.value!.pets[id]!.life.spar!.w + coop.value!.pets[id]!.life.spar!.l).toBe(1);
  });

  it('removes the move buttons while a round plays, so they cannot be pressed', async () => {
    const { id } = await bootWithCoop();
    await startLeague(id);
    fireEvent.click(await screen.findByRole('button', { name: 'Pounce' }));
    await screen.findByRole('button', { name: 'Skip' });
    for (const m of MOVE_ORDER) expect(screen.queryByRole('button', { name: m })).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave fight' })).toBeTruthy();
  });

  it('does not reveal an unpicked round: the opponent plan stays out of the DOM until round 3 is picked', async () => {
    const { id } = await bootWithCoop();
    await startLeague(id);
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    expect(document.body.innerHTML).not.toMatch(/data-(plan|move|their)/i);
    expect(screen.queryByTestId('narration')).toBeNull();
    expect(screen.queryByText(/ picks /)).toBeNull();
  });

  it('applies once even when the third move is tapped twice', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id);
    await startLeague(id);
    await playRound('Pounce');
    await playRound('Guard');
    await waitFor(() => expect(moveButton('Trick').disabled).toBe(false));
    const trick = moveButton('Trick');
    fireEvent.click(trick);
    fireEvent.click(trick);
    const skip = await screen.findByRole('button', { name: 'Skip' });
    fireEvent.click(skip);
    fireEvent.click(skip);
    await waitFor(() => expect(coop.value!.sparSeen).toHaveLength(1));
    await waitFor(() => {
      const s2 = screen.queryByRole('button', { name: 'Skip' });
      if (s2) fireEvent.click(s2);
      expect(screen.queryByRole('heading', { name: / wins!$/ })).toBeTruthy();
    });
    expect(coop.value!.sparSeen).toHaveLength(1);
    expect(coop.value!.pets[id]!.life.spar!.w + coop.value!.pets[id]!.life.spar!.l).toBe(1);
  });

  it('asks before leaving; cancelling resumes and leaving applies nothing', async () => {
    const { id } = await bootWithCoop();
    await startLeague(id);
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    await playRound('Pounce');
    await screen.findByRole('heading', { name: 'Round 2 of 3' });
    fireEvent.click(screen.getByRole('button', { name: 'Leave fight' }));
    expect(screen.getByText('Leave the fight? Nothing is saved.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep fighting' }));
    expect(screen.queryByText('Leave the fight? Nothing is saved.')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Round 2 of 3' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave fight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(await screen.findByRole('button', { name: 'Start fight' })).toBeTruthy();
    expect(coop.value!.sparSeen ?? []).toEqual([]);
    expect(coop.value!.pets[id]!.life.spar).toBeUndefined();
  });

  it('gives a fresh fight fresh nonces after leaving and after a rematch', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id);
    await startLeague(id);
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    fireEvent.click(screen.getByRole('button', { name: 'Leave fight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start fight' }));
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    await playFight();
    fireEvent.click(screen.getByRole('button', { name: 'Rematch' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    await playFight();
    // The same picks against the same opponent make two fights only if the nonces differ (the key hashes them).
    const seen = coop.value!.sparSeen!;
    expect(seen).toHaveLength(2);
    expect(new Set(seen).size).toBe(2);
  });

  it('shows the refusal and returns to the picker when the pet can no longer spar mid-fight', async () => {
    const { id, pet } = await bootWithCoop();
    await startLeague(id);
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    await runOp((s) => {
      const e = s.pets[id]!;
      return { ok: true, coop: { ...s, pets: { ...s.pets, [id]: { ...e, life: { ...e.life, place: 'meadow' } } } } };
    });
    await playRound('Pounce');
    await playRound('Guard');
    await playRound('Trick');
    expect((await screen.findByRole('alert')).textContent).toBe(`${pet.name} is resting in the Meadow`);
    expect(screen.getByRole('button', { name: 'Start fight' })).toBeTruthy();
    expect(coop.value!.sparSeen ?? []).toEqual([]);
  });

  it('keeps the same Sparring partner on a rematch', async () => {
    const { id } = await bootWithCoop();
    await setLeague(id);
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^Sparring partner/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start fight' }));
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    await playFight();
    fireEvent.click(screen.getByRole('button', { name: 'Rematch' }));
    expect(screen.getByText('Same Sparring partner as last time. No ribbons.')).toBeTruthy();
  });

  it('keeps one polite live region for the tell and the score', async () => {
    const { id } = await bootWithCoop();
    await startLeague(id);
    await screen.findByRole('heading', { name: 'Round 1 of 3' });
    const screenLive = (): NodeListOf<Element> => document.querySelector('main')!.querySelectorAll('[aria-live="polite"]');
    const live = screenLive();
    expect(live).toHaveLength(1);
    expect(live[0]!.textContent).toMatch(/read/);
    await playRound('Pounce');
    await screen.findByRole('heading', { name: 'Round 2 of 3' });
    expect(screenLive()[0]!.textContent).toMatch(/Round 1.*\d+ to \d+/);
  });

  it('refuses a tired pet in both modes', async () => {
    const { id, pet } = await bootWithCoop(30);
    navigate(`#/spar/pet/${id}`);
    render(<App />);
    for (const name of [/^League/, /^Sparring partner/]) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(screen.getByText(`${pet.name} is too tired. Cook a treat in the Kitchen?`)).toBeTruthy();
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start fight' }).disabled).toBe(true);
    }
  });
});
