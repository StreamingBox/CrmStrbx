/** Bandera emoji con una familia de fuentes de emoji para evitar que se vea como `co`/`us`. */
export function CountryFlag({ flag }: { flag: string | null }) {
  if (!flag) return null;

  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 align-[-0.08em] leading-none"
      style={{
        fontFamily:
          '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif',
      }}
    >
      {flag}
    </span>
  );
}
