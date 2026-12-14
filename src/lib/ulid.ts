import { getRandomBytes } from "expo-crypto";

/**
 * A ULID made on the phone (D45: ids made where the record is made, like every Kheengz table): 48 bits of time and 80
 * random bits from the phone's secure random source, in Crockford's base 32, lower case as Laravel stores them. Sorts
 * by when it was made.
 */
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

export function ulid(now = Date.now()): string {
  let time = "";
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const bytes = getRandomBytes(10);
  let bits = 0;
  let value = 0;
  let random = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      random += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return time + random;
}
