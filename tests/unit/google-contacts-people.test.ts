import { describe, expect, it, vi } from "vitest";
import {
  GooglePeopleClient,
  GooglePeopleError,
} from "@/server/google-contacts/people";

describe("Google People API", () => {
  it("pagina contactos con el parámetro sources que acepta la API de Google", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ connections: [{ resourceName: "people/1" }], nextPageToken: "next" }))
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ connections: [{ resourceName: "people/2" }] }))
      );
    const client = new GooglePeopleClient("token-test", fetcher);

    const people = await client.listContacts();

    expect(people.map((person) => person.resourceName)).toEqual(["people/1", "people/2"]);
    const firstUrl = new URL(fetcher.mock.calls[0]![0] as string);
    const secondUrl = new URL(fetcher.mock.calls[1]![0] as string);
    expect(firstUrl.searchParams.get("pageSize")).toBe("1000");
    for (const url of [firstUrl, secondUrl]) {
      expect(url.searchParams.getAll("sources")).toEqual(["READ_SOURCE_TYPE_CONTACT"]);
      expect(url.searchParams.has("sources[]")).toBe(false);
    }
    expect(secondUrl.searchParams.get("pageToken")).toBe("next");
    expect(fetcher.mock.calls[0]![1]?.headers).toMatchObject({ authorization: "Bearer token-test" });
  });

  it("uses the People resource path and ETag metadata for contact updates", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ resourceName: "people/abc123" }))
    );
    const client = new GooglePeopleClient("token-test", fetcher);
    const contact = {
      resourceName: "people/abc123",
      metadata: { sources: [{ type: "CONTACT", id: "source-id", etag: "etag-1" }] },
      names: [{ givenName: "Cliente #000001" }],
    };

    await client.updateContact(contact);

    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toContain("/v1/people/abc123:updateContact?");
    expect(new URL(url as string).searchParams.get("updatePersonFields")).toBe(
      "names,phoneNumbers,biographies,userDefined"
    );
    expect(JSON.parse(String(init?.body))).toEqual(contact);
  });

  it("rejects malformed resource names instead of making a request", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const client = new GooglePeopleClient("token-test", fetcher);

    expect(() => client.getContact("not-a-person")).toThrow(GooglePeopleError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("converts People API errors to a safe status and reason", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { status: "FAILED_PRECONDITION" } }), { status: 400 })
    );
    const client = new GooglePeopleClient("token-test", fetcher);

    await expect(client.listContacts()).rejects.toMatchObject({
      status: 400,
      reason: "failed_precondition",
    });
  });

  it("retains only an invalid field path from Google errors, never their contact values", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({
        error: {
          status: "INVALID_ARGUMENT",
          details: [{
            fieldViolations: [{
              field: "person.names[0].givenName",
              description: "Rejected value: private contact name",
            }],
          }],
        },
      }), { status: 400 })
    );
    const client = new GooglePeopleClient("token-test", fetcher);

    const error = await client.listContacts().then(() => null, (failure: unknown) => failure);

    expect(error).toMatchObject({
      status: 400,
      reason: "invalid_argument:person.names[0].givenName",
    });
    expect(String(error)).not.toContain("private contact name");
  });
});
