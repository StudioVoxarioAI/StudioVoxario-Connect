import { describe, expect, it } from "vitest";
import { installedModules, modulesToInstall } from "./modules";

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
