"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { avatarColor, cn, initials } from "@/lib/utils";

/** Avatar de contacto: iniciales sobre color estable (FR-006). */
export function ContactAvatar({
  name,
  seed,
  photoUrl,
  size = "md",
}: {
  name: string;
  /** Semilla del color (id o teléfono): estable para el mismo contacto. */
  seed: string;
  /** URL autenticada del asset local del CRM. */
  photoUrl?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => setPhotoFailed(false), [photoUrl]);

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
      {photoUrl && !photoFailed && (
        <Image
          src={photoUrl}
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
