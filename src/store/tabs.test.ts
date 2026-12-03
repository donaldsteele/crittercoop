import { describe, expect, it } from 'vitest';
import { announceSaved, onOtherTabSaved } from './tabs';

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 50));

describe('tabs', () => {
  it('delivers other tabs saves but not its own', async () => {
    const got: number[] = [];
    const off = onOtherTabSaved((rev) => got.push(rev));

    announceSaved(1); // this tab's own save
    await settle();
    expect(got).toEqual([]);

    const other = new BroadcastChannel('crittercoop'); // stands in for another tab
    other.postMessage({ type: 'saved', revision: 2 });
    other.postMessage({ type: 'nonsense' });
    await settle();
    expect(got).toEqual([2]);

    off();
    other.postMessage({ type: 'saved', revision: 3 });
    await settle();
    expect(got).toEqual([2]);
    other.close();
  });
});
