/** Where qr-scanner looks in a camera frame while collecting the moving coop's codes (continuous mode). */
export const MOVE_SCAN_SIZE = 800;

/**
 * The largest centred square of a frame, downscaled to 800 px. qr-scanner's default is the centre two thirds at
 * 400 px, which needs a dense code (a move frame is about 57 modules) held very close to the camera.
 * The e2e decode test imports this, so what it proves is what the app does.
 */
export function moveScanRegion(width: number, height: number): {
  x: number;
  y: number;
  width: number;
  height: number;
  downScaledWidth: number;
  downScaledHeight: number;
} {
  const side = Math.min(width, height);
  return {
    x: Math.round((width - side) / 2),
    y: Math.round((height - side) / 2),
    width: side,
    height: side,
    downScaledWidth: MOVE_SCAN_SIZE,
    downScaledHeight: MOVE_SCAN_SIZE,
  };
}
