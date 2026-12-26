import { useEffect, useRef, useState } from 'preact/hooks';
import { CAPTION_MAX, captionFromLine, captionSuggestions, clampCaption, postcardBackdrops } from '../../core/postcard';
import type { Backdrop } from '../../core/postcard';
import { yardPlacements } from '../../core/decor';
import { seasonLook } from '../../core/season';
import type { CoopState, PetEntry } from '../../core/types';
import { getPlace } from '../../data';
import { DK } from '../../data/diaryKinds';
import { POSTCARD_FONT, POSTCARD_H, POSTCARD_W, drawPostcard, postcardReady } from '../../render/postcard';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { diaryLine } from '../diaryText';
import { canSharePictures, sharePicture } from '../download';
import { now } from '../state';

const sameBackdrop = (a: Backdrop, b: Backdrop): boolean => a.kind === b.kind && (a.kind === 'yard' || (b.kind === 'spot' && a.placeId === b.placeId));
const backdropName = (b: Backdrop): string => (b.kind === 'spot' ? getPlace(b.placeId)?.name ?? '' : 'Coop yard');

/** `crittercoop-<name-slug>-<YYYY-MM-DD>.png`, in local time. */
function fileName(name: string, at: number): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pet';
  const d = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `crittercoop-${slug}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.png`;
}

/** The canvas as a PNG, or null when the browser can't make one. */
function pngOf(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/** `#/pet/<id>/postcard[/<index>]`: make a picture of a pet to share or save. */
export function PostcardScreen({ c, id, entry }: { c: CoopState; id: string; entry?: number }) {
  const stored = c.pets[id];
  if (!stored || stored.life.ranAwayAt !== undefined) {
    return (
      <main class="screen">
        <p>That pet isn't here.</p>
        <a href="#/">Back to the coop</a>
        <NavBar current="postcard" />
      </main>
    );
  }
  return <PostcardMaker c={c} id={id} stored={stored} entryIndex={entry} />;
}

function PostcardMaker({ c, id, stored, entryIndex }: { c: CoopState; id: string; stored: PetEntry; entryIndex?: number }) {
  const { pet } = stored;
  const backdrops = postcardBackdrops(stored, c);
  const [backdrop, setBackdrop] = useState<Backdrop>(() => {
    const e = entryIndex === undefined ? undefined : stored.life.diary?.[entryIndex];
    const spot = e?.k === DK.trip ? backdrops.find((b) => b.kind === 'spot' && b.placeId === e.a) : undefined;
    return spot ?? { kind: 'yard' };
  });
  const suggestions = captionSuggestions(stored, backdrop);
  const [caption, setCaption] = useState(() => {
    const e = entryIndex === undefined ? undefined : stored.life.diary?.[entryIndex];
    const line = e ? captionFromLine(diaryLine(e, pet, c) ?? '') : '';
    return line || suggestions[0]!;
  });
  const [date] = useState(now);
  const [fontsReady, setFontsReady] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [canShare] = useState(canSharePictures);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** A PNG of the preview, made shortly after each redraw, and what it shows (`look`). */
  const ready = useRef<{ look: string; blob: Blob } | null>(null);

  // The card uses the game's font: draw again once it has loaded.
  useEffect(() => {
    let live = true;
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts) return;
    void Promise.all([fonts.load(`700 44px ${POSTCARD_FONT}`), fonts.load(`400 30px ${POSTCARD_FONT}`)])
      .catch(() => undefined)
      .then(() => { if (live) setFontsReady(true); });
    return () => { live = false; };
  }, []);

  const season = seasonLook(c.settings, now());
  // Only a yard postcard shows the coop's decorations.
  const decor = backdrop.kind === 'yard' ? yardPlacements(c) : [];
  const decorKey = JSON.stringify(decor);
  const draw = (): void => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) drawPostcard(ctx, { entry: stored, coopName: c.coopName, backdrop, caption: clampCaption(caption), date, ...(season ? { season } : {}), ...(decor.length > 0 ? { decor } : {}) });
  };
  // What the card shows, apart from the pet's needs ticking: a ready PNG is used only while this still matches.
  const look = JSON.stringify([backdrop, clampCaption(caption), c.coopName, fontsReady, pet.name, pet.stage, stored.life.wearing ?? 0, stored.life.hat ?? 0, season ?? 0, decorKey]);
  // Drawn again on every change, and on each coop tick, so a pet whose art loads late still appears. A backdrop's first
  // draw waits for its picture, painted a few slices a frame (postcardReady), and then comes in a task of its own: the
  // whole card in one task, or in the frame that rasters it, would be one long task. A change while it waits drops the
  // wait, so only the card as it is now is drawn. A PNG of it is made a moment later, so a tap on Share can open the
  // share sheet at once: iOS refuses a share once the tap's activation has lapsed, which awaiting toBlob in the tap can do.
  useEffect(() => {
    let live = true, frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (): void => {
      if (!live) return;
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx && !postcardReady(ctx, { backdrop, ...(season ? { season } : {}), ...(decor.length > 0 ? { decor } : {}) })) {
        frame = requestAnimationFrame(() => { timer = setTimeout(show, 0); }); // the next frame, then a task of its own
        return;
      }
      draw();
      const canvas = canvasRef.current;
      if (!canvas) return;
      timer = setTimeout(() => {
        void pngOf(canvas).then((blob) => { if (live && blob) ready.current = { look, blob }; });
      }, 250);
    };
    show();
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [stored, c.coopName, backdrop, caption, fontsReady, decorKey]);

  const finish = (r: Awaited<ReturnType<typeof sharePicture>>): void => {
    setNote(r === 'saved' ? 'Saved!' : r === 'failed' ? "Couldn't make the picture." : '');
    setBusy(false);
  };

  const save = (): void => {
    const canvas = canvasRef.current;
    if (!canvas || busy) return;
    setBusy(true);
    setNote('');
    const name = fileName(pet.name, date);
    // With a ready PNG of what is showing, sharePicture reaches navigator.share inside this tap, with nothing awaited.
    if (ready.current?.look === look) {
      void sharePicture(ready.current.blob, name).then(finish);
      return;
    }
    draw();
    void pngOf(canvas).then((blob) => (blob ? sharePicture(blob, name) : 'failed' as const)).then(finish);
  };

  const typed = (e: Event): void => {
    const input = e.currentTarget as HTMLInputElement;
    const cut = Array.from(input.value.trimStart()).slice(0, CAPTION_MAX).join(''); // trimmed fully when drawn
    input.value = cut;
    setCaption(cut);
  };

  return (
    <main class="screen">
      <header class="screen-head">
        <h2>Postcard of {pet.name}</h2>
      </header>
      <canvas
        ref={canvasRef}
        width={POSTCARD_W}
        height={POSTCARD_H}
        class="postcard-preview"
        role="img"
        aria-label={`Postcard of ${pet.name}: ${clampCaption(caption)}`}
      />
      <section class="panel notch stack">
        <h3>Backdrop</h3>
        <div class="postcard-choices" role="group" aria-label="Backdrop">
          {backdrops.map((b) => (
            <PixelButton
              key={backdropName(b)}
              variant={sameBackdrop(b, backdrop) ? 'primary' : 'plain'}
              class="postcard-choice"
              aria-pressed={sameBackdrop(b, backdrop)}
              onClick={() => setBackdrop(b)}
            >
              {backdropName(b)}
            </PixelButton>
          ))}
        </div>
        <label class="field" for="postcard-caption">
          Caption
        </label>
        <input id="postcard-caption" class="pixel-input notch" value={caption} autocomplete="off" onInput={typed} />
        <div class="postcard-choices" role="group" aria-label="Caption ideas">
          {suggestions.map((s) => (
            <PixelButton key={s} variant="plain" class="postcard-choice" onClick={() => setCaption(s)}>
              {s}
            </PixelButton>
          ))}
        </div>
      </section>
      <PixelButton onClick={save} disabled={busy}>
        {canShare ? 'Share' : 'Save picture'}
      </PixelButton>
      <p class="hint" role="status">{note}</p>
      <a href={`#/pet/${id}`}>Back to {pet.name}</a>
      <NavBar current="postcard" />
    </main>
  );
}
