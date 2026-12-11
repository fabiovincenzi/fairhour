import { describe, expect, it } from "vitest";
import type { AuthEnv } from "./env";
import { parseAuthEnv } from "./env";
import {
  buildPasskeyOptions,
  createPasskeyPlugin,
  PASSKEY_MODEL_NAME,
  PASSKEY_RP_NAME,
  PASSKEY_TABLE_FIELD_MAP,
} from "./passkeys";

function env(overrides: Record<string, string | undefined> = {}): AuthEnv {
  return parseAuthEnv({
    BETTER_AUTH_SECRET: "s".repeat(32),
    ...overrides,
  });
}

describe("buildPasskeyOptions", () => {
  it("derives the relying-party id and origin from the app URL", () => {
    const options = buildPasskeyOptions(env({ APP_URL: "https://fairhour.example.com" }));

    expect(options.rpID).toBe("fairhour.example.com");
    expect(options.origin).toBe("https://fairhour.example.com");
  });

  it("keeps localhost usable in development", () => {
    const options = buildPasskeyOptions(env());

    expect(options.rpID).toBe("localhost");
    expect(options.origin).toBe("http://localhost:3000");
  });

  it("names the relying party after the app", () => {
    expect(buildPasskeyOptions(env()).rpName).toBe(PASSKEY_RP_NAME);
    expect(PASSKEY_RP_NAME).toBe("Fairhour");
  });

  it("maps the plugin model to the passkeys table and its snake-case columns", () => {
    const schema = buildPasskeyOptions(env()).schema;

    expect(schema?.passkey?.modelName).toBe(PASSKEY_MODEL_NAME);
    expect(schema?.passkey?.modelName).toBe("passkeys");
    expect(schema?.passkey?.fields).toEqual(PASSKEY_TABLE_FIELD_MAP);
    expect(schema?.passkey?.fields).toMatchObject({
      publicKey: "public_key",
      userId: "user_id",
      credentialID: "credential_id",
      deviceType: "device_type",
      backedUp: "backed_up",
      createdAt: "created_at",
    });
  });
});

describe("createPasskeyPlugin", () => {
  it("registers the passkey plugin with the configured options", () => {
    const plugin = createPasskeyPlugin(env({ APP_URL: "https://fairhour.example.com" }));

    expect(plugin.id).toBe("passkey");
    expect(plugin.options?.rpID).toBe("fairhour.example.com");
    expect(plugin.options?.rpName).toBe(PASSKEY_RP_NAME);
  });
});
