import { describe, expect, it } from "vitest";
import { opponentPlayerProfiles } from "../utils/opponent-players.js";

const game = (id, date, enemyPlayers, extra) => ({ id, gameId: id, date, dateSource: "played", enemyPlayers, ...extra });
const player = (name, role, champion, playerKey = "") => ({ name: name.split("#")[0], riotId: name.includes("#") ? name : "", role, champion, playerKey });

describe("observed opponent player profiles", () => {
  it("joins renamed accounts and unambiguous historical tags and counts each game once", () => {
    const a = player("Older#EUW", "MID", "Ahri", "a"), b = player("Latest#FR", "TOP", "Ornn", "a");
    const profiles = opponentPlayerProfiles([game("m2","2026-12-02",[b]), game("m1","2026-12-01",[a,a]),
      game("m0","2026-11-29",[player("older#euw","MID","Ahri")]), game("m2","2026-12-02",[b])]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({name:"Latest#FR", lastDate:"2026-12-02", champions:["Ahri","Ornn"], roles:["TOP","MID"]});
    expect(profiles[0].games.map(item => item.match.id)).toEqual(["m2","m1","m0"]);
  });

  it("keeps conflicting tags, reused names and undated imports separate", () => {
    const profiles = opponentPlayerProfiles([
      game("one","2026-12-02",[player("Twin#EUW","MID","Ahri","one"), player("Twin","TOP","Ornn")]),
      game("two","2026-12-04",[player("Twin#EUW","ADC","Jinx","two"), player("Twin","SUP","Braum")], { dateSource: "imported" }),
      game("three","2026-12-01",[player("Twin#EUW","JGL","Vi")]),
      game("four","2026-12-01",[player("Twin#FR","JGL","Vi"), player("","MID","Ahri")]),
    ]);
    expect(profiles).toHaveLength(6);
    expect(profiles.every(profile => profile.games.length === 1)).toBe(true);
    expect(profiles.find(profile => profile.key === "account:two").lastDate).toBe("");
    expect(opponentPlayerProfiles([{id:"legacy", picks:["Ahri"]}])).toEqual([]);
  });
});
