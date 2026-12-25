import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { testEnv } from '../../core/env';
import type { CoopState } from '../../core/types';
import { TUNING } from '../../data';
import { record, screenName } from '../../platform/diagnostics';
import { installPrompt } from '../../platform/install';
import { exportBackup } from '../../store/backup';
import { resetSaveStore, saveStore } from '../../store/db';
import { loadSave, readRawSave } from '../../store/save';
import type { SaveFile } from '../../store/save';
import m5Json from '../../../tests/fixtures/save.m5.json';
import { App } from '../App';
import { navigate } from '../router';
import { boot, coop, storage, createCoop, freezeForUpdate, onboarding, resetState, runOp, runTick } from '../state';

const T0 = Date.UTC(2026, 2, 14);
const DAY = 86_400_000;

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no canvas
  resetState();
  resetSaveStore();
  await clear(saveStore());
  location.hash = '';
  installPrompt.value = null;
});

afterEach(() => {
  cleanup();
  resetState();
});

async function setup(): Promise<ReturnType<typeof testEnv>> {
  const env = testEnv(T0, 3);
  await boot(env);
  await createCoop('Moon barn');
  env.advance(TUNING.hatchMs);
  await runTick();
  onboarding.value = false;
  return env;
}

const backupText = (c: CoopState): string => exportBackup({ schema: 1, revision: 9, savedAt: T0, coop: c });

function paste(text: string): void {
  fireEvent.input(screen.getByLabelText('Backup text'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Restore from text' }));
}

describe('SettingsScreen restore', () => {
  it('restoring a valid backup replaces the coop', async () => {
    await setup();
    const other: CoopState = { ...coop.value!, coopName: 'Other barn' };
    const before = (await loadSave()) as { status: 'ok'; save: { revision: number } };
    navigate('#/settings');
    render(<App />);
    paste(backupText(other));
    expect(screen.getByText('This replaces your current coop. Continue?')).toBeTruthy();
    expect(coop.value!.coopName).toBe('Moon barn');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(coop.value!.coopName).toBe('Other barn'));
    const after = await loadSave();
    expect(after.status).toBe('ok');
    if (after.status === 'ok') {
      expect(after.save.coop.coopName).toBe('Other barn');
      expect(after.save.revision).toBe(before.save.revision + 1);
    }
  });

  it('restoring a schema-2 backup stores schema 1', async () => {
    await setup();
    const m5 = JSON.parse(JSON.stringify(m5Json)) as SaveFile;
    const text = exportBackup(m5);
    expect(JSON.parse(text).schema).toBe(2);
    navigate('#/settings');
    render(<App />);
    paste(text);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(coop.value!.coopName).toBe(m5.coop.coopName));
    await waitFor(async () => expect(((await readRawSave()) as { coop: { coopName: string } }).coop.coopName).toBe(m5.coop.coopName));
    expect(((await readRawSave()) as { schema: unknown }).schema).toBe(1);
  });

  it('restoring a newer backup shows "This backup is from a newer Critter Coop" and leaves the coop unchanged', async () => {
    await setup();
    const before = coop.value;
    navigate('#/settings');
    render(<App />);
    paste(JSON.stringify({ app: 'crittercoop', schema: 99, revision: 1, savedAt: 0, coop: {} }));
    expect(screen.getByText('This backup is from a newer Critter Coop')).toBeTruthy();
    expect(screen.queryByText(/This replaces your current coop/)).toBeNull();
    expect(coop.value).toBe(before);
  });

  it('restoring garbage shows "That isn\'t a Critter Coop backup" and leaves the coop unchanged', async () => {
    await setup();
    const before = coop.value;
    navigate('#/settings');
    render(<App />);
    paste('not json at all');
    expect(screen.getByText("That isn't a Critter Coop backup")).toBeTruthy();
    expect(coop.value).toBe(before);
  });

  it('refuses malformed backups that would break the coop, and leaves the coop unchanged', async () => {
    await setup();
    const before = coop.value!;
    navigate('#/settings');
    render(<App />);
    const [id, entry] = Object.entries(before.pets)[0]!;
    const shapes: CoopState[] = [
      { ...before, pets: { [id]: { ...entry, pet: { ...entry.pet, stats: { ...entry.pet.stats, brawn: 'x' as unknown as number } } } } },
      { ...before, pets: { [id]: { ...entry, life: { ...entry.life, place: 'moon' as 'coop' } } } },
      { ...before, eggs: [null as unknown as CoopState['eggs'][number]] },
      { ...before, settings: undefined as unknown as CoopState['settings'] },
      { ...before, inventory: { 1: -3 } },
    ];
    for (const shape of shapes) {
      paste(backupText(shape));
      expect(screen.getByText("That isn't a Critter Coop backup")).toBeTruthy();
      expect(screen.queryByText(/This replaces your current coop/)).toBeNull();
    }
    expect(coop.value).toBe(before);
  });

  it('restoring while storage is unavailable says it only worked for now', async () => {
    await setup();
    storage.value = 'unavailable';
    navigate('#/settings');
    render(<App />);
    paste(backupText({ ...coop.value!, coopName: 'Other barn' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText("Restored for now, but this device can't save. Back up again soon.")).toBeTruthy();
    expect(coop.value!.coopName).toBe('Other barn');
    expect(screen.queryByText('Backup restored.')).toBeNull();
  });

  it('an outdated tab says so and restores nothing', async () => {
    await setup();
    const before = coop.value;
    freezeForUpdate();
    navigate('#/settings');
    render(<App />);
    expect(screen.getByText(/^Updated in another tab: reload to keep playing · Version /)).toBeTruthy();
    expect(screen.queryByText(/newer Critter Coop/)).toBeNull();
    paste(backupText({ ...before!, coopName: 'Other barn' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Updated in another tab. Reload, then restore.')).toBeTruthy();
    expect(coop.value).toBe(before);
  });

  it('cancelling the confirmation keeps the coop', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    paste(backupText({ ...coop.value!, coopName: 'Other barn' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/This replaces your current coop/)).toBeNull();
    expect(coop.value!.coopName).toBe('Moon barn');
  });
});

describe('SettingsScreen basics', () => {
  it('renames the coop with a sanitized name and disables Save when empty', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    const input = screen.getByLabelText<HTMLInputElement>('Coop name');
    fireEvent.input(input, { target: { value: 'New!! barn' } });
    expect(input.value).toBe('New barn');
    fireEvent.input(input, { target: { value: '!!' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save name' }).disabled).toBe(true);
    fireEvent.input(input, { target: { value: 'New barn' } });
    fireEvent.submit(input.form!);
    await waitFor(() => expect(coop.value!.coopName).toBe('New barn'));
  });

  it('shows the Install button only when a prompt is available', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
    const prompt = vi.fn(() => Promise.resolve());
    act(() => {
      installPrompt.value = { prompt };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(prompt).toHaveBeenCalled();
  });
});

describe('backup nudge', () => {
  it('appears after 14 days and hides after a backup', async () => {
    const env = await setup();
    await runOp((c) => ({ ok: true, coop: { ...c, settings: { ...c.settings, lastBackupAt: env.now() } } }));
    render(<App />);
    expect(screen.queryByText(/back up/i)).toBeNull();
    env.advance(TUNING.backupNudgeMs + DAY);
    await act(async () => {
      await runTick();
    });
    // The news strip shows one item at a time, most urgent first: Next news until the nudge shows.
    for (let i = 0; i < 5 && !screen.queryByText(/back up/i); i++) fireEvent.click(screen.getByRole('button', { name: 'Next news' }));
    expect(screen.getByText(/back up/i)).toBeTruthy();

    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    act(() => navigate('#/settings'));
    fireEvent.click(await screen.findByRole('button', { name: 'Back up' }));
    await waitFor(() => expect(coop.value!.settings.lastBackupAt).toBe(env.now()));
    act(() => navigate('#/'));
    await screen.findByRole('heading', { name: 'Moon barn' });
    expect(screen.queryByText(/back up/i)).toBeNull();
  });

  it('Back up exports a file that carries the new lastBackupAt', async () => {
    const env = await setup();
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
      blob = b as Blob;
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Back up' }));
    await waitFor(() => expect(blob).toBeTruthy());
    const parsed = JSON.parse(await blob!.text());
    expect(parsed.coop.settings.lastBackupAt).toBe(env.now());
  });

  it('a failed Back up or Copy backup text leaves lastBackupAt alone', async () => {
    await setup();
    URL.createObjectURL = vi.fn(() => {
      throw new Error('no blobs here');
    });
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) } });
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Back up' }));
    expect(await screen.findByText("Couldn't make the backup file. Try Copy backup text instead.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy backup text' }));
    expect(await screen.findByText("Couldn't copy. Try Back up instead.")).toBeTruthy();
    expect(coop.value!.settings.lastBackupAt).toBeUndefined();
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.settings.lastBackupAt).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('a copied backup carries and stamps lastBackupAt', async () => {
    const env = await setup();
    let copied = '';
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async (t: string) => void (copied = t)) } });
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy backup text' }));
    expect(await screen.findByText('Backup text copied.')).toBeTruthy();
    await waitFor(() => expect(coop.value!.settings.lastBackupAt).toBe(env.now()));
    expect(JSON.parse(copied).coop.settings.lastBackupAt).toBe(env.now());
    vi.unstubAllGlobals();
  });

  it('Copy report copies the freeze report, which holds screen names but no pet names', async () => {
    await setup();
    let copied = '';
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async (t: string) => void (copied = t)) } });
    record('screen', screenName('#/pet/' + Object.keys(coop.value!.pets)[0]));
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy report' }));
    expect(await screen.findByText('Freeze report copied.')).toBeTruthy();
    expect(copied.split('\n')[0]).toBe('Critter Coop freeze report');
    expect(copied).toContain(' screen pet');
    const pet = Object.values(coop.value!.pets)[0]!.pet;
    expect(copied).not.toContain(pet.name);
    expect(copied).not.toContain(pet.id);
    vi.unstubAllGlobals();
  });

  it('the Plain corners switch turns the notched corners off and back on', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Plain corners: off' }));
    expect(document.documentElement.classList.contains('plain-corners')).toBe(true);
    expect(screen.getByRole('button', { name: 'Plain corners: on' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Plain corners: on' }));
    expect(document.documentElement.classList.contains('plain-corners')).toBe(false);
  });

  it('when copying is blocked, the freeze report shows in a box to select by hand', async () => {
    await setup();
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) } });
    navigate('#/settings');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy report' }));
    expect(await screen.findByText("Couldn't copy. Select the text below and copy it.")).toBeTruthy();
    const box = screen.getByRole('textbox', { name: 'Freeze report' }) as HTMLTextAreaElement;
    expect(box.value.startsWith('Critter Coop freeze report')).toBe(true);
    vi.unstubAllGlobals();
  });

  it('a missing lastBackupAt counts from when the coop was created', async () => {
    const env = await setup();
    render(<App />);
    expect(screen.queryByText(/back up/i)).toBeNull();
    env.advance(TUNING.backupNudgeMs + DAY);
    await act(async () => {
      await runTick();
    });
    expect(coop.value!.settings.lastBackupAt).toBeUndefined();
    // The news strip shows one item at a time, most urgent first: Next news until the nudge shows.
    for (let i = 0; i < 5 && !screen.queryByText(/back up/i); i++) fireEvent.click(screen.getByRole('button', { name: 'Next news' }));
    expect(screen.getByText(/back up/i)).toBeTruthy();
  });
});

describe('offline status', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('says Ready for offline play once the service worker controls the page and the app is cached', async () => {
    await setup();
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller: {} } });
    vi.stubGlobal('caches', {
      keys: async () => ['workbox-precache-v2-http://localhost/'],
      open: async () => ({ keys: async () => ['/index.html', '/assets/app.js'] }),
    });
    navigate('#/settings');
    render(<App />);
    expect(await screen.findByText('Ready for offline play')).toBeTruthy();
  });

  it('asks to connect once when the app is not cached yet', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    expect(await screen.findByText('Connect once to finish setting up offline play.')).toBeTruthy();
    expect(screen.queryByText('Ready for offline play')).toBeNull();
  });
});


describe('SettingsScreen comfort', () => {
  const toggle = (name: RegExp): HTMLButtonElement => screen.getByRole<HTMLButtonElement>('button', { name });

  it('Comfort shows three toggles, off by default with no media; pressing Big text saves comfort.big true and shows "Big text: on"', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Comfort' })).toBeTruthy();
    for (const label of ['Big text: off', 'High contrast: off', 'Slower games: off']) {
      expect(screen.getByRole('button', { name: label }).getAttribute('aria-pressed')).toBe('false');
    }
    expect(screen.getByText('Slower games gives you more time in games and spars. Medals need the same scores.')).toBeTruthy();
    fireEvent.click(toggle(/^Big text/));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Big text: on' }).getAttribute('aria-pressed')).toBe('true'));
    expect(coop.value!.settings.comfort).toEqual({ big: true });
    await waitFor(() => expect(document.documentElement.classList.contains('big-text')).toBe(true));
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.settings.comfort).toEqual({ big: true });
  });

  it('with prefers-contrast: more stubbed, High contrast shows on before any press', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-contrast: more)', addEventListener() {}, removeEventListener() {} }));
    try {
      await setup();
      navigate('#/settings');
      render(<App />);
      expect(screen.getByRole('button', { name: 'High contrast: on' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button', { name: 'Slower games: off' })).toBeTruthy();
      expect(coop.value!.settings.comfort).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('SettingsScreen seasons', () => {
  /** Wednesday 2026-12-23 12:00 UTC: winter in the north, summer in the south, in every time zone. */
  const DEC = Date.UTC(2026, 11, 23, 12);
  async function seasonSetup(): Promise<void> {
    await boot(testEnv(DEC, 3));
    await createCoop('Moon barn');
    onboarding.value = false;
    navigate('#/settings');
    render(<App />);
  }
  const pressed = (name: string): string | null => screen.getByRole('button', { name }).getAttribute('aria-pressed');

  it('Seasons shows Northern pressed by default and "It\'s winter at the coop." on 2026-12-23; pressing Southern saves south and shows summer', async () => {
    await seasonSetup();
    expect(screen.getByRole('heading', { name: 'Seasons' })).toBeTruthy();
    expect(pressed('Northern')).toBe('true');
    expect(pressed('Southern')).toBe('false');
    expect(pressed('Off')).toBe('false');
    expect(screen.getByText("It's winter at the coop.")).toBeTruthy();
    expect(screen.getByText("Seasons follow your phone's date. Pick Southern if you live south of the equator.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Southern' }));
    await screen.findByText("It's summer at the coop.");
    expect(pressed('Southern')).toBe('true');
    expect(pressed('Northern')).toBe('false');
    expect(coop.value!.settings.seasons).toEqual({ south: true, off: false });
  });

  it('pressing Off shows the off line and keeps south as it was', async () => {
    await seasonSetup();
    fireEvent.click(screen.getByRole('button', { name: 'Southern' }));
    await screen.findByText("It's summer at the coop.");
    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    await screen.findByText('Seasons are off: the coop keeps its summer look, but seasonal foods still come and go.');
    expect(pressed('Off')).toBe('true');
    expect(screen.queryByText("It's summer at the coop.")).toBeNull();
    expect(coop.value!.settings.seasons).toMatchObject({ south: true, off: true });
  });
});

describe('SettingsScreen keeper', () => {
  it('Your keeper: Change how you look opens the creator; Done saves; Cancel changes nothing', async () => {
    await setup();
    navigate('#/settings');
    render(<App />);
    const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(heads.indexOf('Your keeper')).toBe(heads.indexOf('Comfort') - 1);
    const section = screen.getByRole('heading', { level: 3, name: 'Your keeper' }).closest('section')!;
    expect(section.querySelector('canvas[aria-label="Your keeper"]')).not.toBeNull();
    expect(screen.queryByRole('heading', { name: 'Make your keeper' })).toBeNull();

    // Cancel changes nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Change how you look' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Make your keeper' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Later' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Warm' }).getAttribute('aria-checked')).toBe('true'); // the default keeper
    fireEvent.click(screen.getByRole('radio', { name: 'Deep' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('heading', { name: 'Make your keeper' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Change how you look' })).toBeTruthy();
    expect(coop.value!.keeper).toBeUndefined();

    // Done saves.
    fireEvent.click(screen.getByRole('button', { name: 'Change how you look' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Deep' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Tied up' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    });
    await waitFor(() => expect(coop.value!.keeper).toEqual({ skin: 3, hair: 3, hairColor: 1, shirt: 1 }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Make your keeper' })).toBeNull());
    const saved = await loadSave();
    expect(saved.status === 'ok' && saved.save.coop.keeper).toEqual({ skin: 3, hair: 3, hairColor: 1, shirt: 1 });

    // The creator starts from the saved look next time.
    fireEvent.click(screen.getByRole('button', { name: 'Change how you look' }));
    expect(screen.getByRole('radio', { name: 'Tied up' }).getAttribute('aria-checked')).toBe('true');
  });

  it('Your keeper preview is drawn at screen sharpness: 144 CSS px backed by 144 × the soft density', async () => {
    vi.stubGlobal('devicePixelRatio', 2);
    try {
      await setup();
      navigate('#/settings');
      render(<App />);
      const section = screen.getByRole('heading', { level: 3, name: 'Your keeper' }).closest('section')!;
      const canvas = section.querySelector<HTMLCanvasElement>('canvas[aria-label="Your keeper"]')!;
      expect([canvas.width, canvas.height]).toEqual([288, 288]);
      expect(canvas.classList.contains('soft-canvas')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
