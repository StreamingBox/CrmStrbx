import { afterEach, describe, expect, it } from "vitest";
import { streamingBoxSalesEnabled } from "@/server/streaming-box-sales/flag";

describe("bandera de ventas de Streaming Box", () => {
  const previous = process.env.STREAMING_BOX_SALES;
  afterEach(() => {
    if (previous === undefined) delete process.env.STREAMING_BOX_SALES;
    else process.env.STREAMING_BOX_SALES = previous;
  });

  it("permanece apagada si la instancia no la habilita explícitamente", () => {
    delete process.env.STREAMING_BOX_SALES;
    expect(streamingBoxSalesEnabled()).toBe(false);
    process.env.STREAMING_BOX_SALES = "true";
    expect(streamingBoxSalesEnabled()).toBe(false);
  });

  it("solo se activa con el valor explícito on", () => {
    process.env.STREAMING_BOX_SALES = "on";
    expect(streamingBoxSalesEnabled()).toBe(true);
  });
});
