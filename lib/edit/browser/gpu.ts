/**
 * Telling a dead graphics device apart from an ordinary failure. Shared by the
 * Whisper worker, which has to decide whether to load the model again on the
 * processor, and the main thread, which has to say something useful about it.
 * Nothing is imported here on purpose: both bundles include it.
 */

/**
 * True for the graphics card dropping the session mid-run. ONNX reports it as a
 * run failure naming a lost device, or a buffer it can no longer map, e.g.
 * "Failed to execute 'mapAsync' on 'GPUBuffer': [Device] is lost". It takes the
 * loaded model down with it, so the only way on is the processor.
 */
export function isDeviceLost(message: string): boolean {
  return /is lost|was lost|lost the device|mapasync|gpubuffer|webgpu/i.test(message);
}
