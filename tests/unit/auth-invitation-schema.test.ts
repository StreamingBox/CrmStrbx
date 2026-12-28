import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { invitation } from "@/lib/db/schema";

const RAIZ = path.resolve(import.meta.dirname, "..", "..");

describe("esquema de invitaciones de Better Auth", () => {
  it("declara createdAt con el nombre y default esperados por Drizzle", () => {
    expect(invitation.createdAt.name).toBe("created_at");
    expect(invitation.createdAt.notNull).toBe(true);
    expect(invitation.createdAt.hasDefault).toBe(true);
  });

  it("incluye una migración aditiva registrada para bases existentes", () => {
    const sql = readFileSync(
      path.join(RAIZ, "drizzle/mysql/0030_auth_invitation_created_at.sql"),
      "utf8"
    );
    const journal = readFileSync(
      path.join(RAIZ, "drizzle/mysql/meta/_journal.json"),
      "utf8"
    );

    expect(sql).toMatch(/ALTER TABLE `invitation` ADD `created_at` datetime DEFAULT CURRENT_TIMESTAMP NOT NULL/i);
    expect(journal).toContain('"tag": "0030_auth_invitation_created_at"');
  });
});
