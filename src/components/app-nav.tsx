"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, Download, LogOut, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import type { Branding } from "@/lib/branding";
import type { ThemePreference } from "@/lib/theme";
import { cn, initials } from "@/lib/utils";
import {
  ANDROID_APP_DOWNLOAD_URL,
  appNavGroups,
  isNavActive,
  SETTINGS_ITEM,
  type NavItem,
} from "@/lib/nav";
import { signOut } from "@/lib/auth/client";
import { useEvents } from "@/components/use-events";
import { createCoalescedRefresh } from "@/lib/inbox-refresh";
import { ThemeToggle } from "@/components/theme-toggle";
import { BrandLogo, BrandTile } from "@/components/brand-mark";
import { AvailabilityControl } from "@/components/availability-control";
import {
  BUILD_COMMIT,
  UNVERIFIED_COMMIT_NOTE,
  versionLabel,
  versionTitle,
  type ResolvedCommit,
} from "@/lib/version";

/**
 * Un renglón del menú, como el `side-item` del mockup de la landing: texto
 * semibold, esquinas de 9px y, activo, lavado del acento con tinta azul.
 * Exportado para la vista previa de Configuración → Marca, que pinta la barra.
 */
export function navItemClass(active: boolean, collapsed = false) {
  return cn(
    "flex items-center gap-[10px] rounded-sm px-2.5 py-2.5 text-[13.5px] font-semibold transition-colors lg:py-2",
    collapsed && "lg:relative lg:justify-center lg:gap-0 lg:px-0",
    // Acento sólido: dentro de `.nav-dark` es el calculado para fondo oscuro,
    // así que contrasta con la barra (≥ 3.5:1) sea cual sea el white-label.
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "bg-brand-tint text-brand-text"
      : "text-text-2 hover:bg-accent hover:text-foreground"
  );
}

export function AppNav({
  branding,
  userName,
  role,
  theme,
  commit,
  agenda = false,
  streamingBoxSales = false,
  kicker = "CRM · WhatsApp",
  open = false,
  onClose,
}: {
  branding: Branding;
  userName: string;
  role: string;
  theme: ThemePreference;
  /**
   * Commit resuelto en el servidor. Gana al de build porque puede venir de la
   * plataforma cuando quien construyó no lo pasó como build-arg — y en ese
   * caso llega con `verified: false`, y la insignia lo dice.
   */
  commit?: ResolvedCommit;
  /** 028 — La etiqueta bajo el logo; la decide el servidor por los canales. */
  kicker?: string;
  /**
   * 015 — ¿hay agenda en esta instancia? Viene del servidor por prop y no se
   * deduce de los datos: una instancia con la agenda encendida pero sin citas
   * todavía debe ver la entrada igual.
   */
  agenda?: boolean;
  /** 049 — integración de ventas opcional. */
  streamingBoxSales?: boolean;
  /** Solo aplica por debajo de `lg`: en escritorio el lateral es fijo. */
  open?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const unreadRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("strbx.crm.sidebar-collapsed") === "true");
    } catch {
      // Si el navegador bloquea localStorage, la barra sigue siendo usable.
    }
  }, []);

  const refetchUnread = useMemo(() => createCoalescedRefresh(async () => {
    if (document.visibilityState === "hidden") return;
    const res = await fetch("/api/conversations/unread-count", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const data = await res.json().catch(() => null) as { unreadCount?: unknown } | null;
    if (typeof data?.unreadCount === "number" && Number.isFinite(data.unreadCount)) {
      setUnread(data.unreadCount);
    }
  }), []);

  useEffect(() => {
    void refetchUnread();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refetchUnread();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refetchUnread]);

  const scheduleUnreadRefetch = useCallback(() => {
    if (document.visibilityState === "hidden") return;
    if (unreadRefreshTimer.current) return;
    unreadRefreshTimer.current = setTimeout(() => {
      unreadRefreshTimer.current = null;
      void refetchUnread();
    }, 250);
  }, [refetchUnread]);
  useEffect(() => () => {
    if (unreadRefreshTimer.current) clearTimeout(unreadRefreshTimer.current);
  }, []);

  useEvents({
    onMessageNew: scheduleUnreadRefetch,
    onConversationUpdated: scheduleUnreadRefetch,
    onConversationDeleted: scheduleUnreadRefetch,
    onReconnect: scheduleUnreadRefetch,
  });

  const version = commit ?? { commit: BUILD_COMMIT, verified: BUILD_COMMIT !== "" };
  // #87 — Qué hay en el menú y en qué grupo lo decide `appNavGroups`; aquí
  // solo se pinta.
  const groups = appNavGroups({ agenda, streamingBoxSales, role });

  function renderItem(item: NavItem) {
    const active = isNavActive(pathname, item.href);
    const accessibleLabel = item.badge && unread > 0
      ? `${item.label}, ${unread} no leídos`
      : item.label;
    return (
      <Link
        key={item.href}
        href={item.href}
        className={navItemClass(active, collapsed)}
        aria-label={accessibleLabel}
        title={collapsed ? item.label : undefined}
        aria-current={active ? "page" : undefined}
      >
        <item.icon
          className={cn("h-5 w-5 shrink-0", active ? "text-brand" : "text-text-3")}
          strokeWidth={1.8}
          aria-hidden
        />
        <span className={cn("flex-1", collapsed && "lg:hidden")}>{item.label}</span>
        {item.badge && unread > 0 && (
          <span className={cn(
            "flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1.5 text-[10.5px] font-bold text-brand-fg",
            collapsed && "lg:right-0.5 lg:top-0.5 lg:h-2 lg:w-2 lg:min-w-0 lg:p-0 lg:text-[0px]"
          )}>
            {unread}
          </span>
        )}
      </Link>
    );
  }

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("strbx.crm.sidebar-collapsed", String(next));
    } catch {
      // El cambio visual funciona aunque no se pueda guardar la preferencia.
    }
  }

  return (
    <aside
      // Móvil: cajón que se desliza desde la izquierda (siempre montado, así
      // la transición corre en ambos sentidos). Escritorio: columna fija.
      // `visibility` va en la transición a propósito: al cerrar mantiene el
      // cajón visible mientras se desliza y recién entonces lo oculta, que es
      // lo que lo saca del orden de tabulación en móvil.
      className={cn(
        // `text-foreground` explícito: sin él, el texto sin color propio (el
        // nombre del usuario, el nombre white-label en BrandLogo) hereda el
        // color YA CALCULADO en <body> con el tema de la página, no el de
        // `.nav-dark` — y un texto oscuro sobre este fondo oscuro se pierde.
        "nav-dark fixed inset-y-0 left-0 z-50 flex w-[17rem] shrink-0 flex-col overflow-y-auto border-r bg-subtle px-3 pb-3.5 pt-4 text-foreground transition-[transform,visibility,width] duration-200",
        "lg:static lg:visible lg:z-auto lg:w-56 lg:translate-x-0 lg:overflow-visible lg:transition-[width]",
        collapsed && "lg:w-16 lg:px-2",
        open ? "visible translate-x-0 shadow-pop" : "invisible -translate-x-full"
      )}
    >
      {/* Marca: el logo de Vocero o, white-label, la inicial y el nombre */}
      <div className={cn(
        "mb-5 flex items-start gap-1.5 px-2 pt-0.5",
        collapsed && "lg:mb-3 lg:flex-col lg:items-center lg:gap-2 lg:px-0"
      )}>
        {/* En móvil el cajón necesita su propio cierre: el velo no siempre es
            alcanzable con el pulgar. */}
        <button
          onClick={onClose}
          aria-label="Cerrar el menú"
          className="-ml-1 mt-0.5 rounded-md p-1.5 text-text-3 hover:bg-accent hover:text-foreground lg:hidden"
        >
          <X className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
        <div className={cn("min-w-0 flex-1", collapsed && "lg:flex lg:flex-col lg:items-center lg:gap-2")}>
          <div className={cn(
            "flex items-center justify-between",
            collapsed && "lg:flex-col lg:justify-center lg:gap-2"
          )}>
            <BrandLogo branding={branding} className={collapsed ? "lg:hidden" : undefined} />
            <BrandTile
              branding={branding}
              className={cn("hidden h-8 w-8 rounded-lg", collapsed && "lg:flex")}
            />
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expandir barra lateral" : "Contraer barra lateral"}
              aria-expanded={!collapsed}
              title={collapsed ? "Expandir barra lateral" : "Contraer barra lateral"}
              className="hidden rounded-md p-1.5 text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
            >
              {collapsed
                ? <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.8} />
                : <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.8} />}
            </button>
          </div>
          <span className={cn("kicker mt-2 block", collapsed && "lg:hidden")}>{kicker}</span>
        </div>
      </div>

      <div className={cn("mb-3", collapsed && "lg:mb-2")}>
        <AvailabilityControl role={role} collapsed={collapsed} />
      </div>

      {/* Grupos con encabezado pequeño, sin letras ni colapsables: se leen
          de arriba abajo como una lista de lo que hay. Un grupo sin título
          (Resultados) es una entrada suelta separada por el espacio. */}
      <nav className={cn("flex flex-col gap-4", collapsed && "lg:gap-2")} aria-label="Secciones">
        {groups.map((group, i) => (
          <div key={group.title ?? i} className="flex flex-col gap-0.5">
            {group.title && (
              <span className={cn("kicker mb-1 block px-2.5", collapsed && "lg:hidden")} aria-hidden>
                {group.title}
              </span>
            )}
            {group.items.map(renderItem)}
          </div>
        ))}
      </nav>

      <div className="flex-1" />

      <a
        href={ANDROID_APP_DOWNLOAD_URL}
        download="strbx-crm.apk"
        onClick={onClose}
        className={navItemClass(false, collapsed)}
        aria-label="Descargar app Android de Strbx CRM"
        title="Descargar app Android"
      >
        <Download className="h-5 w-5 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
        <span className={cn("flex-1", collapsed && "lg:hidden")}>Descargar app Android</span>
      </a>

      {/* Ajustes va abajo, solo: no es trabajo del día. */}
      {renderItem(SETTINGS_ITEM)}

      <div className={cn(
        "mt-1 flex items-center gap-2.5 rounded-sm px-2.5 py-2 hover:bg-accent",
        collapsed && "lg:flex-col lg:items-center lg:gap-1 lg:px-0"
      )}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-text">
          {initials(userName)}
        </span>
        <span className={cn("min-w-0 flex-1", collapsed && "lg:hidden")}>
          <span className="block truncate text-[13px] font-semibold">{userName}</span>
          <span className="block truncate text-[11px] text-text-3">
            {role === "owner" ? "Propietario" : "Equipo"} · En línea
          </span>
        </span>
        <ThemeToggle initial={theme} />
        <button
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          className="rounded p-1 text-text-3 hover:text-foreground"
          onClick={async () => {
            await signOut();
            router.push("/login");
            router.refresh();
          }}
        >
          <LogOut className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </div>

      {/* Qué versión está corriendo. Discreta pero siempre visible: la duda
          "¿ya se desplegó?" aparece justo cuando algo no funciona, y mandar a
          alguien a comparar commits en el servidor significa que no lo hará. */}
      {/* `text-2` y no `text-3`: a 10.5px, el gris más claro no pasa AA contra
          el fondo de la barra. Discreta sí, ilegible no. */}
      {/* El nombre sale de la marca, no de una constante: esto es white-label,
          y una instancia rebautizada que dice "Vocero" en el tooltip delata el
          producto de debajo justo donde el operador la mira todos los días. */}
      {/* Un commit que no salió del build lo dice (#50): presentarlo igual
          que uno verificado es la insignia mintiendo justo cuando alguien la
          consulta para saber qué código corre. El aviso es el ícono (color de
          advertencia: basta 3:1 para un gráfico) y el texto va en `text-2`,
          que pasa AA sobre la barra en cualquier tema. */}
      <p
        className={cn("mt-2 px-2.5 font-mono text-[10.5px] tracking-[0.06em] text-text-2", collapsed && "lg:px-0 lg:text-center")}
        title={versionTitle(branding.name, version)}
      >
        <span className={collapsed ? "lg:hidden" : undefined}>{versionLabel(version.commit)}</span>
        {collapsed && <span className="hidden lg:inline">v</span>}
        {version.commit && !version.verified && (
          <span className="mt-0.5 flex items-center gap-1">
            <AlertTriangle
              className="h-3 w-3 shrink-0 text-warning-text"
              strokeWidth={2}
              aria-hidden
            />
            {UNVERIFIED_COMMIT_NOTE}
          </span>
        )}
      </p>
    </aside>
  );
}
