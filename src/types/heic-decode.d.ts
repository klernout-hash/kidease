declare module "heic-decode" {
  type DecodedHeic = { width: number; height: number; data: Uint8ClampedArray };

  export default function decode(options: {
    buffer: Uint8Array | ArrayBuffer;
  }): Promise<DecodedHeic>;

  /** Reads image sizes without decoding pixels. Call `dispose()` when done. */
  export function all(options: {
    buffer: Uint8Array | ArrayBuffer;
  }): Promise<
    Array<{ width: number; height: number; decode: () => Promise<DecodedHeic> }> & { dispose: () => void }
  >;
}
