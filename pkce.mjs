import { createHash, randomBytes } from "node:crypto";

const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

/** RFC 7636 code_verifier. 32 random bytes, base64url, no padding. */
export function createCodeVerifier() {
  return randomBytes(32).toString("base64url");
}

/** S256 code_challenge: base64url(SHA-256(verifier)), no padding. */
export function codeChallengeS256(verifier) {
  if (typeof verifier !== "string" || !VERIFIER_PATTERN.test(verifier)) {
    throw new Error("PKCE code_verifier must be 43 to 128 unreserved characters.");
  }
  return createHash("sha256").update(verifier).digest("base64url");
}

export function createPkcePair() {
  const verifier = createCodeVerifier();
  return { verifier, challenge: codeChallengeS256(verifier), method: "S256" };
}
