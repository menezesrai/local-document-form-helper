const enc = new TextEncoder(),
  dec = new TextDecoder();
const algorithm = { name: "AES-GCM", length: 256 };
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const bytes = (a) => new Uint8Array(a);
const params = (iv, scope) => ({
  name: "AES-GCM",
  iv,
  additionalData: enc.encode("form-helper:v1:" + scope),
  tagLength: 128,
});
async function seal(key, value, scope) {
  const iv = random(12),
    buf = enc.encode(JSON.stringify(value));
  try {
    return { iv, body: bytes(await crypto.subtle.encrypt(params(iv, scope), key, buf)) };
  } finally {
    buf.fill(0);
  }
}
async function open(key, packet, scope) {
  const buf = bytes(
    await crypto.subtle.decrypt(params(bytes(packet.iv), scope), key, bytes(packet.body)),
  );
  try {
    return JSON.parse(dec.decode(buf));
  } finally {
    buf.fill(0);
  }
}
export class MemoryBox {
  #packet;
  #key;
  async set(value) {
    const key = await crypto.subtle.generateKey(algorithm, false, ["encrypt", "decrypt"]);
    this.#packet = await seal(key, value, "batch");
    this.#key = key;
  }
  read() {
    if (!this.#key) throw new Error("Lote encerrado.");
    return open(this.#key, this.#packet, "batch");
  }
}
async function profileKey(pass, salt) {
  const raw = enc.encode(pass);
  try {
    const base = await crypto.subtle.importKey("raw", raw, "PBKDF2", false, ["deriveKey"]);
    return await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
      base,
      algorithm,
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    raw.fill(0);
  }
}
export async function unlock(pass, stored) {
  const packet = stored ? JSON.parse(stored) : null;
  if (stored && packet?.v !== 1) throw new Error("Versão inválida.");
  const salt = packet ? bytes(packet.salt) : random(16);
  const key = await profileKey(pass, salt);
  pass = null;
  return {
    profiles: packet ? await open(key, packet, "profiles") : [],
    async pack(profiles) {
      const { iv, body } = await seal(key, profiles, "profiles");
      return JSON.stringify({ v: 1, salt: [...salt], iv: [...iv], body: [...body] });
    },
  };
}
