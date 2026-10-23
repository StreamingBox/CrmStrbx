import { describe, expect, it } from "vitest";
import {
  googleContactBiography,
  googleContactMetadataForUpdate,
  googlePersonForCRM,
} from "@/server/google-contacts/sync";
import type { GooglePerson } from "@/server/google-contacts/people";

describe("mapeo de biografía a Google Contacts", () => {
  it("envía las notas como texto plano con el enum válido de People API", () => {
    expect(googleContactBiography("", "Llamar mañana")).toEqual({
      value: "--- Notas Strbx CRM ---\nLlamar mañana",
      contentType: "TEXT_PLAIN",
    });
  });

  it("preserva la biografía ajena al CRM y omite notas vacías", () => {
    expect(googleContactBiography("Información personal", null)).toEqual({
      value: "Información personal",
      contentType: "TEXT_PLAIN",
    });
    expect(googleContactBiography("", "  ")).toBeNull();
  });

  it("solo envía campos editables a Google y conserva los datos personalizados ajenos", () => {
    const existing: GooglePerson = {
      resourceName: "people/abc123",
      etag: "person-etag-output-only",
      metadata: {
        objectType: "PERSON",
        previousResourceNames: ["people/old"],
        sources: [{
          type: "CONTACT",
          id: "contact-source-id",
          etag: "source-etag",
          updateTime: "2026-10-22T00:00:00Z",
        }],
      },
      phoneNumbers: [{
        value: "+573001234567",
        type: "mobile",
        canonicalForm: "+573001234567",
        formattedType: "Móvil",
        metadata: { source: { type: "CONTACT" } },
      }],
      userDefined: [
        { key: "Preferencia", value: "WhatsApp", metadata: { primary: true } },
        { key: "Strbx CRM · Canal", value: "Anterior" },
      ],
      biographies: [{
        value: "Datos anteriores",
        contentType: "TEXT_PLAIN",
        metadata: { primary: true },
      }],
    };

    expect(googlePersonForCRM(existing, {
      phone: "+573001234567",
      label: "🇨🇴 Cliente #000001",
      contact: {
        clientNumber: 1,
        isReseller: false,
        resellerNumber: null,
        channel: "whatsapp",
        name: "Ana",
        notes: "Llamar mañana",
      },
    })).toEqual({
      resourceName: "people/abc123",
      names: [{ givenName: "🇨🇴 Cliente #000001" }],
      phoneNumbers: [{ value: "+573001234567", type: "mobile" }],
      biographies: [{
        value: "Datos anteriores\n\n--- Notas Strbx CRM ---\nLlamar mañana",
        contentType: "TEXT_PLAIN",
      }],
      userDefined: [
        { key: "Preferencia", value: "WhatsApp" },
        { key: "Strbx CRM · Número", value: "1" },
        { key: "Strbx CRM · Canal", value: "whatsapp" },
        { key: "Strbx CRM · Nombre original", value: "Ana" },
      ],
    });
  });

  it("sincroniza el nombre y número de revendedor en Google Contacts", () => {
    const person = googlePersonForCRM(null, {
      phone: "+573001234567",
      label: "🇨🇴 Revendedor 0001",
      contact: {
        clientNumber: 153,
        isReseller: true,
        resellerNumber: 1,
        channel: "whatsapp",
        name: "PeliPup",
        notes: null,
      },
    });

    expect(person.names).toEqual([{ givenName: "🇨🇴 Revendedor 0001" }]);
    expect(person.userDefined).toContainEqual({
      key: "Strbx CRM · Número",
      value: "Revendedor 0001",
    });
  });

  it("conserva id y etag del origen CONTACT y omite los metadatos de solo lectura", () => {
    expect(googleContactMetadataForUpdate({
      metadata: {
        objectType: "PERSON",
        previousResourceNames: ["people/old"],
        linkedPeopleResourceNames: ["people/linked"],
        deleted: false,
        sources: [
          {
            type: "PROFILE",
            id: "profile-id",
            etag: "profile-etag",
            updateTime: "2026-10-22T00:00:00Z",
            profileMetadata: { objectType: "PERSON" },
          },
          {
            type: "CONTACT",
            id: "contact-id",
            etag: "contact-etag",
            updateTime: "2026-10-22T00:00:00Z",
          },
        ],
      },
    })).toEqual({
      sources: [{ type: "CONTACT", id: "contact-id", etag: "contact-etag" }],
    });
  });

  it("rechaza un etag sin id de origen en lugar de enviar una actualización inválida", () => {
    expect(() => googleContactMetadataForUpdate({
      metadata: { sources: [{ type: "CONTACT", etag: "contact-etag" }] },
    })).toThrow("contact_source_etag_missing");
  });

  it("no manda a Google campos personalizados vacíos ni teléfonos con espacios externos", () => {
    const person = googlePersonForCRM({
      resourceName: "people/abc123",
      phoneNumbers: [
        { value: "  +573001234567  ", type: "mobile" },
        { value: "   " },
      ],
      userDefined: [{ key: "Campo vacío", value: "   " }],
    }, {
      phone: "+573001234567",
      label: "Cliente #000001",
      contact: {
        clientNumber: null,
        isReseller: false,
        resellerNumber: null,
        channel: "whatsapp",
        name: "   ",
        notes: null,
      },
    });

    expect(person.phoneNumbers).toEqual([{ value: "+573001234567", type: "mobile" }]);
    expect(person.userDefined).toEqual([
      { key: "Strbx CRM · Canal", value: "whatsapp" },
    ]);
  });
});
