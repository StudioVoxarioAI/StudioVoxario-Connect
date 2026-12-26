// Moduly programů, které jdou instalovat zvlášť (Voxario Studio Engine: tvorba her / 3D tisk / střih videa).
// Instalátor programu je umí vybrat přepínačem /MODULES=a,b a ke každému nainstalovanému zapíše modules/<id>.module.
export interface AppModule { id: string; cs: string; en: string; textCs: string; textEn: string }

const MODULES: Record<string, AppModule[]> = {
  "voxario-studio-engine": [
    { id: "game", cs: "Tvorba her", en: "Game creation", textCs: "Hry, animace, modely a textury, knihovna postav a světů.", textEn: "Games, animation, models and textures, library of characters and worlds." },
    { id: "print", cs: "3D tisk a modelování", en: "3D printing & modeling", textCs: "Slicování, G-code a modelování dílů pro tisk.", textEn: "Slicing, G-code and modeling of printable parts." },
    { id: "video", cs: "Střih videa", en: "Video editing", textCs: "Střih, efekty, titulky, hudba a export.", textEn: "Cutting, effects, titles, music and export." },
  ],
};

export const appModules = (productId: string): AppModule[] => MODULES[productId] ?? [];

/** Nainstalované moduly podle souborů ve složce modules; bez jediné značky (starší instalace) má program všechno. */
export function installedModules(productId: string, files: string[]): string[] {
  const all = appModules(productId).map((m) => m.id);
  const found = all.filter((id) => files.includes(`${id}.module`));
  return found.length ? found : all;
}

/** Co předat instalátoru: dosavadní moduly + nové. Instalátor totiž nevyjmenované moduly odebere. */
export function modulesToInstall(productId: string, installed: string[], add: string[]): string[] {
  return appModules(productId).map((m) => m.id).filter((id) => installed.includes(id) || add.includes(id));
}

/** Balíček jednoho modulu v obchodě; module "core" = úvodní obrazovka a společný základ. */
export interface ModuleFile { module: string; version: string; data_id: string; needs_studio: string; file_size: number }
/** Co je v počítači: verze a označení dat z modules/studio.txt ("core") a modules/<id>.module. */
export type InstalledParts = Record<string, { version: string; data: string }>;

/** Obsah značky modulu: 1. řádek verze, 2. řádek označení dat. Starší instalace (před 1.53) verze nemají. */
export function parseMark(text: string): { version: string; data: string } | null {
  const [version = "", data = ""] = text.split(/\r?\n/).map((x) => x.trim());
  return /^\d+(\.\d+)+$/.test(version) && data ? { version, data } : null;
}

type Compare = (a: string, b: string) => number;

/** Nainstalované moduly, pro které je v obchodě novější verze: { video: "1.53.1" }. */
export function moduleUpdates(installed: InstalledParts, files: ModuleFile[], compare: Compare): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of files) {
    const have = installed[f.module];
    if (f.module !== "core" && have && compare(f.version, have.version) > 0) out[f.module] = f.version;
  }
  return out;
}

/**
 * Které malé balíčky stačí stáhnout; null = musí se vzít celý instalátor (změnila se data, starší instalace…).
 * wanted = moduly k aktualizaci; prázdné = celý program na verzi `latest`.
 */
export function planUpdate(installed: InstalledParts, files: ModuleFile[], wanted: string[], latest: string | undefined, compare: Compare): string[] | null {
  const core = installed.core;
  if (!core) return null;
  const file = (id: string) => files.find((f) => f.module === id);
  const newer = (id: string) => { const f = file(id), have = installed[id]; return !!f && !!have && compare(f.version, have.version) > 0; };
  let ids = wanted.length ? wanted.filter(newer) : Object.keys(installed).filter(newer);
  if (!ids.length || wanted.some((id) => !installed[id])) return null;
  const coreAfter = newer("core") ? file("core")!.version : core.version;
  if (!wanted.length && latest && compare(coreAfter, latest) < 0) return null;   // balíčky nové verze ještě nejsou nahrané
  if (!ids.includes("core") && ids.some((id) => compare(file(id)!.needs_studio, core.version) > 0)) {
    if (!newer("core")) return null;
    // nový základ si může říct o novější verze i ostatních modulů – aktualizuje se všechno najednou
    ids = Object.keys(installed).filter(newer);
  }
  if (ids.some((id) => file(id)!.data_id !== installed[id]!.data || compare(file(id)!.needs_studio, coreAfter) > 0)) return null;
  return ids.sort((a, b) => Number(b === "core") - Number(a === "core"));   // základ první, moduly ho potřebují
}
