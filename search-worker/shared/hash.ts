// SHA-256 via Web Crypto: available as globalThis.crypto in Node 20+ and in
// Workers, so the same code runs in both.

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Identity of an embedding: the model plus the exact text embedded. Changing
 * the model changes every hash, so a model switch can never reuse old vectors.
 */
export function chunkHash(model: string, embeddedText: string): Promise<string> {
  return sha256Hex(`${model}\n${embeddedText}`);
}
