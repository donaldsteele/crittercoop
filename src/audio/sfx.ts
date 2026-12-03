export type SfxName = 'tap' | 'feed' | 'love' | 'yuck' | 'hatch' | 'play' | 'sleep' | 'error'
  | 'clash' | 'whoosh' | 'cheer' | 'depart' | 'return' | 'catch' | 'jump' | 'bump' | 'flip' | 'win' | 'grow' | 'combine';

/** [frequency Hz, duration ms] notes, played one after another on a square wave. */
type Note = readonly [number, number];
const TUNES: Record<SfxName, readonly Note[]> = {
  tap: [[880, 40]],
  feed: [[523, 60], [659, 60], [784, 90]],
  love: [[659, 70], [784, 70], [1047, 70], [1319, 140]],
  yuck: [[311, 90], [233, 160]],
  hatch: [[523, 70], [659, 70], [784, 70], [1047, 70], [784, 70], [1047, 180]],
  play: [[784, 50], [988, 50], [784, 50], [1175, 90]],
  sleep: [[659, 120], [523, 120], [392, 220]],
  error: [[196, 80], [165, 140]],
  clash: [[392, 25], [147, 35], [110, 70]], // two pets meet
  whoosh: [[1397, 25], [1047, 25], [784, 30], [587, 40]], // a quick move or dodge
  cheer: [[523, 60], [659, 60], [784, 60], [659, 50], [784, 60], [1047, 160]], // the crowd, at the end
  depart: [[392, 70], [523, 70], [659, 70], [784, 140]], // a pet sets off: rising
  return: [[784, 70], [659, 70], [523, 70], [392, 140]], // a pet comes home: falling
  catch: [[784, 35], [1175, 55]], // a snack caught: a short up-blip
  jump: [[330, 25], [392, 25], [494, 25], [622, 25], [784, 30]], // a rising slide
  bump: [[110, 60], [82, 90]], // a low thud
  flip: [[1568, 20]], // a card turns: a tick
  win: [[523, 80], [659, 80], [784, 80], [1047, 80], [1319, 220]], // a five-note fanfare
  grow: [[523, 90], [659, 90], [784, 90], [1047, 90]], // a pet grows up: four rising notes, C5 E5 G5 C6
  combine: [[659, 100], [784, 100], [1047, 100]], // two pets make an egg: E5 G5 C6
};
const VOLUME = 0.05;

let muted = false;
let ctx: AudioContext | null = null;

type AudioCtor = new () => AudioContext;

/** The shared AudioContext, created on first use (browsers only allow audio after a gesture). */
function context(): AudioContext | null {
  if (!ctx) {
    const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Chiptune blips. Sound never throws: a broken audio stack just stays quiet. */
export const sfx = {
  play(name: SfxName): void {
    if (muted) return;
    try {
      const c = context();
      if (!c) return;
      let t = c.currentTime;
      for (const [freq, ms] of TUNES[name]) {
        const end = t + ms / 1000;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(VOLUME, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        osc.connect(gain).connect(c.destination);
        osc.start(t);
        osc.stop(end);
        t = end;
      }
    } catch {
      // ignore: audio is decoration
    }
  },
  setMuted(m: boolean): void {
    muted = m;
  },
};
