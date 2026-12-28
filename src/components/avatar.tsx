"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { avatarColor, cn, initials } from "@/lib/utils";

/** Avatar de contacto: iniciales sobre color estable (FR-006). */
export function ContactAvatar({
  name,
  seed,
  contactId,
  photoUrl,
  size = "md",
}: {
  name: string;
  /** Semilla del color (id o teléfono): estable para el mismo contacto. */
  seed: string;
  /** ID CRM para recuperar la foto desde la línea Rust si aún no está cacheada. */
  contactId?: string;
  /** URL autenticada del asset local del CRM. */
  photoUrl?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [recoveredPhotoUrl, setRecoveredPhotoUrl] = useState<string | null>(null);
  const [refreshAttempted, setRefreshAttempted] = useState(false);
  useEffect(() => {
    setPhotoFailed(false);
    setRecoveredPhotoUrl(null);
    setRefreshAttempted(false);
  }, [contactId, photoUrl]);

  useEffect(() => {
    if (!contactId || refreshAttempted || recoveredPhotoUrl || (photoUrl && !photoFailed)) return;
    let cancelled = false;
    setRefreshAttempted(true);
    void fetch(`/api/contacts/${encodeURIComponent(contactId)}/profile-photo`, {
      method: "POST",
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) return null;
        const value = (await response.json()) as { profilePhotoUrl?: unknown };
        return typeof value.profilePhotoUrl === "string" ? value.profilePhotoUrl : null;
      })
      .then((url) => {
        if (!cancelled && url) {
          setRecoveredPhotoUrl(url);
          setPhotoFailed(false);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [contactId, photoFailed, photoUrl, recoveredPhotoUrl, refreshAttempted]);

  const displayedPhotoUrl = recoveredPhotoUrl ?? (photoFailed ? null : photoUrl);

  const sizes = {
    sm: "h-7 w-7 text-[10px]",
    md: "h-9 w-9 text-xs",
    lg: "h-12 w-12 text-sm",
  } as const;
  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white",
        sizes[size],
        avatarColor(seed)
      )}
      aria-hidden
    >
      <span>{initials(name)}</span>
      {displayedPhotoUrl && (
        <Image
          src={displayedPhotoUrl}
          alt=""
          fill
          sizes={size === "lg" ? "48px" : size === "md" ? "36px" : "28px"}
          unoptimized
          className="object-cover"
          onError={() => setPhotoFailed(true)}
        />
      )}
    </div>
  );
}
