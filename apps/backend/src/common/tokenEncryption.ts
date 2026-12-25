import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const HEX_KEY = /^[0-9a-fA-F]{64}$/;

/** Marks a value as encrypted and versions the format. */
const PREFIX = "gse.v1.";

/** The stored token is unreadable, the user has to log in again. Any other error is a config problem. */
export class TokenDecryptionError extends Error {
  override name = "TokenDecryptionError";
}

/**
 * @returns Keys from the comma-separated `TOKEN_ENCRYPTION_KEY`, each 32 bytes of base64 or hex
 */
function readEncryptionKeysFromEnv(): Array<Buffer> {
  return (process.env["TOKEN_ENCRYPTION_KEY"] ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      const key = Buffer.from(value, HEX_KEY.test(value) ? "hex" : "base64");
      if (key.length !== KEY_BYTES) {
        throw new Error(
          `Invalid TOKEN_ENCRYPTION_KEY: expected ${KEY_BYTES} bytes (base64 or hex), got ${key.length}`,
        );
      }
      return key;
    });
}

/**
 * AES-256-GCM cipher for stored GitHub access tokens.
 * The first key encrypts, every key decrypts (rotation); with no key it is a pass-through.
 */
export class AccessTokenCipher {
  readonly #keys: ReadonlyArray<Buffer>;

  /**
   * @param keys First key encrypts, all decrypt; empty disables encryption
   */
  constructor(keys: ReadonlyArray<Buffer>) {
    this.#keys = keys;
  }

  /**
   * @returns Cipher for `TOKEN_ENCRYPTION_KEY`, throws on an invalid key
   */
  static fromEnv(): AccessTokenCipher {
    return new AccessTokenCipher(readEncryptionKeysFromEnv());
  }

  /**
   * @param value Value read from the database
   * @returns false for a legacy plaintext token
   */
  static isEncryptedValue(value: string): boolean {
    return value.startsWith(PREFIX);
  }

  /**
   * @returns true when at least one key is configured
   */
  get isEnabled(): boolean {
    return this.#keys.length > 0;
  }

  /**
   * @param token Plaintext GitHub access token
   * @param userId Bound to the ciphertext so it cannot be moved to another row
   * @returns Encrypted token, or plaintext if encryption is disabled
   */
  encrypt(token: string, userId: string): string {
    const [key] = this.#keys;
    if (!key) {
      return token;
    }

    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_BYTES,
    }).setAAD(Buffer.from(userId));
    const ciphertext = Buffer.concat([cipher.update(token), cipher.final()]);
    const parts = [iv, cipher.getAuthTag(), ciphertext].map((part) =>
      part.toString("base64"),
    );
    return PREFIX + parts.join(".");
  }

  /**
   * @param value `access_token` column; legacy plaintext passes through
   * @param userId Owner of the row
   * @returns Plaintext GitHub access token
   * @throws {TokenDecryptionError} malformed value or no key matches
   * @throws {Error} encrypted value but no key configured
   */
  decrypt(value: string, userId: string): string {
    if (!AccessTokenCipher.isEncryptedValue(value)) {
      return value;
    }
    if (!this.isEnabled) {
      throw new Error(
        "The stored access token is encrypted but TOKEN_ENCRYPTION_KEY is not set",
      );
    }
    const token = this.#decryptWith(this.#keys, value, userId);
    if (token === null) {
      throw new TokenDecryptionError(
        "Failed to decrypt the stored access token: no key in TOKEN_ENCRYPTION_KEY matches",
      );
    }
    return token;
  }

  /**
   * @param value `access_token` column
   * @param userId Owner of the row
   * @returns true if the value is already encrypted with the first key
   */
  isCurrent(value: string, userId: string): boolean {
    return (
      AccessTokenCipher.isEncryptedValue(value) &&
      this.#decryptWith(this.#keys.slice(0, 1), value, userId) !== null
    );
  }

  /**
   * @param keys Keys to try in order
   * @param value Encrypted value
   * @param userId Owner of the row
   * @returns Plaintext, or null if no key authenticates the value
   */
  #decryptWith(
    keys: ReadonlyArray<Buffer>,
    value: string,
    userId: string,
  ): string | null {
    const parts = value.slice(PREFIX.length).split(".");
    if (parts.length !== 3) {
      throw new TokenDecryptionError("Malformed encrypted access token");
    }
    const [iv, authTag, ciphertext] = parts.map((part) =>
      Buffer.from(part, "base64"),
    );
    // the `!ciphertext` check exists only for the type system, the ciphertext is always a Buffer
    if (
      iv?.length !== IV_BYTES ||
      authTag?.length !== AUTH_TAG_BYTES ||
      !ciphertext
    ) {
      throw new TokenDecryptionError("Malformed encrypted access token");
    }
    const aad = Buffer.from(userId);

    for (const key of keys) {
      try {
        const decipher = createDecipheriv(ALGORITHM, key, iv, {
          authTagLength: AUTH_TAG_BYTES,
        })
          .setAAD(aad)
          .setAuthTag(authTag);
        return Buffer.concat([
          decipher.update(ciphertext),
          decipher.final(),
        ]).toString();
      } catch {
        // wrong key, try the next one
      }
    }
    return null;
  }
}
