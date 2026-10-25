"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  LoaderCircle,
  LogOut,
  Search,
  ShieldCheck,
  ShoppingCart,
  UserRound,
} from "lucide-react";
import {
  currentUser,
  getAvailableInventory,
  getPlatforms,
  getPrices,
  login,
  logout,
  searchUsers,
  sellInventoryAccounts,
  StreamingBoxApiError,
  inventoryUsesFallback,
  type StreamingBoxInventoryAccount,
  type StreamingBoxPlatform,
  type StreamingBoxPrice,
  type StreamingBoxSaleResult,
  type StreamingBoxUser,
} from "@/lib/streaming-box-sales/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type AuthPhase = "checking" | "signed-out" | "ready" | "forbidden";
type SaleCartLine = { platform: StreamingBoxPlatform; price: StreamingBoxPrice; account: StreamingBoxInventoryAccount };
type SaleRecordPayload = { orderId: number; orderCode: string; total: number; currency: string };

function isActive(value: unknown, status?: string) {
  if (value !== undefined) {
    return value === true || value === 1 || value === "1" || value === "active";
  }
  return status === undefined || status === "active";
}

function money(value: number | string, currency = "COP") {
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

function apiMessage(error: unknown) {
  if (error instanceof StreamingBoxApiError) return error.message;
  return "No se pudo completar la solicitud. Revisa la conexión con Streaming Box.";
}

export function StreamingBoxSalesClient() {
  const [authPhase, setAuthPhase] = useState<AuthPhase>("checking");
  const [accountEmail, setAccountEmail] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [connectionError, setConnectionError] = useState("");

  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [platforms, setPlatforms] = useState<StreamingBoxPlatform[]>([]);
  const [prices, setPrices] = useState<StreamingBoxPrice[]>([]);
  const [selectedPlatformId, setSelectedPlatformId] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [users, setUsers] = useState<StreamingBoxUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");
  const [selectedUser, setSelectedUser] = useState<StreamingBoxUser | null>(null);
  const [selectedPriceId, setSelectedPriceId] = useState("");

  const [inventory, setInventory] = useState<StreamingBoxInventoryAccount[]>([]);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryPages, setInventoryPages] = useState(1);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [cart, setCart] = useState<SaleCartLine[]>([]);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saleBusy, setSaleBusy] = useState(false);
  const [saleOutcomeUnknown, setSaleOutcomeUnknown] = useState(false);
  const [saleError, setSaleError] = useState("");
  const [saleResult, setSaleResult] = useState<StreamingBoxSaleResult | null>(null);
  const [saleRecordPayload, setSaleRecordPayload] = useState<SaleRecordPayload | null>(null);
  const [saleRecordError, setSaleRecordError] = useState("");
  const [saleRecordBusy, setSaleRecordBusy] = useState(false);
  const [deliveryVisible, setDeliveryVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError("");
    try {
      const [platformRows, priceRows] = await Promise.all([getPlatforms(), getPrices()]);
      setPlatforms(platformRows.filter((platform) => isActive(platform.is_active, platform.status)));
      setPrices(priceRows.filter((price) => isActive(price.is_active)));
    } catch (error) {
      setCatalogError(apiMessage(error));
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const acceptSession = useCallback(async () => {
    const result = await currentUser();
    if (result.user.role !== "admin") {
      await logout().catch(() => undefined);
      setAuthPhase("forbidden");
      setAccountEmail("");
      return;
    }
    setAccountEmail(result.user.email);
    setAuthPhase("ready");
    await loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    let active = true;
    void currentUser()
      .then((result) => {
        if (!active) return;
        if (result.user.role !== "admin") {
          setAuthPhase("forbidden");
          return;
        }
        setAccountEmail(result.user.email);
        setAuthPhase("ready");
        void loadCatalog();
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof StreamingBoxApiError && error.status === 401) {
          setAuthPhase("signed-out");
        } else {
          setConnectionError(apiMessage(error));
          setAuthPhase("signed-out");
        }
      });
    return () => {
      active = false;
    };
  }, [loadCatalog]);

  const selectedPrice = useMemo(
    () => prices.find((price) => String(price.id) === selectedPriceId) ?? null,
    [prices, selectedPriceId]
  );
  const selectedPlatform = useMemo(
    () => platforms.find((platform) => String(platform.id) === selectedPlatformId) ?? null,
    [platforms, selectedPlatformId]
  );
  const pricesForSelection = useMemo(() => {
    const platformId = Number(selectedPlatformId);
    const currency = selectedUser?.currency?.toUpperCase();
    return prices.filter(
      (price) =>
        price.platform_id === platformId &&
        (!currency || price.currency.toUpperCase() === currency)
    );
  }, [prices, selectedPlatformId, selectedUser]);
  const selectedAccount = inventory.find((item) => String(item.id) === selectedAccountId) ?? null;
  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + Number(item.price.price), 0), [cart]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) return;
    const submittedPassword = password;
    setPassword("");
    setLoginBusy(true);
    setConnectionError("");
    try {
      await login(email.trim(), submittedPassword);
      await acceptSession();
    } catch (error) {
      setConnectionError(apiMessage(error));
      setAuthPhase("signed-out");
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleLogout() {
    setLogoutBusy(true);
    setConnectionError("");
    try {
      await logout();
    } catch (error) {
      setConnectionError(`No se confirmó el cierre de sesión: ${apiMessage(error)}`);
    } finally {
      setAuthPhase("signed-out");
      setAccountEmail("");
      setUsers([]);
      setSelectedUser(null);
      setInventory([]);
      setSelectedAccountId("");
      setCart([]);
      setSaleResult(null);
      setSaleOutcomeUnknown(false);
      setDeliveryVisible(false);
      setLogoutBusy(false);
    }
  }

  async function handleUserSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = userQuery.trim();
    if (!query) {
      setUsersError("Escribe un nombre, correo o ID para buscar al cliente.");
      setUsers([]);
      return;
    }
    setUsersLoading(true);
    setUsersError("");
    setUsers([]);
    try {
      setUsers(await searchUsers(query));
    } catch (error) {
      setUsersError(apiMessage(error));
    } finally {
      setUsersLoading(false);
    }
  }

  async function loadInventory(page = 1) {
    const platformId = Number(selectedPlatformId);
    if (!platformId) return;
    setInventoryLoading(true);
    setInventoryError("");
    setInventory([]);
    setSelectedAccountId("");
    try {
      const result = await getAvailableInventory(platformId, page);
      setInventory(result.items);
      setInventoryTotal(result.total);
      setInventoryPage(result.page);
      setInventoryPages(Math.max(result.totalPages, 1));
    } catch (error) {
      setInventoryError(apiMessage(error));
    } finally {
      setInventoryLoading(false);
    }
  }

  async function confirmSale() {
    if (!selectedUser || cart.length === 0 || saleBusy || saleOutcomeUnknown) return;
    setSaleBusy(true);
    setSaleError("");
    setSaleResult(null);
    setSaleRecordPayload(null);
    setSaleRecordError("");
    setDeliveryVisible(false);
    setCopied(false);
    try {
      const result = await sellInventoryAccounts(
        cart.map(({ account, price }) => ({ accountId: account.id, platformPriceId: price.id })),
        selectedUser.id
      );
      setSaleResult(result);
      if (Number.isSafeInteger(result.orderId) && result.orderId > 0 && result.orderCode?.trim()) {
        const apiTotal = Number(result.total);
        const total = Number.isFinite(apiTotal) && apiTotal > 0
          ? apiTotal
          : cart.reduce((sum, item) => sum + Number(item.price.price), 0);
        const payload = {
          orderId: result.orderId,
          orderCode: result.orderCode.trim(),
          total,
          currency: (result.currency || cart[0]?.price.currency || selectedUser.currency || "COP").toUpperCase(),
        };
        setSaleRecordPayload(payload);
        await saveSaleRecord(payload);
      } else {
        setSaleRecordError("Streaming Box confirmó la venta, pero no devolvió un número de pedido válido para incluirla en Resultados.");
      }
      setSelectedAccountId("");
      setCart([]);
      setConfirmOpen(false);
    } catch (error) {
      const status = error instanceof StreamingBoxApiError ? error.status : null;
      const uncertain = status === null || (status >= 500 && status <= 599);
      setSaleOutcomeUnknown(uncertain);
      setSaleError(
        `${apiMessage(error)} ${uncertain ? "El resultado podría ser ambiguo: revisa Pedidos en Streaming Box antes de intentar otra vez." : "La venta no se reintentó automáticamente."}`
      );
      setConfirmOpen(false);
    } finally {
      setSaleBusy(false);
    }
  }

  async function saveSaleRecord(payload: SaleRecordPayload) {
    setSaleRecordBusy(true);
    setSaleRecordError("");
    try {
      const response = await fetch("/api/streaming-box-sales/records", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        setSaleRecordError(body?.error?.message ?? "La venta se confirmó, pero no quedó guardada en Resultados. Reintenta el registro sin volver a vender.");
      }
    } catch {
      setSaleRecordError("La venta se confirmó, pero se perdió la conexión al guardar el resultado. Reintenta el registro sin volver a vender.");
    } finally {
      setSaleRecordBusy(false);
    }
  }

  function addSelectedToCart() {
    if (!selectedPlatform || !selectedPrice || !selectedAccount || saleBusy || saleOutcomeUnknown) return;
    if (cart.length >= 10) {
      setSaleError("Una venta puede incluir hasta 10 plataformas.");
      return;
    }
    if (cart.some((item) => item.account.id === selectedAccount.id)) {
      setSaleError("Esa cuenta de inventario ya está en el pedido.");
      return;
    }
    setCart((current) => [...current, { platform: selectedPlatform, price: selectedPrice, account: selectedAccount }]);
    setSelectedAccountId("");
    setSaleError("");
  }

  function removeFromCart(accountIdToRemove: number) {
    if (saleOutcomeUnknown) return;
    setCart((current) => current.filter((item) => item.account.id !== accountIdToRemove));
  }

  async function copyDelivery() {
    if (!saleResult?.deliveryMessage) return;
    try {
      await navigator.clipboard.writeText(saleResult.deliveryMessage);
      setCopied(true);
    } catch {
      setCopied(false);
      setSaleError("El navegador no permitió copiar los datos. Puedes seleccionarlos manualmente.");
    }
  }

  if (authPhase === "checking") {
    return (
      <div className="flex h-full items-center justify-center p-6" aria-live="polite">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin" aria-hidden />
        Comprobando sesión de Streaming Box…
      </div>
    );
  }

  if (authPhase === "forbidden") {
    return (
      <div className="h-full overflow-y-auto p-5 md:p-8">
        <Card className="mx-auto max-w-2xl">
          <CardContent className="flex gap-3 p-5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
            <div>
              <h1 className="font-semibold">Se requiere una cuenta administradora</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                La sesión de Streaming Box debe tener rol admin para consultar inventario y vender.
                Cierra la sesión externa en la API e inicia con una cuenta administradora.
              </p>
              <Button className="mt-4" variant="outline" onClick={() => setAuthPhase("signed-out")}>
                Volver al inicio de sesión
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (authPhase === "signed-out") {
    return (
      <div className="h-full overflow-y-auto p-5 md:p-8">
        <div className="mx-auto max-w-xl">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <ShoppingCart className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h1 className="text-xl font-bold">Ventas de Streaming Box</h1>
              <p className="text-sm text-muted-foreground">Conecta una cuenta administradora para continuar.</p>
            </div>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Iniciar sesión en Streaming Box</CardTitle>
            </CardHeader>
            <CardContent>
              {connectionError && (
                <div role="alert" className="mb-4 flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                  <span>{connectionError}</span>
                </div>
              )}
              <form className="space-y-4" onSubmit={handleLogin}>
                <label className="block space-y-1.5 text-sm font-medium">
                  Correo de Streaming Box
                  <Input
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  Contraseña
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </label>
                <p className="text-xs text-muted-foreground">
                  La contraseña solo se usa para iniciar sesión y se borra del formulario. La API conserva
                  la sesión en cookies seguras HttpOnly del navegador.
                </p>
                <Button type="submit" disabled={loginBusy}>
                  {loginBusy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldCheck className="h-4 w-4" aria-hidden />}
                  {loginBusy ? "Conectando…" : "Conectar cuenta"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-4 md:p-7">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <ShoppingCart className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h1 className="text-xl font-bold">Entregar una cuenta</h1>
              <p className="text-sm text-muted-foreground">Busca al cliente, elige plan e inventario y confirma el cobro.</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="max-w-[240px] truncate text-muted-foreground">{accountEmail}</span>
            <Button variant="outline" size="sm" onClick={() => void handleLogout()} disabled={logoutBusy || saleOutcomeUnknown}>
              {logoutBusy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <LogOut className="h-4 w-4" aria-hidden />}
              Salir
            </Button>
          </div>
        </header>

        <div className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          <p>
            Cada venta crea el pedido y la suscripción, descuenta saldo al usuario de Streaming Box y puede enviarle
            los datos por correo. No se envía automáticamente por WhatsApp.
          </p>
        </div>

        {catalogError && (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">{catalogError}</div>
        )}

        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><UserRound className="h-4 w-4" aria-hidden /> 1. Cliente</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="flex gap-2" onSubmit={handleUserSearch}>
                <Input
                  aria-label="Buscar cliente por nombre, correo o ID"
                  placeholder="Nombre, correo o ID de Streaming Box"
                  value={userQuery}
                  onChange={(event) => setUserQuery(event.target.value)}
                />
                <Button type="submit" variant="outline" disabled={usersLoading} aria-label="Buscar cliente">
                  {usersLoading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
                  Buscar
                </Button>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">No se puede vincular de forma segura usando solo el teléfono de WhatsApp.</p>
              {usersError && <p role="alert" className="mt-3 text-sm text-destructive">{usersError}</p>}
              {users.length > 0 && (
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto" aria-label="Resultados de clientes">
                  {users.map((user) => (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => {
                        if (selectedUser?.id !== user.id && !saleOutcomeUnknown) setCart([]);
                        setSelectedUser(user);
                        setSelectedPriceId("");
                        setSaleResult(null);
      setSaleRecordPayload(null);
      setSaleRecordError("");
                      }}
                      disabled={saleOutcomeUnknown}
                      aria-pressed={selectedUser?.id === user.id}
                      className={`flex w-full items-center justify-between gap-3 rounded-md border p-3 text-left transition-colors ${selectedUser?.id === user.id ? "border-brand bg-brand-soft" : "border-border hover:bg-accent"}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{user.name || `Usuario #${user.id}`}</span>
                        <span className="block truncate text-xs text-muted-foreground">{user.email} · ID {user.id}</span>
                      </span>
                      <span className="shrink-0 text-right text-xs">Saldo<br />{money(user.balance, user.currency)}</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedUser && (
                <div className="mt-3 rounded-md bg-muted/60 p-3 text-sm">
                  Cliente seleccionado: <strong>{selectedUser.name || selectedUser.email}</strong> · {selectedUser.email}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>2. Producto e inventario</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="block space-y-1.5 text-sm font-medium">
                Plataforma
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={selectedPlatformId}
                  onChange={(event) => {
                    setSelectedPlatformId(event.target.value);
                    setInventory([]);
                    setSelectedAccountId("");
                    setSelectedPriceId("");
                    setInventoryError("");
                    setSaleResult(null);
                  }}
                  disabled={catalogLoading || platforms.length === 0}
                >
                  <option value="">Selecciona una plataforma</option>
                  {platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.name}</option>)}
                </select>
              </label>

              {selectedUser && selectedPlatformId && (
                <label className="block space-y-1.5 text-sm font-medium">
                  Plan y precio ({selectedUser.currency})
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={selectedPriceId}
                    onChange={(event) => { setSelectedPriceId(event.target.value); setSaleResult(null); }}
                  >
                    <option value="">Selecciona plan y duración</option>
                    {pricesForSelection.map((price) => (
                      <option key={price.id} value={price.id}>
                        {price.duration_name} · {price.days} días · {money(price.price, price.currency)}
                      </option>
                    ))}
                  </select>
                  {pricesForSelection.length === 0 && <span className="block text-xs text-amber-700">No hay precios activos en la moneda del cliente para esta plataforma.</span>}
                </label>
              )}

              {selectedPlatformId && (
                <div>
                  <Button variant="outline" onClick={() => void loadInventory(1)} disabled={inventoryLoading}>
                    {inventoryLoading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
                    Cargar inventario disponible
                  </Button>
                  {inventoryError && <p role="alert" className="mt-2 text-sm text-destructive">{inventoryError}</p>}
                  {!inventoryLoading && inventoryTotal > 0 && (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs text-muted-foreground">{inventoryTotal} cuenta(s) disponibles. Los datos de acceso no se muestran antes de vender.</p>
                      {inventory.map((account) => (
                        <button
                          key={account.id}
                          type="button"
                          onClick={() => { setSelectedAccountId(String(account.id)); setSaleResult(null); }}
                          aria-pressed={selectedAccountId === String(account.id)}
                          className={`flex w-full items-center justify-between rounded-md border p-3 text-left text-sm ${selectedAccountId === String(account.id) ? "border-brand bg-brand-soft" : "border-border hover:bg-accent"}`}
                        >
                          <span>
                            <strong>Inventario #{account.id}</strong>
                            {inventoryUsesFallback(account, Number(selectedPlatformId)) ? <span className="ml-2 text-xs text-amber-700">Equivalencia: {account.platform_name || `plataforma #${account.platform_id}`}</span> : null}
                            {!inventoryUsesFallback(account, Number(selectedPlatformId)) && account.maskedEmail ? <span className="ml-2 text-xs text-muted-foreground">{account.maskedEmail}</span> : null}
                          </span>
                          {selectedAccountId === String(account.id) && <Check className="h-4 w-4 text-brand" aria-label="Seleccionada" />}
                        </button>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        onClick={addSelectedToCart}
                        disabled={!selectedAccount || !selectedPrice || saleBusy || saleOutcomeUnknown || cart.length >= 10 || cart.some((item) => item.account.id === selectedAccount?.id)}
                      >
                        <ShoppingCart className="h-4 w-4" aria-hidden />
                        Agregar esta plataforma al pedido
                      </Button>
                      {inventoryPages > 1 && (
                        <div className="flex items-center justify-between pt-1 text-xs">
                          <span>Página {inventoryPage} de {inventoryPages}</span>
                          <span className="flex gap-1">
                            <Button variant="outline" size="sm" aria-label="Página anterior" disabled={inventoryPage <= 1 || inventoryLoading} onClick={() => void loadInventory(inventoryPage - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                            <Button variant="outline" size="sm" aria-label="Página siguiente" disabled={inventoryPage >= inventoryPages || inventoryLoading} onClick={() => void loadInventory(inventoryPage + 1)}><ChevronRight className="h-4 w-4" /></Button>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  {!inventoryLoading && inventory.length === 0 && inventoryTotal === 0 && !inventoryError && (
                    <p className="mt-2 text-xs text-muted-foreground">Carga el inventario para elegir una cuenta disponible.</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {cart.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-3">
                <span>Pedido · {cart.length} de 10 plataformas</span>
                <span>{money(cartTotal, selectedUser?.currency || "COP")}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border">
                {cart.map((item) => (
                  <li key={item.account.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <strong className="block truncate">{item.platform.name} · {item.price.duration_name} ({item.price.days} días)</strong>
                      <span className="text-xs text-muted-foreground">Cuenta #{item.account.id}{inventoryUsesFallback(item.account, item.platform.id) ? ` · equivalencia: ${item.account.platform_name}` : ""} · {money(item.price.price, item.price.currency)}</span>
                    </span>
                    <Button type="button" variant="ghost" size="sm" aria-label={`Quitar ${item.platform.name}`} onClick={() => removeFromCart(item.account.id)} disabled={saleBusy || saleOutcomeUnknown}>Quitar</Button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {saleError && <div role="alert" className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />{saleError}</div>}
        {saleOutcomeUnknown && (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
            <p className="font-semibold">No repitas esta venta todavía.</p>
            <p className="mt-1">Revisa el pedido en Streaming Box. La API pudo haber confirmado la operación antes de perderse la respuesta.</p>
            <a href="https://strbx.com.co/admin/orders" target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold underline">Revisar Pedidos</a>
            <Button type="button" variant="outline" size="sm" className="mt-3 block" onClick={() => {
              if (window.confirm("Continúa solo si revisaste Pedidos y confirmaste que esta venta no se registró. ¿Confirmas que no existe el pedido?")) {
                setSaleOutcomeUnknown(false);
                setSaleError("");
              }
            }}>Confirmé que el pedido no se creó</Button>
          </div>
        )}

        {saleResult && (
          <Card className="border-emerald-600/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-emerald-700"><Check className="h-5 w-5" aria-hidden /> Entrega registrada · pedido {saleResult.orderCode}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm">La API confirmó la venta. Nuevo saldo reportado: {money(saleResult.newBalance, selectedUser?.currency || "COP")}.</p>
              {saleRecordError && (
                <div role="alert" className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <p>{saleRecordError}</p>
                  {saleRecordPayload && (
                    <Button className="mt-2" size="sm" variant="outline" disabled={saleRecordBusy} onClick={() => void saveSaleRecord(saleRecordPayload)}>
                      {saleRecordBusy ? "Guardando…" : "Reintentar registro"}
                    </Button>
                  )}
                </div>
              )}
              {saleResult.items?.filter((item) => item.usedFallback).map((item) => (
                <p key={item.subscriptionId} className="mt-2 text-sm text-amber-700">Equivalencia entregada para {item.purchasedPlatformName}: {item.deliveredPlatformName}.</p>
              ))}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setDeliveryVisible((visible) => !visible)}>
                  {deliveryVisible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  {deliveryVisible ? "Ocultar datos de entrega" : "Revelar datos de entrega"}
                </Button>
                {deliveryVisible && <Button variant="outline" onClick={() => void copyDelivery()}><Copy className="h-4 w-4" aria-hidden />{copied ? "Copiado" : "Copiar datos"}</Button>}
              </div>
              {deliveryVisible && (
                <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/60 p-4 text-sm">{saleResult.deliveryMessage}</pre>
              )}
            </CardContent>
          </Card>
        )}

        <div className="flex justify-end">
          <Button
            size="lg"
            disabled={!selectedUser || cart.length === 0 || saleBusy || saleOutcomeUnknown}
            onClick={() => { setSaleError(""); setConfirmOpen(true); }}
          >
            <ShoppingCart className="h-4 w-4" aria-hidden />
            Confirmar venta · {cart.length} {cart.length === 1 ? "producto" : "productos"}
          </Button>
        </div>
      </div>

      {confirmOpen && selectedUser && cart.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saleBusy) setConfirmOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="sale-confirm-title" className="my-auto w-full max-w-lg rounded-xl border border-border-strong bg-card p-5 text-card-foreground shadow-pop">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700"><AlertTriangle className="h-5 w-5" aria-hidden /></span>
              <div>
                <h2 id="sale-confirm-title" className="text-lg font-bold">Confirmar venta y entrega</h2>
              <p className="mt-1 text-sm text-muted-foreground">Se creará un solo pedido con todas las plataformas y se descontará el total. No se puede deshacer desde el CRM.</p>
              </div>
            </div>
            <dl className="mt-5 space-y-2 rounded-lg bg-muted/50 p-4 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Cliente</dt><dd className="text-right font-medium">{selectedUser.name || selectedUser.email} · #{selectedUser.id}</dd></div>
              <div className="space-y-2">
                <dt className="text-muted-foreground">Artículos</dt>
                <dd><ul className="space-y-2">{cart.map((item) => <li key={item.account.id} className="flex justify-between gap-3"><span>{item.platform.name} · {item.price.duration_name} · cuenta #{item.account.id}</span><strong>{money(item.price.price, item.price.currency)}</strong></li>)}</ul></dd>
              </div>
              <div className="flex justify-between gap-4 border-t pt-2"><dt className="text-muted-foreground">Total</dt><dd className="text-right font-bold">{money(cartTotal, selectedUser.currency)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Saldo antes</dt><dd className="text-right">{money(selectedUser.balance, selectedUser.currency)}</dd></div>
            </dl>
            {saleError && <p role="alert" className="mt-3 text-sm text-destructive">{saleError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" disabled={saleBusy} onClick={() => setConfirmOpen(false)}>Cancelar</Button>
              <Button variant="destructive" disabled={saleBusy || cart.length === 0 || saleOutcomeUnknown} onClick={() => void confirmSale()}>
                {saleBusy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <ShoppingCart className="h-4 w-4" aria-hidden />}
                {saleBusy ? "Procesando…" : "Sí, vender y entregar"}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
