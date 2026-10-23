/** Conector de ventas de Streaming Box: deshabilitado hasta habilitarlo en VPS. */
export function streamingBoxSalesEnabled(): boolean {
  return process.env.STREAMING_BOX_SALES === "on";
}
