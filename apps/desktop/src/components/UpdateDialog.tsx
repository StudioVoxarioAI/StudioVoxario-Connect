// Stažená aktualizace Connectu: vyskakovací okno uprostřed (Restartovat a aktualizovat / Později).
// Dřív to bylo tlačítko v horní liště, které v menším (nemaximalizovaném) okně překrývalo záložky.
// Po „Později“ zůstane v liště jen malá ikona, kterou jde okno otevřít znovu.
import { Button } from "@connect/ui";
import { RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { bridge } from "../lib/bridge";
import { useUpdater } from "../lib/installs";

let reopen: (() => void) | null = null;
/** Znovu otevře okno aktualizace (ikona v horní liště). */
export const openUpdateDialog = () => reopen?.();

export function UpdateDialog() {
  const { t } = useTranslation();
  const { data: upd } = useUpdater();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const ready = upd?.state === "ready";
  const version = upd?.version ?? "";
  const restartAt = upd?.restartAt;
  useEffect(() => { reopen = () => setDismissed(null); return () => { reopen = null; }; }, []);
  useEffect(() => { if (!restartAt) return; const id = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(id); }, [restartAt]);
  // odpočet automatického restartu vždy okno ukáže (i po dřívějším „Později“)
  useEffect(() => { if (restartAt) setDismissed(null); }, [restartAt]);
  if (!ready || dismissed === version) return null;
  const left = restartAt ? Math.max(0, Math.ceil((restartAt - now) / 1000)) : 0;
  const later = () => { setDismissed(version); void bridge.updater.postpone(); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={t("updater.title", { v: version })}
        onKeyDown={(e) => e.key === "Escape" && later()}
        className="hud hud-brackets relative w-full max-w-md p-7 [--ch:20px]">
        <button aria-label={t("window.close")} onClick={later} className="absolute right-4 top-4 text-subtle hover:text-foreground"><X size={18} /></button>
        <div className="hud-label mb-1">{t("updater.dialogLabel")}</div>
        <h2 className="mb-3 font-display text-xl font-extrabold uppercase tracking-[0.06em]">{t("updater.title", { v: version })}</h2>
        <p className="mb-6 text-sm text-muted">{t("updater.readyText", { v: version })}</p>
        {restartAt && <p className="mb-4 font-mono text-xs text-success">{t("updater.restartIn", { s: left })}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="ghost" onClick={later}>{t("updater.later")}</Button>
          <Button onClick={() => void bridge.updater.install()}><RefreshCw size={15} className={restartAt ? "animate-spin" : ""} />{t("updater.restart")}</Button>
        </div>
      </div>
    </div>
  );
}
