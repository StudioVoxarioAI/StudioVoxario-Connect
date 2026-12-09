// Knihovna uživatele: co vlastní a k čemu má přístup – podle typu přístupu produktu (Product.access):
//  none + zdarma  -> po „Získat“ (lokální záznam k účtu),
//  access_key     -> klíč ověřený na webu (edge app-access „redeem“; Voxar.app i VoxarioProtect),
//  account_permission -> přístup udělený k účtu (RPC ashes_can_play – Ashes of Eryon),
//  license        -> licence z obchodu (RPC shop_license_status, seznam shop_my_licenses).
// Poslední známý stav se pamatuje – knihovna se ukáže i offline.
import type { Product } from "@connect/catalog-client";
import { BrowserWindow } from "electron";
import { edge, rest, status as authStatus } from "./auth";
import { currentCatalog, onCatalogChange, refresh as refreshCatalog } from "./catalog";
import { demoStates, isDemo } from "./demo";
import { JsonStore } from "./store";

export type AccessState = "owned" | "claimable" | "needs_key" | "no_access" | "needs_license" | "signed_out";
export interface LibraryItem {
  productId: string;
  owned: boolean;
  state: AccessState;
  acquiredAt?: string;
  favorite: boolean;
  license?: { type: "perpetual" | "subscription" | "trial"; validUntil?: string; updatesActive?: boolean; buyUrl?: string; passUrl?: string; latestAllowed?: boolean };
}
export type PlatformRole = "admin" | "editor" | "player";
export interface LibraryState {
  signedIn: boolean; items: LibraryItem[]; checkedAt?: string; offline: boolean; error?: string;
  role?: PlatformRole;            // správce / editor / hráč (web: my_platform_role)
  manages?: string[];             // hry, u kterých smí spravovat přístupy (stránka Správa)
}

interface UserData {
  claims: Record<string, string>;        // productId -> kdy získáno
  unlocks: Record<string, string>;       // skupina klíče (voxar-app) -> kdy odemčeno
  favorites: string[];
  remote: Record<string, { owned: boolean; license?: LibraryItem["license"]; at: string }>;   // poslední stav z webu
  role?: { role: PlatformRole; manages: string[] };                                           // poslední známá role
}
const store = new JsonStore<Record<string, UserData>>("library", {});
const blank = (): UserData => ({ claims: {}, unlocks: {}, favorites: [], remote: {} });
function userData(uid: string): UserData {
  const all = store.get();
  return all[uid] ?? blank();
}
function save(uid: string, fn: (d: UserData) => void) {
  store.update((all) => { const d = all[uid] ?? blank(); fn(d); all[uid] = d; });
}

/** Skupina klíče: VoxarioProtect je modul Voxar.app -> stejný klíč. */
const keyGroup = (p: Product) => p.build?.moduleOf ?? p.id;

let last: LibraryState = { signedIn: false, items: [], offline: false };
function emit(s: LibraryState) {
  last = s;
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send("connect:library", s);
}

export function libraryNow(): LibraryState { return last; }
let lastCatalogRetry = 0;

const notFound = (e: unknown) => /HTTP 404/.test(String((e as Error)?.message ?? e));

/** Smí uživatel hrát hru? Web: game_can_play(hra); dokud web funkci nemá, Ashes přes ashes_can_play. */
async function canPlay(game: string): Promise<boolean> {
  try {
    return (await rest<boolean>("/rest/v1/rpc/game_can_play", { method: "POST", body: { p_game: game } })) === true;
  } catch (e) {
    if (!notFound(e)) throw e;
    if (game === "ashes-of-eryon") return (await rest<boolean>("/rest/v1/rpc/ashes_can_play", { method: "POST", body: {} })) === true;
    // ostatní hry: do nasazení game_access jen správce a editor (jako na webu)
    const uid = authStatus().user?.id;
    if (!uid) return false;
    const rows = await rest<Array<{ role: string }>>(`/rest/v1/user_roles?select=role&user_id=eq.${encodeURIComponent(uid)}`);
    return rows.some((r) => r.role === "admin" || r.role === "editor");
  }
}

/** Role na platformě: web my_platform_role(); záložně z user_roles (vlastní řádky smí číst každý). */
async function platformRole(uid: string): Promise<{ role: PlatformRole; manages: string[] }> {
  try {
    const r = await rest<{ role?: PlatformRole; manages?: string[] }>("/rest/v1/rpc/my_platform_role", { method: "POST", body: {} });
    return { role: r.role ?? "player", manages: Array.isArray(r.manages) ? r.manages : [] };
  } catch (e) {
    if (!notFound(e)) throw e;
    const rows = await rest<Array<{ role: string }>>(`/rest/v1/user_roles?select=role&user_id=eq.${encodeURIComponent(uid)}`);
    const roles = rows.map((x) => x.role);
    const role: PlatformRole = roles.includes("admin") ? "admin" : roles.includes("editor") ? "editor" : "player";
    // správce vidí ve Správě všechny hry; Fantasy a Life Estate Farm jdou spravovat až s migrací webu (Správa to vysvětlí)
    return { role, manages: role === "admin" ? ["ashes-of-eryon", "fantasy", "life-estate-farm"] : role === "editor" ? ["fantasy", "life-estate-farm"] : [] };
  }
}

export async function refreshLibrary(): Promise<LibraryState> {
  const products = currentCatalog()?.products ?? [];
  const a = authStatus();
  if (!a.signedIn || !a.user) {
    return (emit({ signedIn: false, items: products.map((p) => ({ productId: p.id, owned: false, state: "signed_out", favorite: false })), offline: false }), last);
  }
  if (isDemo) {
    const items = products.map((p) => {
      const st = demoStates[p.id] ?? "claimable";
      return { productId: p.id, owned: st === "owned", state: st, favorite: p.id === "fantasy", acquiredAt: "2026-11-01T12:00:00Z" } as LibraryItem;
    });
    return (emit({ signedIn: true, items, checkedAt: new Date().toISOString(), offline: false, role: "admin", manages: ["ashes-of-eryon", "fantasy", "life-estate-farm"] }), last);
  }
  const uid = a.user.id;
  let offline = false;
  // dotazy na web (paralelně, každý samostatně – výpadek jednoho nevadí)
  const gated = products.filter((p) => p.access === "account_permission");
  const licensed = products.filter((p) => p.access === "license" && p.shopKey);
  const keyed = products.filter((p) => p.access === "access_key");
  const [access, licenses, keyCheck, role] = await Promise.allSettled([
    Promise.all(gated.map(async (p) => [p.id, await canPlay(p.id)] as const)),
    Promise.all(licensed.map(async (p) => [p.id, await rest<Record<string, unknown>>("/rest/v1/rpc/shop_license_status", { method: "POST", body: { p_product: p.shopKey } })] as const)),
    keyed.length ? edge<{ allowed?: boolean }>("app-access", { action: "check" }) : Promise.resolve(null),
    platformRole(uid),
  ]);
  const now = new Date().toISOString();
  save(uid, (d) => {
    if (access.status === "fulfilled") for (const [id, ok] of access.value) d.remote[id] = { owned: ok, at: now };
    else offline = true;
    if (role.status === "fulfilled") d.role = role.value;
    if (licenses.status === "fulfilled") {
      for (const [id, s] of licenses.value) {
        d.remote[id] = {
          owned: s.owned === true, at: now,
          license: { type: "perpetual", validUntil: (s.updates_until as string) ?? undefined, updatesActive: s.updates_active === true,
                     buyUrl: (s.buy_url as string) ?? undefined, passUrl: (s.pass_url as string) ?? undefined, latestAllowed: s.latest_allowed === true },
        };
      }
    } else offline = true;
    // klíč: web pozná odemčení podle IP (app_access_ips) – při shodě se odemkne i lokálně
    if (keyCheck.status === "fulfilled" && keyCheck.value?.data?.allowed) for (const p of keyed) d.unlocks[keyGroup(p)] ??= now;
  });
  const items = buildItems(uid, products);
  const d = userData(uid);
  emit({ signedIn: true, items, checkedAt: now, offline, role: d.role?.role ?? "player", manages: d.role?.manages ?? [] });
  // verze a velikosti her jsou v soukromém úložišti – po přihlášení je katalog načte znovu (jménem uživatele)
  if (!currentCatalog()?.live?.versions && Date.now() - lastCatalogRetry > 5 * 60_000) {
    lastCatalogRetry = Date.now();
    void refreshCatalog().catch(() => undefined);
  }
  return last;
}

// Nový katalog (např. přibyla hra): položky knihovny přepočítat hned z uložených údajů – jinak by Obchod
// u nové hry točil kolečko, dokud by se knihovna neobnovila z webu. Pro hry bez známého přístupu pak ověřit web.
let lastCatalogIds = "";
onCatalogChange(() => {
  const a = authStatus();
  const products = currentCatalog()?.products ?? [];
  const ids = products.map((p) => p.id).join(",");
  if (ids === lastCatalogIds) return;
  lastCatalogIds = ids;
  if (!a.signedIn || !a.user || isDemo) { void refreshLibrary().catch(() => undefined); return; }
  const d = userData(a.user.id);
  emit({ ...last, signedIn: true, items: buildItems(a.user.id, products), role: d.role?.role ?? last.role, manages: d.role?.manages ?? last.manages });
  if (products.some((p) => p.access === "account_permission" && !d.remote[p.id])) void refreshLibrary().catch(() => undefined);
});

/** Hned po startu: knihovna z poslední synchronizace (bez čekání na web), web ji pak potvrdí. */
export function primeLibrary(): LibraryState {
  const a = authStatus();
  if (!a.signedIn || !a.user || isDemo || last.items.length) return last;
  const d = userData(a.user.id);
  if (!Object.keys(d.remote).length && !Object.keys(d.claims).length) return last;
  return (emit({ signedIn: true, items: buildItems(a.user.id, currentCatalog()?.products ?? []), offline: false,
                 role: d.role?.role ?? "player", manages: d.role?.manages ?? [] }), last);
}

function buildItems(uid: string, products: Product[]): LibraryItem[] {
  const d = userData(uid);
  return products.map((p) => {
    const favorite = d.favorites.includes(p.id);
    const r = d.remote[p.id];
    switch (p.access) {
      case "account_permission":
        return { productId: p.id, owned: !!r?.owned, state: r?.owned ? "owned" : "no_access", acquiredAt: r?.owned ? d.claims[p.id] ?? r.at : undefined, favorite };
      case "license":
        return { productId: p.id, owned: !!r?.owned, state: r?.owned ? "owned" : "needs_license", license: r?.license, favorite };
      case "access_key": {
        const u = d.unlocks[keyGroup(p)];
        const claimed = d.claims[p.id];
        return { productId: p.id, owned: !!u && !!claimed, state: !u ? "needs_key" : claimed ? "owned" : "claimable", acquiredAt: claimed, favorite };
      }
      default: {
        if (p.pricing.model !== "free") return { productId: p.id, owned: !!r?.owned, state: r?.owned ? "owned" : "needs_license", favorite };
        const c = d.claims[p.id];
        return { productId: p.id, owned: !!c, state: c ? "owned" : "claimable", acquiredAt: c, favorite };
      }
    }
  });
}

export async function claim(productId: string): Promise<LibraryState> {
  const a = authStatus();
  if (!a.user) throw new Error("not_signed_in");
  const item = last.items.find((i) => i.productId === productId);
  if (!item || item.state !== "claimable") throw new Error("not_claimable");
  save(a.user.id, (d) => { d.claims[productId] ??= new Date().toISOString(); });
  return refreshLibrary();
}

/** Klíč k Voxar.app (a jejímu modulu VoxarioProtect): ověří web (app-access „redeem“, s účtem). */
export async function redeemKey(productId: string, code: string): Promise<{ ok: boolean; reason?: string; library: LibraryState }> {
  const a = authStatus();
  if (!a.user) throw new Error("not_signed_in");
  const p = currentCatalog()?.products.find((x) => x.id === productId);
  if (!p || p.access !== "access_key") throw new Error("no_key_needed");
  const trimmed = code.trim();
  if (!trimmed || trimmed.length > 120) return { ok: false, reason: "empty", library: last };
  const r = await edge<{ allowed?: boolean; reason?: string }>("app-access", { action: "redeem", code: trimmed });
  if (!r.data?.allowed) return { ok: false, reason: r.data?.reason ?? (r.ok ? "invalid" : "error"), library: last };
  const now = new Date().toISOString();
  save(a.user.id, (d) => { d.unlocks[keyGroup(p)] = now; d.claims[p.id] ??= now; });
  return { ok: true, library: await refreshLibrary() };
}

export function setFavorite(productId: string, on: boolean): LibraryState {
  const a = authStatus();
  if (!a.user) return last;
  save(a.user.id, (d) => { d.favorites = on ? [...new Set([...d.favorites, productId])] : d.favorites.filter((x) => x !== productId); });
  const items = last.items.map((i) => (i.productId === productId ? { ...i, favorite: on } : i));
  emit({ ...last, items });
  return last;
}

/** Licence pro stránku účtu. */
export async function licenses(): Promise<Array<{ productId: string; title: string; purchasedAt?: string; updatesUntil?: string; updatesActive: boolean }>> {
  if (isDemo) return [{ productId: "voxario-studio-engine", title: "Voxario Studio Engine", purchasedAt: "2026-10-28T10:00:00Z", updatesUntil: "2027-10-28T10:00:00Z", updatesActive: true }];
  const products = currentCatalog()?.products ?? [];
  const rows = await rest<Array<{ item_id: string; purchased_at?: string; updates_until?: string; updates_active?: boolean }>>("/rest/v1/rpc/shop_my_licenses", { method: "POST", body: {} });
  const items = await rest<Array<{ id: string; product_key: string | null; title: string }>>("/rest/v1/shop_items?select=id,product_key,title");
  return rows.map((r) => {
    const it = items.find((i) => i.id === r.item_id);
    const p = products.find((x) => x.shopKey && x.shopKey === it?.product_key);
    return { productId: p?.id ?? r.item_id, title: p?.name ?? it?.title ?? "Licence", purchasedAt: r.purchased_at, updatesUntil: r.updates_until, updatesActive: !!r.updates_active };
  });
}
