/**
 * Unpacks a gzip file. Some hosts mark such files as compressed in transit, and then the browser has
 * already unpacked them before the app sees a byte, so only data that is still gzip is unpacked.
 */
export async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return data;
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
