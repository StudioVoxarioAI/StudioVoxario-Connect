import { describe, expect, it } from "vitest";
import { installedModules, moduleUpdates, modulesToInstall, parseMark, planUpdate, type ModuleFile } from "./modules";

const E = "voxario-studio-engine";
describe("moduly Enginu", () => {
  it("značky -> moduly, starší instalace bez značek má všechno", () => {
    expect(installedModules(E, ["print.module", "cizi.txt"])).toEqual(["print"]);
    expect(installedModules(E, [])).toEqual(["game", "print", "video"]);
  });
  it("přidání modulu zachová dosavadní a cizí jméno zahodí", () => {
    expect(modulesToInstall(E, ["print"], ["video"])).toEqual(["print", "video"]);
    expect(modulesToInstall(E, [], ["video", "game,/D=C:\\x"])).toEqual(["video"]);
    expect(modulesToInstall("voxar-app", [], ["video"])).toEqual([]);
  });
});

describe("aktualizace jednotlivých modulů", () => {
  const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const f = (module: string, version: string, data_id = "d", needs_studio = "1.53.0"): ModuleFile => ({ module, version, data_id, needs_studio, file_size: 1 });
  const have = { core: { version: "1.53.0", data: "d" }, print: { version: "1.53.0", data: "d" }, video: { version: "1.53.0", data: "d" } };
  it("značky", () => {
    expect(parseMark("1.53.0\r\nf1-ab\r\n")).toEqual({ version: "1.53.0", data: "f1-ab" });
    expect(parseMark("1.51")).toBeNull();
    expect(parseMark("")).toBeNull();
  });
  it("nabídne jen nainstalované moduly s novější verzí", () => {
    expect(moduleUpdates(have, [f("core", "1.54.0"), f("game", "1.54.0"), f("print", "1.53.0"), f("video", "1.53.1")], cmp)).toEqual({ video: "1.53.1" });
  });
  it("aktualizuje jen chtěný modul", () => {
    expect(planUpdate(have, [f("print", "1.53.2"), f("video", "1.53.1")], ["video"], "1.53.0", cmp)).toEqual(["video"]);
    expect(planUpdate(have, [f("video", "1.53.0")], ["video"], "1.53.0", cmp)).toBeNull();
  });
  it("změněná data, neznámý modul nebo stará instalace = celý instalátor", () => {
    expect(planUpdate(have, [f("video", "1.53.1", "jina")], ["video"], undefined, cmp)).toBeNull();
    expect(planUpdate(have, [f("game", "1.53.1")], ["game"], undefined, cmp)).toBeNull();
    expect(planUpdate({ video: have.video }, [f("video", "1.53.1")], ["video"], undefined, cmp)).toBeNull();
  });
  it("modul, který potřebuje novější základ, vezme základ s sebou jako první", () => {
    const files = [f("video", "1.54.0", "d", "1.54.0"), f("print", "1.53.0"), f("core", "1.54.0")];
    expect(planUpdate(have, files, ["video"], "1.54.0", cmp)).toEqual(["core", "video"]);
    expect(planUpdate(have, files.slice(0, 2), ["video"], "1.54.0", cmp)).toBeNull();
  });
  it("celý program: jen části, které se změnily", () => {
    const files = [f("print", "1.53.0"), f("video", "1.54.0"), f("game", "1.54.0"), f("core", "1.54.0")];
    expect(planUpdate(have, files, [], "1.54.0", cmp)).toEqual(["core", "video"]);
    expect(planUpdate(have, files, [], "1.55.0", cmp)).toBeNull();
  });
});
