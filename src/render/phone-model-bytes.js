// The transport is lossless. Feed the same GLB bytes into the normal loader.
// Keep the progress bar in wire bytes even though the decoded file is larger.
export async function phoneModelBytes(url, fallback, onProgress = null) {
  if (typeof DecompressionStream !== "function") return fallback();
  try {
    const response = await fetch(url + ".gz.bin");
    if (!response.ok || !response.body) throw new Error("Phone model unavailable");
    let stream = response.body;
    if (onProgress) {
      const total = Number(response.headers.get("content-length")) || 0;
      let loaded = 0;
      stream = stream.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            loaded += chunk.byteLength;
            onProgress(loaded, total);
            controller.enqueue(chunk);
          },
        }),
      );
    }
    const bytes = await new Response(stream.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const header = new DataView(bytes);
    if (bytes.byteLength < 12 || header.getUint32(0, true) !== 0x46546c67 ||
        header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytes.byteLength) {
      throw new Error("Invalid GLB");
    }
    return bytes;
  } catch {
    // An older deployment, a stale cache or a failed stream still has the original.
    return fallback();
  }
}
