"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  LoaderCircle,
  PackageCheck,
  Search,
  Send,
  ShoppingCart,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ConversationDto } from "@/lib/types";
import { formatPhone } from "@/lib/utils";
import {
  currentUser,
  getAvailableInventory,
  getAvailableInventoryCount,
  getPlatforms,
  getPrices,
  chooseInventoryAccount,
  renewOrder,
  sellInventoryAccounts,
  sortInventoryAccounts,
  StreamingBoxApiError,
  type StreamingBoxInventoryAccount,
  type StreamingBoxPlatform,
  type StreamingBoxPrice,
  type StreamingBoxSession,
  type StreamingBoxSaleResult,
  inventoryUsesFallback,
} from "@/lib/streaming-box-sales/api";
import { isAuthorizedSalesOperator } from "@/lib/streaming-box-sales/operator";

type Phase = "idle" | "loading" | "ready" | "signed-out" | "forbidden" | "wrong-account" | "error";
type SaleCartLine = { platform: StreamingBoxPlatform; price: StreamingBoxPrice; account: StreamingBoxInventoryAccount };
type SaleRegistrationPayload = {
  orderId: number;
  orderCode: string;
  total: number;
  currency: string;
  renewal?: { fromOrderId: number; expiresOn: string };
  items: Array<{
    subscriptionId: number;
    accountId: number;
    platformPriceId: number;
    platformName: string;
    durationDays: number;
  }>;
};

function active(value: unknown, status?: string) {
  if (value !== undefined) return value === true || value === 1 || value === "1" || value === "active";
  return status === undefined || status === "active";
}

function money(value: number | string, currency: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return `${value} ${currency}`;
  try {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString("es-CO")} ${currency}`;
  }
}

function errorMessage(error: unknown) {
  if (error instanceof StreamingBoxApiError) return error.message;
  return "No se pudo conectar con Streaming Box. Revisa la conexión e inténtalo de nuevo.";
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

export function ConversationSaleDialog({
  conversation,
  open,
  renewalTarget = null,
  onSaleRegistered,
  onOpenChange,
}: {
  conversation: ConversationDto;
  open: boolean;
  renewalTarget?: {
    purchaseOrderId: number;
    orderCode: string;
    subscriptionId: number;
    accountId: number;
    platformPriceId: number;
    platformName: string;
    durationDays: number;
  } | null;
  onSaleRegistered?: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [phaseError, setPhaseError] = useState("");
  const [operator, setOperator] = useState<StreamingBoxSession["user"] | null>(null);
  const [platforms, setPlatforms] = useState<StreamingBoxPlatform[]>([]);
  const [platformStock, setPlatformStock] = useState<Record<number, number | null>>({});
  const [platformStockLoading, setPlatformStockLoading] = useState(false);
  const [platformStockError, setPlatformStockError] = useState(false);
  const [platformMenuOpen, setPlatformMenuOpen] = useState(false);
  const [platformQuery, setPlatformQuery] = useState("");
  const [prices, setPrices] = useState<StreamingBoxPrice[]>([]);
  const [platformId, setPlatformId] = useState("");
  const [priceId, setPriceId] = useState("");
  const [inventory, setInventory] = useState<StreamingBoxInventoryAccount[]>([]);
  const [inventoryCount, setInventoryCount] = useState(0);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryPages, setInventoryPages] = useState(1);
  const [inventoryBusy, setInventoryBusy] = useState(false);
  const [inventoryError, setInventoryError] = useState("");
  const [accountId, setAccountId] = useState("");
  const [suggestedAccountId, setSuggestedAccountId] = useState("");
  const [manualAccountSelection, setManualAccountSelection] = useState(false);
  const [cart, setCart] = useState<SaleCartLine[]>([]);
  const [saleBusy, setSaleBusy] = useState(false);
  const [saleError, setSaleError] = useState("");
  const [saleOutcomeUnknown, setSaleOutcomeUnknown] = useState(false);
  const [saleResult, setSaleResult] = useState<StreamingBoxSaleResult | null>(null);
  const [saleRegistrationPayload, setSaleRegistrationPayload] = useState<SaleRegistrationPayload | null>(null);
  const [saleRegistrationError, setSaleRegistrationError] = useState("");
  const [saleRegistrationBusy, setSaleRegistrationBusy] = useState(false);
  const [saleRegistrationSummary, setSaleRegistrationSummary] = useState<{ reminders: number } | null>(null);
  const [deliveryBusy, setDeliveryBusy] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [deliveryMayHaveBeenSent, setDeliveryMayHaveBeenSent] = useState(false);
  const [deliverySent, setDeliverySent] = useState(false);
  const [deliveryUnavailable, setDeliveryUnavailable] = useState(false);
  const [copied, setCopied] = useState(false);
  const loadRevision = useRef(0);
  const inventoryRevision = useRef(0);

  const selectedPrice = useMemo(
    () => prices.find((price) => String(price.id) === priceId) ?? null,
    [priceId, prices]
  );
  const selectedPlatform = useMemo(
    () => platforms.find((platform) => String(platform.id) === platformId) ?? null,
    [platformId, platforms]
  );
  const matchingPlatforms = useMemo(() => {
    const query = normalizeSearch(platformQuery.trim());
    if (!query) return platforms;
    return platforms.filter((platform) => normalizeSearch(platform.name).includes(query));
  }, [platformQuery, platforms]);
  const selectedAccount = useMemo(
    () => inventory.find((item) => String(item.id) === accountId) ?? null,
    [accountId, inventory]
  );
  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + Number(item.price.price), 0), [cart]);
  const pricesForPlatform = useMemo(
    () => prices.filter((price) =>
      price.platform_id === Number(platformId) &&
      (!operator?.currency || price.currency.toUpperCase() === operator.currency.toUpperCase())
    ),
    [operator?.currency, platformId, prices]
  );

  useEffect(() => {
    if (!renewalTarget && pricesForPlatform.length === 1) {
      setPriceId(String(pricesForPlatform[0]!.id));
    }
  }, [pricesForPlatform, renewalTarget]);

  const load = useCallback(async () => {
    const revision = ++loadRevision.current;
    setPhase("loading");
    setPhaseError("");
    setOperator(null);
    setPlatformStock({});
    setPlatformStockLoading(false);
    setPlatformStockError(false);
    try {
      const session = await currentUser();
      if (revision !== loadRevision.current) return;
      if (session.user.role.trim().toLowerCase() !== "admin") {
        setPhase("forbidden");
        return;
      }
      if (!isAuthorizedSalesOperator(session.user)) {
        setPhase("wrong-account");
        return;
      }
      setOperator(session.user);
      if (renewalTarget) {
        setPhase("ready");
        return;
      }
      const [platformRows, priceRows] = await Promise.all([getPlatforms(), getPrices()]);
      if (revision !== loadRevision.current) return;
      const activePlatforms = platformRows.filter((platform) => active(platform.is_active, platform.status));
      setPlatforms(activePlatforms);
      setPrices(priceRows.filter((price) => active(price.is_active)));
      setPlatformStockLoading(activePlatforms.length > 0);
      let nextPlatformIndex = 0;
      let stockLookupFailed = false;
      const nextStock: Record<number, number | null> = {};
      const workers = Array.from({ length: Math.min(activePlatforms.length, 4) }, async () => {
        while (nextPlatformIndex < activePlatforms.length) {
          const platform = activePlatforms[nextPlatformIndex++];
          if (!platform) continue;
          try {
            nextStock[platform.id] = await getAvailableInventoryCount(platform.id);
          } catch {
            // If stock cannot be verified, keep the platform disabled instead of risking an unavailable sale.
            nextStock[platform.id] = null;
            stockLookupFailed = true;
          }
        }
      });
      await Promise.all(workers);
      if (revision !== loadRevision.current) return;
      setPlatformStock(nextStock);
      setPlatformStockError(stockLookupFailed);
      setPlatformStockLoading(false);
      setPhase("ready");
    } catch (error) {
      if (revision !== loadRevision.current) return;
      if (error instanceof StreamingBoxApiError && error.status === 401) {
        setPhase("signed-out");
      } else {
        setPhaseError(errorMessage(error));
        setPhase("error");
      }
    }
  }, [renewalTarget]);

  useEffect(() => {
    if (!open) {
      loadRevision.current += 1;
      inventoryRevision.current += 1;
      return;
    }
    inventoryRevision.current += 1;
    setPhaseError("");
    setOperator(null);
    setPlatforms([]);
    setPlatformStock({});
    setPlatformStockLoading(false);
    setPlatformStockError(false);
    setPlatformMenuOpen(false);
    setPlatformQuery("");
    setPrices([]);
    setPlatformId("");
    setPriceId("");
    setInventory([]);
    setInventoryCount(0);
    setInventoryPage(1);
    setInventoryPages(1);
    setInventoryError("");
    setAccountId("");
    setSuggestedAccountId("");
    setManualAccountSelection(false);
    setCart([]);
    setSaleBusy(false);
    setSaleError("");
    setSaleOutcomeUnknown(false);
    setSaleResult(null);
    setDeliveryBusy(false);
    setDeliveryError("");
    setDeliveryMayHaveBeenSent(false);
    setDeliverySent(false);
    setDeliveryUnavailable(false);
    setCopied(false);
    void load();
  }, [conversation.id, load, open]);

  const loadInventoryFor = useCallback(async (id: number, nextPage = 1, preserveSelection = false) => {
    if (!id) return;
    const revision = ++inventoryRevision.current;
    const previousAccountId = preserveSelection ? accountId : "";
    const previousSelectionWasManual = preserveSelection && manualAccountSelection;
    const excludedAccountIds = cart.map((item) => item.account.id);
    setInventoryBusy(true);
    setInventoryError("");
    setInventory([]);
    setInventoryCount(0);
    setAccountId("");
    try {
      const result = await getAvailableInventory(id, nextPage);
      if (revision !== inventoryRevision.current) return;
      setInventoryCount(result.total);
      setInventoryPage(result.page);
      setInventoryPages(Math.max(result.totalPages, 1));
      const sorted = sortInventoryAccounts(result.items, id);
      setInventory(sorted);
      const selected = chooseInventoryAccount(sorted, id, excludedAccountIds, previousAccountId);
      const selectionWasPreserved = Boolean(
        selected && previousSelectionWasManual && String(selected.id) === previousAccountId
      );
      setSuggestedAccountId(selected && !selectionWasPreserved ? String(selected.id) : "");
      setManualAccountSelection(selectionWasPreserved);
      setAccountId(selected ? String(selected.id) : "");
    } catch (error) {
      if (revision !== inventoryRevision.current) return;
      setInventoryError(errorMessage(error));
    } finally {
      if (revision === inventoryRevision.current) setInventoryBusy(false);
    }
  }, [accountId, cart, manualAccountSelection]);

  const loadInventory = useCallback(async (nextPage = inventoryPage) => {
    await loadInventoryFor(Number(platformId), nextPage, nextPage === inventoryPage);
  }, [inventoryPage, loadInventoryFor, platformId]);

  async function sendDelivery(text: string, allowAmbiguousRetry = false) {
    if (allowAmbiguousRetry && deliveryMayHaveBeenSent) {
      const confirmed = window.confirm(
        "No se pudo confirmar el envío anterior. Revisa primero el chat; si ya ves los datos, cancela para no duplicarlos. ¿Quieres intentar enviarlos otra vez?"
      );
      if (!confirmed) return;
    }
    setDeliveryBusy(true);
    setDeliveryError("");
    setDeliveryMayHaveBeenSent(false);
    try {
      const response = await fetch(`/api/conversations/${conversation.id}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null) as {
          error?: { message?: string };
        } | null;
        setDeliveryError(data?.error?.message ?? "El CRM no confirmó el envío al chat.");
        setDeliveryMayHaveBeenSent(response.status >= 500);
        return;
      }
      setDeliverySent(true);
      setDeliveryError("");
    } catch {
      setDeliveryError("Se perdió la conexión antes de confirmar el envío. Revisa el chat antes de reintentar.");
      setDeliveryMayHaveBeenSent(true);
    } finally {
      setDeliveryBusy(false);
    }
  }

  async function confirmSale() {
    if (!operator || (!renewalTarget && cart.length === 0) || saleBusy || saleOutcomeUnknown) return;
    setSaleBusy(true);
    setSaleError("");
    setDeliveryError("");
    try {
      if (renewalTarget) {
        const renewal = await renewOrder(renewalTarget.subscriptionId);
        const newExpiry = /^\d{4}-\d{2}-\d{2}(?:T|$)/.exec(renewal.newExpiry)?.[0].slice(0, 10);
        const validExpiry = Boolean(newExpiry && (() => {
          const date = new Date(`${newExpiry}T12:00:00.000Z`);
          return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === newExpiry;
        })());
        if (
          renewal.ok !== true ||
          !Number.isSafeInteger(renewal.renewalOrderId) || renewal.renewalOrderId <= 0 ||
          !renewal.renewalOrderCode?.trim() ||
          !Number.isFinite(Number(renewal.deducted)) || Number(renewal.deducted) <= 0 ||
          !/^[A-Z]{3}$/.test(renewal.currency) ||
          !validExpiry ||
          !renewal.deliveryMessage?.trim()
        ) {
          setSaleError("Streaming Box no devolvió una confirmación completa de la renovación. No se enviará nada al chat; verifica el pedido antes de reintentar.");
          setSaleOutcomeUnknown(true);
          return;
        }
        const saleResult: StreamingBoxSaleResult = {
          ok: true,
          orderId: renewal.renewalOrderId,
          orderCode: renewal.renewalOrderCode,
          total: renewal.deducted,
          currency: renewal.currency,
          newBalance: renewal.newBalance ?? "—",
          subscriptionId: renewalTarget.subscriptionId,
          deliveryMessage: renewal.deliveryMessage,
        };
        setSaleResult(saleResult);
        const registrationPayload: SaleRegistrationPayload = {
          orderId: renewal.renewalOrderId,
          orderCode: renewal.renewalOrderCode.trim(),
          total: Number(renewal.deducted),
          currency: renewal.currency,
          renewal: { fromOrderId: renewalTarget.purchaseOrderId, expiresOn: newExpiry! },
          items: [{
            subscriptionId: renewalTarget.subscriptionId,
            accountId: renewalTarget.accountId,
            platformPriceId: renewalTarget.platformPriceId,
            platformName: renewalTarget.platformName,
            durationDays: renewalTarget.durationDays,
          }],
        };
        setSaleRegistrationPayload(registrationPayload);
        await registerConfirmedSale(registrationPayload);
        await sendDelivery(renewal.deliveryMessage);
        return;
      }

      const result = await sellInventoryAccounts(
        cart.map(({ account, price }) => ({ accountId: account.id, platformPriceId: price.id })),
        operator.id
      );
      if (result.ok !== true) {
        setSaleError("Streaming Box no confirmó el pedido; no se enviará ningún mensaje al cliente.");
        return;
      }
      setSaleResult(result);
      if (result.deliveryMessage?.trim()) {
        await sendDelivery(result.deliveryMessage);
      } else {
        setDeliveryUnavailable(true);
        setDeliveryError("Streaming Box confirmó el pedido, pero no devolvió el texto de entrega. No repitas la venta; consulta el pedido en Streaming Box.");
      }

      const registrationPayload = buildSaleRegistrationPayload(result, cart);
      setSaleRegistrationPayload(registrationPayload);
      if (!registrationPayload) {
        setSaleRegistrationError("La venta se confirmó, pero Streaming Box no devolvió los datos de suscripción para registrar el seguimiento. No repitas la venta; revisa el pedido y contacta soporte.");
      } else {
        await registerConfirmedSale(registrationPayload);
      }
    } catch (error) {
      const status = error instanceof StreamingBoxApiError ? error.status : null;
      const uncertain = status === null || status >= 500;
      setSaleError(
        uncertain
          ? `${errorMessage(error)} No repitas la venta todavía: el resultado puede ser incierto. Verifica primero el pedido en Streaming Box.`
          : errorMessage(error)
      );
      setSaleOutcomeUnknown(uncertain);
      if (status === 401) setPhase("signed-out");
    } finally {
      setSaleBusy(false);
    }
  }

  function buildSaleRegistrationPayload(
    result: StreamingBoxSaleResult,
    selectedCart: SaleCartLine[]
  ): SaleRegistrationPayload | null {
    if (!Number.isSafeInteger(result.orderId) || result.orderId <= 0 || !result.orderCode?.trim()) {
      return null;
    }
    const singleCartLine = selectedCart.length === 1 ? selectedCart[0] : null;
    const soldItems = result.items?.length
      ? result.items
      : result.subscriptionId && singleCartLine
        ? [{
            subscriptionId: result.subscriptionId,
            accountId: singleCartLine.account.id,
            platformPriceId: singleCartLine.price.id,
            purchasedPlatformName: singleCartLine.platform.name,
          }]
        : [];
    const items = soldItems.map((sold, index): SaleRegistrationPayload["items"][number] | null => {
      const cartLine = selectedCart.find((line) => line.account.id === sold.accountId)
        ?? selectedCart.find((line) => line.price.id === sold.platformPriceId)
        ?? (selectedCart.length === soldItems.length ? selectedCart[index] : undefined);
      if (!cartLine || !Number.isSafeInteger(sold.subscriptionId) || sold.subscriptionId <= 0) return null;
      return {
        subscriptionId: sold.subscriptionId,
        accountId: sold.accountId,
        platformPriceId: sold.platformPriceId,
        platformName: sold.purchasedPlatformName || cartLine.platform.name,
        durationDays: cartLine.price.days,
      };
    });
    const completeItems = items.filter(
      (item): item is SaleRegistrationPayload["items"][number] => item !== null
    );
    if (completeItems.length !== selectedCart.length) return null;
    const apiTotal = Number(result.total);
    const total = Number.isFinite(apiTotal) && apiTotal > 0
      ? apiTotal
      : selectedCart.reduce((sum, line) => sum + Number(line.price.price), 0);
    if (!Number.isFinite(total) || total <= 0) return null;
    return {
      orderId: result.orderId,
      orderCode: result.orderCode.trim(),
      total,
      currency: (result.currency || selectedCart[0]?.price.currency || "COP").toUpperCase(),
      items: completeItems,
    };
  }

  async function registerConfirmedSale(payload: SaleRegistrationPayload): Promise<boolean> {
    setSaleRegistrationBusy(true);
    setSaleRegistrationError("");
    try {
      const response = await fetch(`/api/conversations/${conversation.id}/sales`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null) as {
        leadMoved?: boolean;
        reminders?: unknown[];
        error?: { message?: string };
      } | null;
      if (!response.ok) {
        setSaleRegistrationError(data?.error?.message ?? "La venta quedó hecha en Streaming Box, pero el CRM no pudo registrar el cliente y su recordatorio. No repitas la venta.");
        return false;
      }
      onSaleRegistered?.();
      if (!data?.leadMoved) {
        setSaleRegistrationError("La venta quedó registrada, pero el CRM no pudo mover el chat a Cliente. Puedes reintentar el registro sin volver a cobrar.");
        return false;
      }
      setSaleRegistrationSummary({ reminders: data.reminders?.length ?? payload.items.length });
      setSaleRegistrationError("");
      return true;
    } catch {
      setSaleRegistrationError("La venta quedó hecha, pero se perdió la conexión al registrar el seguimiento. No repitas la venta; reintenta solo el registro del CRM.");
      return false;
    } finally {
      setSaleRegistrationBusy(false);
    }
  }

  async function retrySaleRegistration() {
    if (!saleRegistrationPayload || saleRegistrationBusy || saleBusy) return;
    setSaleBusy(true);
    try {
      await registerConfirmedSale(saleRegistrationPayload);
    } finally {
      setSaleBusy(false);
    }
  }

  function addSelectedToCart() {
    if (!selectedPrice || !selectedAccount || !selectedPlatform || saleBusy) return;
    if (cart.length >= 10) {
      setSaleError("Una venta puede incluir hasta 10 plataformas.");
      return;
    }
    if (cart.some((item) => item.account.id === selectedAccount.id)) {
      setSaleError("Esa cuenta de inventario ya está en el pedido.");
      return;
    }
    setCart((current) => [...current, { platform: selectedPlatform, price: selectedPrice, account: selectedAccount }]);
    const excludedAccountIds = [...cart.map((item) => item.account.id), selectedAccount.id];
    const nextAccount = chooseInventoryAccount(inventory, selectedPlatform.id, excludedAccountIds);
    setSuggestedAccountId(nextAccount ? String(nextAccount.id) : "");
    setManualAccountSelection(false);
    setAccountId(nextAccount ? String(nextAccount.id) : "");
    setSaleError("");
  }

  function removeFromCart(accountIdToRemove: number) {
    setCart((current) => current.filter((item) => item.account.id !== accountIdToRemove));
  }

  async function copyDelivery() {
    if (!saleResult?.deliveryMessage) return;
    try {
      await navigator.clipboard.writeText(saleResult.deliveryMessage);
      setCopied(true);
    } catch {
      setDeliveryError("El navegador no permitió copiar los datos; puedes seleccionar el texto desde la entrega.");
    }
  }

  function close() {
    if (saleBusy || deliveryBusy || saleOutcomeUnknown || (saleResult && !deliverySent && !deliveryUnavailable)) return;
    onOpenChange(false);
  }

  function selectPlatform(platform: StreamingBoxPlatform) {
    const stock = platformStock[platform.id];
    if (typeof stock !== "number" || stock <= 0 || saleBusy) return;
    setPlatformId(String(platform.id));
    setPlatformQuery("");
    setPlatformMenuOpen(false);
    setPriceId("");
    setSaleError("");
    setInventory([]);
    setInventoryCount(0);
    setAccountId("");
    setSuggestedAccountId("");
    setManualAccountSelection(false);
    setInventoryError("");
    void loadInventoryFor(platform.id, 1);
  }

  if (!open) return null;

  const title = conversation.contact.name || "este contacto";
  const whatsappAddressAvailable = conversation.contact.whatsappAddressAvailable ?? Boolean(conversation.contact.phone);
  const canDeliver = whatsappAddressAvailable &&
    (!conversation.windowPolicyApplies || conversation.windowOpen);
  const selectedAccountUsesFallback = Boolean(
    selectedAccount && selectedPlatform && inventoryUsesFallback(selectedAccount, selectedPlatform.id)
  );

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center overflow-y-auto bg-black/65 p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="conversation-sale-title"
        className="my-auto max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border-strong bg-card p-4 text-card-foreground shadow-pop sm:p-5"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <ShoppingCart className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="conversation-sale-title" className="font-semibold">
                {renewalTarget ? "Renovar cuenta" : "Vender y enviar al chat"}
              </h2>
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {title}{conversation.contact.phone ? ` · ${formatPhone(conversation.contact.phone)}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="rounded-full p-1.5 text-text-3 hover:bg-accent hover:text-foreground disabled:opacity-40"
            onClick={close}
            disabled={saleBusy || deliveryBusy || saleOutcomeUnknown || Boolean(saleResult && !deliverySent && !deliveryUnavailable)}
            aria-label="Cerrar venta"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        <div className="mt-4 flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          <p>
            {renewalTarget
              ? `Se renovará la suscripción #${renewalTarget.subscriptionId} de ${renewalTarget.platformName} que ya usa este cliente, en su cuenta actual (#${renewalTarget.accountId}). Streaming Box confirmará el cobro y la nueva fecha. Después enviaremos a este chat el listado completo que devuelva la API.`
              : `La venta queda en la cuenta admin de Streaming Box (${operator?.email || "cuentastrbx@gmail.com"}) y descuenta su saldo. El cliente del chat no se busca ni se crea como usuario de Streaming Box; recibirá la entrega aquí por WhatsApp.`}
          </p>
        </div>

        {phase === "loading" && (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" aria-live="polite">
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
            {renewalTarget ? "Consultando la cuenta del cliente en Streaming Box…" : "Verificando cuenta y consultando plataformas y stock en Streaming Box…"}
          </div>
        )}
        {phase === "signed-out" && (
          <div className="mt-4 rounded-lg border p-4 text-sm">
            <p>Inicia sesión una vez en Streaming Box con la cuenta admin para activar las ventas.</p>
            <Link href="/sales" target="_blank" rel="noreferrer" className="mt-3 inline-block font-semibold text-brand-ink underline">
              Abrir conexión de Ventas en otra pestaña
            </Link>
          </div>
        )}
        {phase === "forbidden" && (
          <p role="alert" className="mt-4 rounded-lg border border-destructive/40 p-4 text-sm">
            La sesión conectada no tiene rol admin en Streaming Box. Inicia la sesión admin en la página de Ventas.
          </p>
        )}
        {phase === "wrong-account" && (
          <p role="alert" className="mt-4 rounded-lg border border-destructive/40 p-4 text-sm">
            Solo se permiten ventas desde la cuenta admin autorizada cuentastrbx@gmail.com. Cierra la otra sesión e inicia con esa cuenta en Ventas.
            <Link href="/sales" target="_blank" rel="noreferrer" className="ml-1 font-semibold text-brand-ink underline">Abrir Ventas</Link>
          </p>
        )}
        {phase === "error" && (
          <div role="alert" className="mt-4 rounded-lg border border-destructive/40 p-4 text-sm">
            <p>{phaseError}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
              Reintentar conexión
            </Button>
          </div>
        )}

        {phase === "ready" && !saleResult && !saleOutcomeUnknown && (
          <div className="mt-4 space-y-4">
            {renewalTarget ? (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <p className="font-medium">Cuenta que se renovará</p>
                <p className="mt-1">{renewalTarget.platformName} · Cuenta #{renewalTarget.accountId}</p>
                <p className="mt-1 text-xs text-muted-foreground">Pedido actual {renewalTarget.orderCode} · suscripción #{renewalTarget.subscriptionId}. No se escogerá inventario nuevo.</p>
              </div>
            ) : <>
            <label className="block space-y-1.5 text-sm font-medium">
              Plataforma
              <div
                onBlur={(event) => {
                  const nextTarget = event.relatedTarget;
                  if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
                    setPlatformMenuOpen(false);
                    setPlatformQuery("");
                  }
                }}
              >
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <input
                    type="search"
                    role="combobox"
                    aria-label="Buscar plataforma"
                    aria-autocomplete="list"
                    aria-expanded={platformMenuOpen}
                    aria-controls="conversation-sale-platform-options"
                    autoComplete="off"
                    placeholder={platformStockLoading ? "Consultando stock en Streaming Box…" : "Buscar plataforma…"}
                    className="h-10 w-full rounded-md border border-input bg-background py-2 pl-9 pr-9 text-sm"
                    value={platformMenuOpen ? platformQuery : selectedPlatform?.name ?? ""}
                    onFocus={() => {
                      setPlatformQuery("");
                      setPlatformMenuOpen(true);
                    }}
                    onChange={(event) => {
                      setPlatformQuery(event.currentTarget.value);
                      setPlatformMenuOpen(true);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        setPlatformMenuOpen(false);
                        setPlatformQuery("");
                      } else if (event.key === "Enter" && matchingPlatforms.length === 1) {
                        const onlyMatch = matchingPlatforms[0];
                        if (onlyMatch && (platformStock[onlyMatch.id] ?? 0) > 0) {
                          event.preventDefault();
                          selectPlatform(onlyMatch);
                        }
                      }
                    }}
                    disabled={saleBusy || platforms.length === 0 || platformStockLoading}
                  />
                  <ChevronDown className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-transform ${platformMenuOpen ? "rotate-180" : ""}`} aria-hidden />
                </div>
                {platformMenuOpen && (
                  <div
                    id="conversation-sale-platform-options"
                    role="listbox"
                    aria-label="Plataformas y disponibilidad"
                    className="mt-1 max-h-52 overflow-y-auto rounded-md border border-input bg-card shadow-pop"
                  >
                    {platformStockLoading ? (
                      <p className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted-foreground">
                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
                        Consultando stock en Streaming Box…
                      </p>
                    ) : matchingPlatforms.length === 0 ? (
                      <p className="px-3 py-2.5 text-sm text-muted-foreground">
                        {platforms.length ? "No hay plataformas que coincidan con la búsqueda." : "No hay plataformas activas."}
                      </p>
                    ) : matchingPlatforms.map((platform) => {
                      const stock = platformStock[platform.id];
                      const stockUnknown = stock === null || stock === undefined;
                      const hasStock = !stockUnknown && stock > 0;
                      return (
                        <button
                          key={platform.id}
                          type="button"
                          role="option"
                          aria-selected={platformId === String(platform.id)}
                          aria-disabled={!hasStock}
                          disabled={!hasStock || saleBusy}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectPlatform(platform)}
                          className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${hasStock ? "hover:bg-accent" : "cursor-not-allowed text-muted-foreground opacity-60"} ${platformId === String(platform.id) ? "bg-brand-soft text-brand-text" : ""}`}
                        >
                          <span className="truncate">{platform.name}</span>
                          <span className="shrink-0 text-xs">
                            {stockUnknown ? "Stock no verificado" : stock === 0 ? "Sin stock" : `${stock} disponible${stock === 1 ? "" : "s"}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {platformStockError && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-600">
                    <span>El stock no se pudo verificar para algunas plataformas; quedaron bloqueadas.</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={saleBusy}>
                      Reintentar
                    </Button>
                  </div>
                )}
              </div>
            </label>

            {platformId && (
              <>
                <label className="block space-y-1.5 text-sm font-medium">
                  Plan y duración ({operator?.currency})
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={priceId}
                    onChange={(event) => { setPriceId(event.target.value); setSaleError(""); }}
                    disabled={saleBusy || pricesForPlatform.length === 0}
                  >
                    <option value="">Selecciona el plan</option>
                    {pricesForPlatform.map((price) => (
                      <option key={price.id} value={price.id}>
                        {price.duration_name} · {price.days} días · {money(price.price, price.currency)}
                      </option>
                    ))}
                  </select>
                  {!pricesForPlatform.length && <span className="block text-xs text-amber-700">No hay planes activos en la moneda de la cuenta admin.</span>}
                </label>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">Inventario</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void loadInventory()} disabled={inventoryBusy || saleBusy}>
                      {inventoryBusy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <PackageCheck className="h-4 w-4" aria-hidden />}
                      Actualizar
                    </Button>
                  </div>
                  {inventoryError && <p role="alert" className="mt-2 text-sm text-destructive">{inventoryError}</p>}
                  {inventoryBusy && <p className="mt-3 text-sm text-muted-foreground">Buscando cuentas disponibles…</p>}
                  {!inventoryBusy && inventoryCount === 0 && !inventoryError && <p className="mt-3 text-sm text-muted-foreground">El inventario cambió o no hay cuentas disponibles para esta plataforma. Actualiza para comprobarlo otra vez.</p>}
                  {!inventoryBusy && inventoryCount > 0 && (
                    <div className="mt-2 max-h-40 space-y-2 overflow-y-auto">
                      <p className="text-xs text-muted-foreground">
                        {inventoryCount} cuenta(s) disponibles. Se asigna una cuenta al azar automáticamente; toca otra si prefieres elegirla. Las credenciales se revelan solo después de vender.
                      </p>
                      {inventory.map((account) => (
                        <button
                          key={account.id}
                          type="button"
                          onClick={() => {
                            setAccountId(String(account.id));
                            setSuggestedAccountId("");
                            setManualAccountSelection(true);
                          }}
                          aria-pressed={accountId === String(account.id)}
                          disabled={saleBusy || cart.some((item) => item.account.id === account.id)}
                          className={`flex w-full items-center justify-between gap-3 rounded-md border p-3 text-left text-sm ${accountId === String(account.id) ? "border-brand bg-brand-soft" : "border-border hover:bg-accent"}`}
                        >
                          <span>
                            Cuenta #{account.id}
                            {suggestedAccountId === String(account.id) && !cart.some((item) => item.account.id === account.id) ? (
                              <span className="ml-2 rounded-full border border-brand/40 px-2 py-0.5 text-xs text-brand">Al azar</span>
                            ) : null}
                            {manualAccountSelection && accountId === String(account.id) ? (
                              <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">Elegida por ti</span>
                            ) : null}
                            {cart.some((item) => item.account.id === account.id) ? (
                              <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">En el pedido</span>
                            ) : null}
                            {inventoryUsesFallback(account, selectedPlatform?.id ?? Number(platformId)) ? (
                              <span className="ml-2 text-xs text-amber-700">
                                Equivalencia: {account.platform_name || `plataforma #${account.platform_id}`}
                              </span>
                            ) : null}
                            {!inventoryUsesFallback(account, selectedPlatform?.id ?? Number(platformId)) && account.maskedEmail ? <span className="ml-2 text-xs text-muted-foreground">{account.maskedEmail}</span> : null}
                          </span>
                          {accountId === String(account.id) && <CheckCircle2 className="h-4 w-4 text-brand" aria-label="Seleccionada" />}
                        </button>
                      ))}
                      {inventoryPages > 1 && (
                        <div className="flex items-center justify-between text-xs">
                          <span>Página {inventoryPage} de {inventoryPages}</span>
                          <span className="flex gap-1">
                            <Button type="button" variant="outline" size="sm" aria-label="Inventario anterior" disabled={inventoryPage <= 1 || inventoryBusy} onClick={() => void loadInventory(inventoryPage - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                            <Button type="button" variant="outline" size="sm" aria-label="Más inventario" disabled={inventoryPage >= inventoryPages || inventoryBusy} onClick={() => void loadInventory(inventoryPage + 1)}><ChevronRight className="h-4 w-4" /></Button>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 w-full"
                    onClick={addSelectedToCart}
                    disabled={!selectedAccount || !selectedPrice || saleBusy || cart.length >= 10 || cart.some((item) => item.account.id === selectedAccount?.id)}
                  >
                    <ShoppingCart className="h-4 w-4" aria-hidden />
                    {selectedAccount ? `Agregar cuenta #${selectedAccount.id} al pedido` : "No hay otra cuenta disponible en esta página"}
                  </Button>
                  {selectedAccountUsesFallback && selectedAccount && (
                    <p className="mt-2 text-xs text-amber-700">
                      No hay stock directo de {selectedPlatform?.name}. Se entregará {selectedAccount.platform_name || `plataforma #${selectedAccount.platform_id}`} como equivalencia y se cobrará el plan de {selectedPlatform?.name} ({selectedPrice?.duration_name} · {selectedPrice ? money(selectedPrice.price, selectedPrice.currency) : ""}).
                    </p>
                  )}
                </div>
              </>
            )}

            {cart.length > 0 && (
              <div className="rounded-lg border border-brand/40 bg-brand/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">Pedido · {cart.length} de 10 plataformas</p>
                  <p className="text-sm font-bold">{money(cartTotal, operator?.currency || "COP")}</p>
                </div>
                <ul className="mt-2 divide-y divide-border">
                  {cart.map((item) => (
                    <li key={item.account.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0">
                        <strong className="block truncate">{item.platform.name} · {item.price.duration_name}</strong>
                        <span className="text-xs text-muted-foreground">Cuenta #{item.account.id} · {money(item.price.price, item.price.currency)}</span>
                      </span>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Quitar ${item.platform.name}`} onClick={() => removeFromCart(item.account.id)} disabled={saleBusy}>Quitar</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            </>}

            <div className="rounded-lg border bg-muted/40 p-3 text-sm">
              <p className="font-medium">Destino</p>
              <p className="mt-1">{title} · {conversation.contact.phone ? formatPhone(conversation.contact.phone) : whatsappAddressAvailable ? "chat de WhatsApp" : "sin destino de WhatsApp"}</p>
              {!conversation.contact.phone && whatsappAddressAvailable && <p className="mt-2 text-xs text-muted-foreground">El número no está visible en el CRM; la entrega se enviará a la identidad segura de esta conversación.</p>}
              {!whatsappAddressAvailable && <p className="mt-2 text-xs text-destructive">Este chat no tiene un teléfono ni una identidad de WhatsApp utilizable, así que no se cobrará la venta.</p>}
              {whatsappAddressAvailable && conversation.windowPolicyApplies && !conversation.windowOpen && <p className="mt-2 text-xs text-destructive">La ventana de WhatsApp está cerrada. Puedes preparar la venta, pero no se confirma ni se cobra hasta que se pueda enviar la entrega por este chat.</p>}
            </div>

            <div className="flex justify-end gap-2 border-t pt-3">
              <Button type="button" variant="outline" onClick={close} disabled={saleBusy}>Cancelar</Button>
              <Button type="button" disabled={(renewalTarget ? !renewalTarget.subscriptionId : cart.length === 0) || saleBusy || !canDeliver} onClick={() => void confirmSale()}>
                {saleBusy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                {saleBusy ? (renewalTarget ? "Renovando y enviando…" : "Vendiendo y enviando…") : renewalTarget ? "Renovar cuenta y enviar" : `Vender ${cart.length} ${cart.length === 1 ? "producto" : "productos"} y enviar`}
              </Button>
            </div>
          </div>
        )}

        {saleOutcomeUnknown && (
          <div role="alert" className="mt-4 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
            <p className="font-semibold">No repitas esta venta todavía</p>
            <p className="mt-1">{saleError} La pantalla quedó bloqueada para evitar cobrar dos veces.</p>
            <a href="https://strbx.com.co/admin/orders" target="_blank" rel="noreferrer" className="mt-3 inline-block font-semibold text-brand-ink underline">Revisar Historial de Compras</a>
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => {
                if (window.confirm("Confirma solo después de revisar Historial de Compras. Si el pedido aparece, no debes hacer otra venta. ¿Verificaste que este pedido no se creó?")) {
                  setSaleOutcomeUnknown(false);
                  onOpenChange(false);
                }
              }}
            >
              Confirmé que el pedido no se creó
            </Button>
          </div>
        )}

        {saleResult && (
          <div className="mt-4 space-y-3">
            <div className="flex gap-2 rounded-lg border border-emerald-600/40 bg-emerald-600/5 p-3 text-sm">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
              <div>
                <p className="font-semibold">Pedido confirmado · {saleResult.orderCode}</p>
                <p className="mt-1">Saldo actualizado: {money(saleResult.newBalance, operator?.currency || "COP")}.</p>
                {saleResult.items?.filter((item) => item.usedFallback).map((item) => (
                  <p className="mt-1" key={item.subscriptionId}>Equivalencia de {item.purchasedPlatformName}: se entregó {item.deliveredPlatformName}.</p>
                ))}
              </div>
            </div>
            {saleRegistrationSummary && (
              <p role="status" className="text-sm text-emerald-700">
                Chat movido a Cliente. {saleRegistrationSummary.reminders} recordatorio(s) de vencimiento programado(s).
              </p>
            )}
            {saleRegistrationError && (
              <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <p>{saleRegistrationError}</p>
                {saleRegistrationPayload && (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3"
                    disabled={saleRegistrationBusy || saleBusy}
                    onClick={() => void retrySaleRegistration()}
                  >
                    {saleRegistrationBusy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Reintentar registro CRM
                  </Button>
                )}
              </div>
            )}
            {deliverySent ? (
              <div role="status" className="rounded-lg border border-emerald-600/40 p-3 text-sm">
                <p className="font-semibold">Datos enviados a {title}</p>
                <p className="mt-1 text-muted-foreground">El CRM aceptó el envío de la entrega a esta conversación.</p>
                <Button type="button" className="mt-3" onClick={close}>Listo</Button>
              </div>
            ) : deliveryUnavailable ? (
              <div role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm">
                <p>{deliveryError}</p>
                <Button type="button" variant="outline" className="mt-3" onClick={close}>Cerrar y revisar el pedido</Button>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <p className="font-semibold">La venta se hizo, pero falta confirmar el envío al chat</p>
                <p className="mt-1">No vuelvas a vender. Puedes reintentar el envío de estos mismos datos o copiarlos.</p>
                {deliveryError && <p role="alert" className="mt-2 text-destructive">{deliveryError}</p>}
                {deliveryMayHaveBeenSent && <p className="mt-2 text-xs">Revisa primero el chat para evitar enviar dos veces la entrega.</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void sendDelivery(saleResult.deliveryMessage, true)} disabled={deliveryBusy}>
                    {deliveryBusy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                    Reintentar envío
                  </Button>
                  <Button type="button" variant="outline" onClick={() => void copyDelivery()}>
                    <Copy className="h-4 w-4" aria-hidden />
                    {copied ? "Copiado" : "Copiar entrega"}
                  </Button>
                </div>
                {copied && <p className="mt-2 text-xs">Entrega copiada. Pégala en este chat de WhatsApp para completarla manualmente.</p>}
                {copied && <Button type="button" variant="outline" className="mt-3" onClick={() => onOpenChange(false)}>Cerrar; la envío manualmente</Button>}
              </div>
            )}
          </div>
        )}

        {saleError && !saleOutcomeUnknown && (
          <p role="alert" className="mt-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{saleError}</p>
        )}
      </section>
    </div>
  );

}
