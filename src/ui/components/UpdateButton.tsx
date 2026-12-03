import { useState } from 'preact/hooks';
import { applyUpdate } from '../../platform/sw';
import { PixelButton } from './PixelButton';

/** Update to the newest version and reload; says so when it can't reach the network. */
export function UpdateButton() {
  const [offline, setOffline] = useState(false);
  const go = async (): Promise<void> => {
    setOffline(false);
    if ((await applyUpdate()) === 'offline') setOffline(true);
    else location.reload();
  };
  return (
    <>
      <PixelButton onClick={() => void go()}>Update</PixelButton>
      {offline && <p role="status">You're offline. Connect once to update.</p>}
    </>
  );
}
