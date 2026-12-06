import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import { recordGameNight } from '../../core/gameNightOps';
import { decodeGameNightCode, extractLink } from '../../core/sharecode';
import { CodeInput } from '../components/CodeInput';
import { NavBar } from '../components/NavBar';
import { PixelButton } from '../components/PixelButton';
import { MessageLine } from '../components/sparParts';
import type { Message } from '../components/sparParts';
import { ALREADY_RECORDED, CANT_RECORD, NONE_PLAYED, NOT_A_LINK, trophyCodeText, trophyLine } from '../gameNightText';
import { runOp } from '../state';

type Outcome = { lines: string[]; already: boolean } | { problem: Message };

/** Decode a trophy and record it for this coop's pets that played. */
async function receive(code: string): Promise<Outcome> {
  const d = decodeGameNightCode(code);
  if (!d.ok) return { problem: trophyCodeText(d.error) };
  if (d.kind !== 'trophy') return { problem: trophyCodeText('entry') };
  const trophy = d.payload;
  const r = await runOp((c) => recordGameNight(c, trophy));
  if (!r.ok) return { problem: { text: r.error === 'none-played' ? NONE_PLAYED : CANT_RECORD } };
  const lines = r.recorded.map((x) => trophyLine(r.coop.pets[x.petId]?.pet.name ?? 'Your pet', x.place, trophy.size));
  return { lines, already: r.already > 0 };
}

function OutcomeView({ outcome }: { outcome: Outcome }) {
  if ('problem' in outcome) return <MessageLine message={outcome.problem} />;
  return (
    <section class="panel notch stack" role="status">
      {outcome.lines.map((l) => (
        <p key={l}>
          <strong>{l}</strong>
        </p>
      ))}
      {outcome.already && <p>{ALREADY_RECORDED}</p>}
    </section>
  );
}

function Frame({ children }: { children: ComponentChildren }) {
  return (
    <main class="screen">
      <header class="screen-head">
        <div>
          <h2>Game night</h2>
          <p class="sub">Scan a trophy</p>
        </div>
      </header>
      {children}
      <a href="#/gamenight">Back to Game night</a>
      <NavBar current="gameNightTrophy" />
    </main>
  );
}

/** `#/gamenight/trophy`: scan or paste the champion screen's trophy code. */
export function TrophyScreen() {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const busy = useRef(false);
  const onCode = async (raw: string): Promise<void> => {
    if (busy.current) return;
    const link = extractLink(raw);
    if (!link) {
      sfx.play('error');
      setOutcome({ problem: { text: NOT_A_LINK } });
      return;
    }
    busy.current = true;
    let o: Outcome;
    try {
      o = await receive(link.code);
    } finally {
      busy.current = false;
    }
    sfx.play('problem' in o ? 'error' : 'cheer');
    setOutcome(o);
  };
  return (
    <Frame>
      {outcome && <OutcomeView outcome={outcome} />}
      {outcome && 'lines' in outcome ? (
        <PixelButton variant="plain" onClick={() => setOutcome(null)}>
          Scan another
        </PixelButton>
      ) : (
        <CodeInput onCode={(raw) => void onCode(raw)} scanLabel="Scan a trophy" submitLabel="Open trophy" pasteId="trophy-paste" />
      )}
    </Frame>
  );
}

/** `#/trophy/<code>`: a trophy link opened in the app; recorded once as the screen opens. */
export function TrophyLinkScreen({ code }: { code: string }) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void receive(code).then(setOutcome);
  }, [code]);
  return <Frame>{outcome ? <OutcomeView outcome={outcome} /> : <p role="status">Reading the trophy…</p>}</Frame>;
}
