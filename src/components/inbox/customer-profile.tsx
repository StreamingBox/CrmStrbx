"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, CalendarDays, ChevronDown, LoaderCircle, RotateCw, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Purchase = {
  id: string;
  purchaseOrderId: number;
  orderCode: string;
  subscriptionId: number;
  accountId: number;
  platformPriceId: number;
  platformName: string;
  durationDays: number;
  profileNumber: number | null;
  soldOn: string;
  expiresOn: string;
  totalCents: number | null;
  currency: string | null;
};

export type CustomerRenewalTarget = Pick<Purchase, "purchaseOrderId" | "orderCode" | "subscriptionId" | "accountId" | "platformPriceId" | "platformName" | "durationDays">;

type Reminder = {
  id: string;
  orderCode: string;
  platformName: string;
  remindOn: string;
  expiresOn: string;
  status: "pending" | "sending" | "needs_review";
};

type Appointment = {
  id: string;
  status: "agendada" | "realizada" | "no_show" | "cancelada";
  date: string;
  time: string;
  durationMinutes: number;
  notes: string | null;
  meetingLink: string | null;
};

type CustomerProfileData = {
  canManageReminders: boolean;
  salesEnabled: boolean;
  calendarEnabled: boolean;
  purchases: Purchase[];
  recoverableDeliveries: Array<{ messageId: string; orderCode: string; subscriptionId: number }>;
  purchasesMayHaveMore: boolean;
  reminders: Reminder[];
  remindersMayHaveMore: boolean;
  appointments: Appointment[];
  appointmentsMayHaveMore: boolean;
};

type PurchaseOrder = Omit<Purchase, "profileNumber" | "id" | "subscriptionId" | "accountId" | "platformPriceId" | "platformName" | "durationDays" | "expiresOn"> & {
  items: Array<Pick<Purchase, "id" | "subscriptionId" | "accountId" | "platformPriceId" | "platformName" | "durationDays" | "expiresOn" | "profileNumber">>;
};

function groupPurchases(rows: Purchase[]): PurchaseOrder[] {
  const orders = new Map<number, PurchaseOrder>();
  for (const row of rows) {
    let order = orders.get(row.purchaseOrderId);
    if (!order) {
      order = {
        purchaseOrderId: row.purchaseOrderId,
        orderCode: row.orderCode,
        soldOn: row.soldOn,
        totalCents: row.totalCents,
        currency: row.currency,
        items: [],
      };
      orders.set(row.purchaseOrderId, order);
    }
    order.items.push({
      id: row.id,
      subscriptionId: row.subscriptionId,
      accountId: row.accountId,
      platformPriceId: row.platformPriceId,
      platformName: row.platformName,
      durationDays: row.durationDays,
      profileNumber: row.profileNumber,
      expiresOn: row.expiresOn,
    });
  }
  return [...orders.values()];
}

function dateLabel(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year!, month! - 1, day!)));
}

function totalLabel(cents: number | null, currency: string | null): string | null {
  if (cents === null || !currency) return null;
  try {
    return new Intl.NumberFormat("es-CO", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toLocaleString("es-CO")} ${currency}`;
  }
}

const APPOINTMENT_STATUS: Record<Appointment["status"], string> = {
  agendada: "Programada",
  realizada: "Realizada",
  no_show: "No asistió",
  cancelada: "Cancelada",
};

const REMINDER_STATUS: Record<Reminder["status"], string> = {
  pending: "Programado",
  sending: "Enviando",
  needs_review: "Requiere revisión",
};

export function CustomerProfile({
  contactId,
  refreshKey = 0,
  onRenew,
}: {
  contactId: string;
  refreshKey?: number;
  onRenew?: (target: CustomerRenewalTarget) => void;
}) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<CustomerProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [disablingId, setDisablingId] = useState<string | null>(null);
  const [recoveringId, setRecoveringId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const purchases = useMemo(() => groupPurchases(profile?.purchases ?? []), [profile?.purchases]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/contacts/${encodeURIComponent(contactId)}/profile`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.message ?? "No se pudo cargar el perfil del cliente");
        return data as CustomerProfileData;
      })
      .then(setProfile)
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "No se pudo cargar el perfil del cliente");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [contactId, open, refreshKey, retry]);

  async function recoverDelivery(messageId: string) {
    setRecoveringId(messageId);
    setNotice(null);
    try {
      const response = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/profile`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messageId }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message ?? "No se pudo recuperar la entrega");
      setRetry((value) => value + 1);
      setNotice("Venta recuperada. No se realizó ningún cobro ni envío.");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "No se pudo recuperar la entrega");
    } finally {
      setRecoveringId(null);
    }
  }

  async function disableReminder(reminderId: string) {
    setDisablingId(reminderId);
    setNotice(null);
    try {
      const response = await fetch(`/api/contacts/${encodeURIComponent(contactId)}/profile`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reminderId }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message ?? "No se pudo desactivar el recordatorio");
      setProfile((current) => current && {
        ...current,
        reminders: current.reminders.filter((reminder) => reminder.id !== reminderId),
      });
      setRetry((value) => value + 1);
      setNotice("Recordatorio desactivado.");
      setConfirmingId(null);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "No se pudo desactivar el recordatorio");
    } finally {
      setDisablingId(null);
    }
  }

  return (
    <section className="border-b">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold">Perfil del cliente</span>
          <span className="mt-0.5 block truncate text-[10px] text-text-3">
            {profile
              ? `${purchases.length} ventas · ${profile.appointments.length} citas · ${profile.reminders.length} recordatorios`
              : "Ventas, agenda e información útil"}
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-text-3 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-2 px-3 pb-3">
          {loading && !profile ? (
            <p className="flex items-center gap-2 px-1 py-2 text-xs text-text-3" role="status">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Cargando perfil…
            </p>
          ) : error && !profile ? (
            <div className="rounded-md border p-2.5">
              <p className="text-xs text-danger-text" role="alert">{error}</p>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => setRetry((value) => value + 1)}>
                Reintentar
              </Button>
            </div>
          ) : profile ? (
            <>
              <details className="rounded-md border bg-subtle/40">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 text-xs font-medium marker:hidden">
                  <ShoppingBag className="h-3.5 w-3.5 text-text-3" />
                  Ventas y cuentas
                  <span className="ml-auto text-[10px] text-text-3">{purchases.length}</span>
                </summary>
                <div className="space-y-2 border-t px-2.5 py-2">
                  {!profile.salesEnabled ? (
                    <p className="text-[11px] text-text-3">La función de ventas está desactivada.</p>
                  ) : purchases.length === 0 ? (
                    <p className="text-[11px] text-text-3">No hay compras registradas para este cliente.</p>
                  ) : (
                    <>
                      {purchases.map((order) => (
                        <article key={order.purchaseOrderId} className="border-b pb-2 last:border-0 last:pb-0">
                          <div className="flex items-start justify-between gap-2 text-[10px]">
                            <span className="font-medium text-text-2">{order.orderCode}</span>
                            <span className="shrink-0 text-text-3">
                              {totalLabel(order.totalCents, order.currency) ?? dateLabel(order.soldOn)}
                            </span>
                          </div>
                          <ul className="mt-1 space-y-1">
                            {order.items.map((item) => (
                              <li key={item.id} className="flex items-center justify-between gap-2 text-[11px] leading-snug">
                                <span className="min-w-0">
                                  <span className="block">{item.platformName} · {item.durationDays} días</span>
                                  <span className="block text-[10px] text-text-3">Cuenta #{item.accountId} · ID #{item.subscriptionId}{item.profileNumber !== null ? ` · Perfil ${item.profileNumber}` : ""}</span>
                                  <span className="block text-[10px] text-text-3">Vence {dateLabel(item.expiresOn)}</span>
                                </span>
                                {onRenew && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 shrink-0 gap-1 px-2 text-[10px]"
                                    aria-label={`Renovar ${item.platformName} por ${item.durationDays} días`}
                                    onClick={() => onRenew({
                                      purchaseOrderId: order.purchaseOrderId,
                                      orderCode: order.orderCode,
                                      subscriptionId: item.subscriptionId,
                                      accountId: item.accountId,
                                      platformPriceId: item.platformPriceId,
                                      platformName: item.platformName,
                                      durationDays: item.durationDays,
                                    })}
                                  >
                                    <RotateCw className="h-3 w-3" aria-hidden />
                                    Renovar
                                  </Button>
                                )}
                              </li>
                            ))}
                          </ul>
                          {order.totalCents !== null && order.currency && (
                            <p className="mt-1 text-[10px] text-text-3">Compra del {dateLabel(order.soldOn)}</p>
                          )}
                        </article>
                      ))}
                      {profile.purchasesMayHaveMore && (
                        <p className="text-[10px] text-text-3">Se muestran las 40 cuentas más recientes.</p>
                      )}
                    </>
                  )}
                  {profile.salesEnabled && profile.recoverableDeliveries?.map((delivery) => (
                    <div key={delivery.messageId} className="space-y-1 rounded-md border p-2">
                      <p className="text-[11px] font-medium">Entrega sin registrar · #{delivery.subscriptionId}</p>
                      <p className="break-all text-[10px] text-text-3">{delivery.orderCode}</p>
                      <Button size="sm" variant="outline" disabled={recoveringId !== null}
                        onClick={() => recoverDelivery(delivery.messageId)}>
                        {recoveringId === delivery.messageId ? "Verificando…" : "Verificar y recuperar"}
                      </Button>
                    </div>
                  ))}
                </div>
              </details>

              <details className="rounded-md border bg-subtle/40">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 text-xs font-medium marker:hidden">
                  <CalendarDays className="h-3.5 w-3.5 text-text-3" />
                  Agenda
                  <span className="ml-auto text-[10px] text-text-3">{profile.appointments.length}</span>
                </summary>
                <div className="space-y-2 border-t px-2.5 py-2">
                  {!profile.calendarEnabled ? (
                    <p className="text-[11px] text-text-3">La agenda está desactivada.</p>
                  ) : profile.appointments.length === 0 ? (
                    <p className="text-[11px] text-text-3">No hay citas registradas para este cliente.</p>
                  ) : profile.appointments.map((appointment) => (
                    <article key={appointment.id} className="border-b pb-2 last:border-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span>{dateLabel(appointment.date)} · {appointment.time}</span>
                        <span className="shrink-0 text-[10px] text-text-3">{APPOINTMENT_STATUS[appointment.status]}</span>
                      </div>
                      <p className="text-[10px] text-text-3">{appointment.durationMinutes} min</p>
                      {appointment.notes && <p className="mt-1 break-words text-[10px] text-text-2">{appointment.notes}</p>}
                      {appointment.meetingLink && (
                        <a href={appointment.meetingLink} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10px] text-brand-text underline">
                          Abrir enlace de la cita
                        </a>
                      )}
                    </article>
                  ))}
                  {profile.appointmentsMayHaveMore && (
                    <p className="text-[10px] text-text-3">Se muestran las 20 citas más recientes.</p>
                  )}
                </div>
              </details>

              <details className="rounded-md border bg-subtle/40">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 text-xs font-medium marker:hidden">
                  <Bell className="h-3.5 w-3.5 text-text-3" />
                  Recordatorios por enviar
                  <span className="ml-auto text-[10px] text-text-3">{profile.reminders.length}</span>
                </summary>
                <div className="space-y-2 border-t px-2.5 py-2">
                  {!profile.salesEnabled ? (
                    <p className="text-[11px] text-text-3">La función de ventas está desactivada.</p>
                  ) : profile.reminders.length === 0 ? (
                    <p className="text-[11px] text-text-3">No hay recordatorios pendientes para este cliente.</p>
                  ) : profile.reminders.map((reminder) => (
                    <article key={reminder.id} className="border-b pb-2 last:border-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium">{reminder.platformName}</p>
                          <p className="text-[10px] text-text-3">Pedido {reminder.orderCode} · enviar {dateLabel(reminder.remindOn)}</p>
                          <p className="text-[10px] text-text-3">Vence {dateLabel(reminder.expiresOn)}</p>
                          <p className={cn("mt-0.5 text-[10px]", reminder.status === "needs_review" ? "text-warning-text" : "text-text-3")}>
                            {REMINDER_STATUS[reminder.status]}
                          </p>
                        </div>
                        {profile.canManageReminders && reminder.status !== "sending" && (
                          confirmingId === reminder.id ? (
                            <span className="flex shrink-0 gap-1">
                              <Button size="sm" variant="destructive" className="h-7 px-2 text-[10px]" disabled={disablingId === reminder.id} onClick={() => void disableReminder(reminder.id)}>
                                {disablingId === reminder.id ? "Guardando…" : "Confirmar"}
                              </Button>
                              <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" disabled={disablingId === reminder.id} onClick={() => setConfirmingId(null)}>
                                No
                              </Button>
                            </span>
                          ) : (
                            <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-[10px]" onClick={() => { setNotice(null); setConfirmingId(reminder.id); }}>
                              Desactivar
                            </Button>
                          )
                        )}
                      </div>
                    </article>
                  ))}
                  {profile.remindersMayHaveMore && (
                    <p className="text-[10px] text-text-3">Se muestran los primeros 50 recordatorios activos.</p>
                  )}
                  {notice && <p className="text-[10px] text-text-2" role="status">{notice}</p>}
                </div>
              </details>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
