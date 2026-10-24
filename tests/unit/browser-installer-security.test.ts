import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

describe("ZIP de instalador de navegador deshabilitado", () => {
  it("rechaza extraer antes de abrir un ZIP o escribir en el sistema", async () => {
    const root = createRequire(import.meta.url);
    const web = createRequire(root.resolve("whatsapp-web.js"));
    const puppeteer = createRequire(web.resolve("puppeteer"));
    const browsers = createRequire(puppeteer.resolve("@puppeteer/browsers"));
    const extract = browsers("extract-zip") as (source: string, options: { dir: string }) => Promise<void>;
    await expect(extract("zip-ficticio-que-no-existe.zip", { dir: "/no-escribir" }))
      .rejects.toMatchObject({ code: "BROWSER_ZIP_EXTRACTION_DISABLED" });
  });
});
