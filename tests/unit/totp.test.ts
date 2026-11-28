import { describe, it, expect } from "vitest";
import { base32Decode, base32Encode, hotp, newTotpSecret, totp, verifyTotp } from "@/lib/totp";

// RFC 6238 Appendix B: ASCII secret "12345678901234567890", SHA-1.
const SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP (RFC 6238)", () => {
  it("base32 round-trips", () => {
    expect(SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(SECRET).toString()).toBe("12345678901234567890");
  });
  it("matches the RFC test vectors (last 6 digits)", () => {
    expect(totp(SECRET, 59_000)).toBe("287082");
    expect(totp(SECRET, 1111111109_000)).toBe("081804");
    expect(totp(SECRET, 1234567890_000)).toBe("005924");
    expect(hotp(SECRET, 1)).toBe("287082");
  });
  it("accepts ±1 step and rejects others/malformed", () => {
    const now = 1_800_000_000_000;
    expect(verifyTotp(SECRET, totp(SECRET, now - 30_000), now)).toBe(true);
    expect(verifyTotp(SECRET, totp(SECRET, now + 30_000), now)).toBe(true);
    expect(verifyTotp(SECRET, totp(SECRET, now - 120_000), now)).toBe(false);
    expect(verifyTotp(SECRET, "12345", now)).toBe(false);
    expect(verifyTotp(SECRET, "abcdef", now)).toBe(false);
  });
  it("generates 160-bit secrets", () => {
    expect(base32Decode(newTotpSecret()).length).toBe(20);
  });
});
