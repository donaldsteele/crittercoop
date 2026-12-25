import { useState } from 'preact/hooks';
import { sfx } from '../../audio/sfx';
import type { CoopState } from '../../core/types';
import { needyPets, newsItems, type NewsItem } from '../newsItems';
import { NEXT_NEWS, newsCount } from '../worldText';
import { NEST_THING, jumpTo, panel } from './worldState';

function openItem(item: NewsItem): void {
  sfx.play('tap');
  if (item.open.kind === 'report') panel.value = { kind: 'report', id: item.open.id };
  else if (item.open.kind === 'nest') {
    if (jumpTo(NEST_THING, 'yard')) panel.value = { kind: 'nest' }; // beside the nest, as Places → Nest
  }
}

/**
 * The news at the top of the world, one line at a time: a link or a button that opens it, and Next news when there
 * is more. Nothing shows with no news, but the needs-you live line stays mounted, as on the Coop screen.
 */
export function NewsStrip({ c, t }: { c: CoopState; t: number }) {
  const [at, setAt] = useState(0);
  const items = newsItems(c, t);
  const needy = needyPets(c, t)[0];
  const i = items.length > 0 ? at % items.length : 0;
  const item = items[i];
  return (
    <>
      {/* Always rendered, so a waiting choice is announced once, when it opens; the strip itself is not a live region. */}
      <p class="visually-hidden" role="status" aria-live="polite">
        {needy ? `${needy.pet.name} needs you` : ''}
      </p>
      {item && (
        <div class="news-strip">
          <p class="banner notch news-line">
            <span class="news-text">
              {item.open.kind === 'link' ? (
                <a href={item.open.href} onClick={() => sfx.play('tap')}>
                  {item.text}
                </a>
              ) : (
                <button type="button" class="news-open" onClick={() => openItem(item)}>
                  {item.text}
                </button>
              )}
              {item.more && ` ${item.more}`}
            </span>
            {items.length > 1 && (
              <>
                <span class="news-count">{newsCount(i + 1, items.length)}</span>
                <button
                  type="button"
                  class="pixel-btn notch plain news-next"
                  aria-label={NEXT_NEWS}
                  onClick={() => {
                    sfx.play('tap');
                    setAt(i + 1);
                  }}
                >
                  Next
                </button>
              </>
            )}
          </p>
        </div>
      )}
    </>
  );
}
