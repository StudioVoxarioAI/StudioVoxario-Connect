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
