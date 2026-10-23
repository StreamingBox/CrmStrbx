import { formatContactNumber } from "@/lib/contact-label";
import { CountryFlag } from "@/components/country-flag";

type ContactNumberLabelProps = {
  clientNumber: number | null;
  countryFlag: string | null;
  name: string;
  isReseller?: boolean;
  resellerNumber?: number | null;
};

/** Consecutivo del contacto y, si se conoce, su bandera de país. */
export function ContactNumberLabel({
  clientNumber,
  countryFlag,
  name,
  isReseller = false,
  resellerNumber = null,
}: ContactNumberLabelProps) {
  const label = isReseller && resellerNumber !== null
    ? `Revendedor ${String(resellerNumber).padStart(4, "0")}`
    : formatContactNumber(clientNumber);
  if (!label) return <>{name}</>;

  return (
    <>
      {countryFlag && (
        <>
          <CountryFlag flag={countryFlag} />{" "}
        </>
      )}
      {label}
    </>
  );
}
