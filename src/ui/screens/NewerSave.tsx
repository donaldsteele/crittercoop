import { PixelButton } from '../components/PixelButton';

/** Blocks the game when the save was written by a newer version, so it is never overwritten. */
export function NewerSave() {
  return (
    <main class="screen center">
      <h1>Critter Coop</h1>
      <p>This save is from a newer Critter Coop. Reload to update.</p>
      <PixelButton onClick={() => location.reload()}>Reload</PixelButton>
    </main>
  );
}
