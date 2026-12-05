/** What every Kitchen game view gets. Task 7 adds the shell component that renders these views. */
export interface KitchenViewProps {
  seed: number;
  running: boolean;
  reducedMotion: boolean;
  onScore(score: number, secondsLeft: number): void;
  onEnd(score: number): void;
}
