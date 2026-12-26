import type { CSSProperties } from 'preact';
import { drawGameSprite, type GameSprite } from '../../render/gameArt';
import { PixelCanvas } from '../components/PixelCanvas';

interface Props {
  sprite: GameSprite;
  /** Classes besides game-card-face (card-art, bop-critter, berry-fruit ripe, stir-arrow ...). */
  class?: string;
  /** Hidden from screen readers (the button around it says what it is). */
  hidden?: boolean;
  style?: CSSProperties;
  /** Stir's queue says which arrow each one is. */
  arrow?: number;
}

/**
 * A game sprite in the page (a Match card, a Burrow Bop hole, a bush, a tuft, the pond's bobber, the stir pot, a game's
 * icon): a span laid out as the sprite's square (game-card-face, sized by its class), holding a soft canvas filled with
 * the sprite. The canvas is keyed by the sprite, so a change (a card turned, a berry ripened) is drawn at once on a new
 * one; it is drawn again only now and then (a resize or a lost context is caught on the next), as it holds still.
 */
export function GameFace({ sprite, class: cls, hidden, style, arrow }: Props) {
  return (
    <span class={`game-card-face${cls ? ` ${cls}` : ''}`} data-sprite={sprite} data-arrow={arrow} aria-hidden={hidden ? 'true' : undefined} style={style}>
      <PixelCanvas key={sprite} soft width={16} height={16} label="" maxFps={2} draw={(ctx) => drawGameSprite(ctx, sprite, 0, 0, 1)} />
    </span>
  );
}
