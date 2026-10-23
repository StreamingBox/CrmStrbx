import { formatContactNumber } from "@/lib/contact-label";
import { CountryFlag } from "@/components/country-flag";

type ContactNumberLabelProps = {
  clientNumber: number | null;
  countryFlag: string | null;
  name: string;
};

/** Consecutivo del contacto y, si se conoce, su bandera de país. */
export function ContactNumberLabel({
  clientNumber,
  countryFlag,
  name,
}: ContactNumberLabelProps) {
  if (clientNumber === null) return <>{name}</>;

  return (
    <>
      {countryFlag && (
        <>
          <CountryFlag flag={countryFlag} />{" "}
        </>
      )}
      {formatContactNumber(clientNumber)}
    </>
  );
}
