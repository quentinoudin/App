import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("réglages", () => {
  let mod: typeof import("@/lib/settings");
  beforeAll(async () => {
    process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "reglages-"));
    vi.resetModules();
    mod = await import("@/lib/settings");
  });

  it("la page prime sur l'environnement, et effacer revient à l'environnement", () => {
    process.env.GEMINI_API_KEY = "cle-env-1234";
    expect(mod.getSetting("GEMINI_API_KEY")).toBe("cle-env-1234");
    expect(mod.settingSource("GEMINI_API_KEY")).toBe("env");
    mod.saveSettings({ GEMINI_API_KEY: "  cle-page-abcd  " });
    expect(mod.getSetting("GEMINI_API_KEY")).toBe("cle-page-abcd");
    expect(mod.settingSource("GEMINI_API_KEY")).toBe("page");
    mod.saveSettings({ GEMINI_API_KEY: "" });
    expect(mod.getSetting("GEMINI_API_KEY")).toBe("cle-env-1234");
    delete process.env.GEMINI_API_KEY;
  });

  it("ne renvoie jamais une clé en clair", () => {
    mod.saveSettings({ ANTHROPIC_API_KEY: "sk-ant-secret-WXYZ", PUBLIC_URL: "https://x.fr" });
    const state = mod.settingsState();
    const key = state.find((s) => s.name === "ANTHROPIC_API_KEY")!;
    expect(key.display).toBe("••••WXYZ");
    expect(JSON.stringify(state)).not.toContain("sk-ant-secret");
    expect(state.find((s) => s.name === "PUBLIC_URL")!.display).toBe("https://x.fr");
  });
});
