import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ANDROID_APP_DOWNLOAD_URL } from "@/lib/nav";

describe("descarga de app Android", () => {
  it("incluye un APK real en la ruta enlazada desde el menú", () => {
    const relativePath = new URL(ANDROID_APP_DOWNLOAD_URL, "https://crm.test").pathname.replace(/^\//, "");
    const apk = readFileSync(resolve(process.cwd(), "public", relativePath));

    expect(apk.subarray(0, 4).toString("binary")).toBe("PK\u0003\u0004");
    expect(apk.byteLength).toBeGreaterThan(10_000);
  });
});
