import { describe, it, expect } from "vitest";
import { encrypt, decrypt } from "../crypto.js";

describe("crypto", () => {
  const key = "a".repeat(64); // 32 bytes hex

  it("encrypts and decrypts a string", () => {
    const plaintext = "123456:ABC-DEF";
    const encrypted = encrypt(plaintext, key);
    expect(encrypted).not.toBe(plaintext);
    const decrypted = decrypt(encrypted, key);
    expect(decrypted).toBe(plaintext);
  });

  it("produces different ciphertexts for same input (random IV)", () => {
    const plaintext = "token123";
    const a = encrypt(plaintext, key);
    const b = encrypt(plaintext, key);
    expect(a).not.toBe(b);
  });
});
