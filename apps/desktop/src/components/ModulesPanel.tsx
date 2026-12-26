// Moduly programu (Voxario Studio Engine) v knihovně: co je nainstalované a co jde přidat.
// request = modul z odkazu studiovoxario://library/<id>?module=<m> (tlačítko „Nainstalovat“ přímo v Enginu).
// Odkaz může otevřít kterákoli stránka, proto se instalace vždy nejdřív potvrdí v okně.
import { appModules, type AppModule, type Product } from "@connect/catalog-client";
import { Button } from "@connect/ui";
import { Check, Download, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLibraryItem } from "../lib/account";
import { bridge } from "../lib/bridge";
import { useInstalls } from "../lib/installs";
import { Modal } from "./InstallPanel";
import { toast } from "./Toasts";

export function ModulesPanel({ p, request, onDone }: { p: Product; request: string | null; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const { data } = useInstalls();
  const item = useLibraryItem(p.id);
  const [ask, setAsk] = useState<AppModule | null>(null);
  const list = appModules(p.id);
  const rec = data?.installs[p.id];
  const job = data?.jobs.find((j) => j.productId === p.id);
  const cs = i18n.language.startsWith("cs");
  const newer = (m: AppModule) => rec?.moduleUpdates?.[m.id];   // novější verze modulu v obchodě
  const has = (m: AppModule) => !!rec?.modules?.includes(m.id);
  const waiting = (m: AppModule) => !!job && job.phase !== "error" && (job.modules ? job.modules.includes(m.id) : !rec);
  useEffect(() => {
    if (!request || !data) return;
    const m = appModules(p.id).find((x) => x.id === request);
    const now = data.installs[p.id];
    if (m && (!now?.modules?.includes(m.id) || now.moduleUpdates?.[m.id])) setAsk(m);
    onDone();   // odkaz vyřízený – návrat do knihovny okno znovu neotevře
  }, [request, data, p.id, onDone]);
  if (!list.length || !item?.owned) return null;
  const title = (m: AppModule) => t(has(m) ? "modules.updateTitle" : rec ? "modules.dialogTitle" : "modules.dialogFirst", { name: cs ? m.cs : m.en, app: p.name, version: newer(m) });
  const add = async (m: AppModule) => {
    setAsk(null);
    const r = await bridge.installs.install(p.id, has(m) ? "update" : "install", undefined, [m.id]);
    if (!r.ok) toast("error", r.error);
  };
  return (
    <section className="mb-8" aria-label={t("modules.title")}>
      <div className="mb-1 font-display text-sm uppercase tracking-[0.18em] text-muted">{t("modules.title")}</div>
      <p className="mb-4 text-sm text-subtle">{t("modules.hint")}</p>
      {job?.phase === "error" && job.modules && <p role="alert" className="mb-4 text-sm text-danger">{job.error}</p>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {list.map((m) => (
          <div key={m.id} className="hud-tile flex flex-col p-4">
            <div className="font-display text-[15px] font-bold uppercase tracking-[0.05em]">{cs ? m.cs : m.en}</div>
            <p className="mb-4 mt-1 flex-1 text-sm text-muted">{cs ? m.textCs : m.textEn}</p>
            {waiting(m) && (!has(m) || newer(m)) ? <span className="flex h-9 items-center gap-2 text-sm text-primary"><Loader2 size={16} className="animate-spin" />{t("modules.waiting")}</span>
              : has(m) && newer(m) ? <Button size="sm" className="self-start" onClick={() => setAsk(m)}><RefreshCw size={15} />{t("modules.update", { version: newer(m) })}</Button>
              : has(m) ? <span className="flex h-9 items-center gap-2 text-sm text-success"><Check size={16} />{t("modules.installed")} {rec?.moduleVersions?.[m.id] ?? ""}</span>
              : <Button size="sm" className="self-start" onClick={() => setAsk(m)}><Download size={15} />{t("modules.add")}</Button>}
          </div>
        ))}
      </div>
      {ask && (
        <Modal onClose={() => setAsk(null)} label={title(ask)}>
          <h2 className="mb-2 font-display text-lg font-bold">{title(ask)}</h2>
          <p className="mb-4 text-sm text-muted">{t(has(ask) ? "modules.updateText" : rec ? "modules.dialogText" : "modules.dialogFirstText")}</p>
          {rec && <p className="mb-4 text-sm text-muted">{t(has(ask) ? "modules.updateOpen" : "modules.open")}</p>}
          {p.build?.requiresElevation && <p className="mb-5 rounded-[var(--radius)] border border-warning/40 bg-warning/10 p-3 text-sm">{t("install.elevation")}</p>}
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setAsk(null)}>{t("key.cancel")}</Button>
            <Button autoFocus onClick={() => void add(ask)}><Download size={16} />{has(ask) ? t("library.update") : t("modules.add")}</Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
