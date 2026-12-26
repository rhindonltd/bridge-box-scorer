import { describe, it, expect } from "vitest";
import {
  isHeldBack,
  pickOutcome,
  scenarioToArgv,
  withOddRounds,
} from "./seed-game";
import type { SelectedMovement } from "@/model/selected-movement";
import { parseCliArgs } from "@/scripts/e2e/seed-e2e-fixture";

describe("scenarioToArgv", () => {
  it("is empty for no scenario", () => {
    expect(scenarioToArgv()).toEqual([]);
    expect(scenarioToArgv({})).toEqual([]);
  });

  it("turns every typed step into the CLI flags the shared parser reads", () => {
    expect(
      scenarioToArgv({
        sections: 2,
        prestart: true,
        empty: ["A3EW"],
        expectedLate: ["A3NS", "B1NS"],
        lateArrive: ["A3NS"],
        withdraw: ["A1NS@3"],
        handover: ["A2NS"],
        treatment: { A1NS: "REMOVED" },
      }),
    ).toEqual([
      "--sections",
      "2",
      "--prestart",
      "--empty",
      "A3EW",
      "--expectedLate",
      "A3NS,B1NS",
      "--lateArrive",
      "A3NS",
      "--withdraw",
      "A1NS@3",
      "--handover",
      "A2NS",
      "--treatment",
      "A1NS=REMOVED",
    ]);
  });

  it("omits empty lists", () => {
    expect(scenarioToArgv({ withdraw: [], handover: ["A2NS"] })).toEqual([
      "--handover",
      "A2NS",
    ]);
  });
});

describe("parseCliArgs", () => {
  const parse = (flags: string) =>
    parseCliArgs(flags.split(" ").filter(Boolean));

  it("keeps the manual-testing defaults", () => {
    const o = parse("");
    expect(o.scoring).toBe("MP");
    expect(o.play).toBe("partial");
    expect(o.movement).toBe("fixture");
    expect(o.json).toBe(false);
    expect(o.tokens).toBe(false);
    expect(o.leadCardRequired).toBeUndefined();
  });

  it("reads sizes, options and output mode", () => {
    const o = parse(
      "--scoring XIMP --tables 5 --rounds 4 --boards 2 --play none --movement recommended --eventName Club --noLead --handEntry --tokens --json",
    );
    expect(o).toMatchObject({
      scoring: "XIMP",
      tables: 5,
      rounds: 4,
      boardsPerRound: 2,
      play: "none",
      movement: "recommended",
      eventName: "Club",
      leadCardRequired: false,
      handEntry: true,
      tokens: true,
      json: true,
    });
  });

  it("collects the scenario flags", () => {
    const o = parse(
      "--sections 2 --expectedLate A3EW,B1NS --withdraw A1NS@2 --handover A2NS --treatment A1NS=removed --prestart",
    );
    expect(o.scenario).toMatchObject({
      sections: 2,
      prestart: true,
      expectedLate: ["A3EW", "B1NS"],
      withdraw: ["A1NS@2"],
      handover: ["A2NS"],
      treatment: { A1NS: "REMOVED" },
    });
  });

  it("reads the timer, ranking, sit-out and finish flags", () => {
    const o = parse(
      "--timer 30,15 --timerBreak 1:60,2:120 --noCombinedRanking --sitOut A4EW --finish",
    );
    expect(o).toMatchObject({
      timer: {
        playSeconds: 30,
        moveSeconds: 15,
        breaks: [
          { afterRound: 1, seconds: 60 },
          { afterRound: 2, seconds: 120 },
        ],
      },
      combinedRanking: false,
      sitOut: ["A4EW"],
      finish: true,
    });
    const none = parse("");
    expect(none.timer).toBeUndefined();
    expect(none.combinedRanking).toBeUndefined();
    expect(none.sitOut).toBeUndefined();
    expect(none.finish).toBeUndefined();
  });
  it("rejects a malformed timer", () => {
    expect(() => parse("--timer 30")).toThrow(/whole seconds/);
    expect(() => parse("--timer 30,x")).toThrow(/whole seconds/);
    expect(() => parse("--timerBreak 1:60")).toThrow(/needs --timer/);
    expect(() => parse("--timer 30,15 --timerBreak 1")).toThrow(
      /<afterRound>:<seconds>/,
    );
  });
  it("rejects unknown values", () => {
    expect(() => parse("--scoring NOPE")).toThrow(/Unknown --scoring/);
    expect(() => parse("--play some")).toThrow(/--play must be/);
    expect(() => parse("--movement best")).toThrow(/--movement must be/);
  });
});

describe("pickOutcome", () => {
  const play = { board: 7, table: 2, round: 3 };

  it("is undefined when no outcomes are given or none match", () => {
    expect(pickOutcome(undefined, play)).toBeUndefined();
    expect(pickOutcome({}, play)).toBeUndefined();
    expect(pickOutcome({ "8": "3NTN=", "7@1": "4SN+1" }, play)).toBeUndefined();
  });

  it("matches a board at every table, or at one table, or one exact play", () => {
    expect(pickOutcome({ "7": "3NTN=" }, play)).toBe("3NTN=");
    expect(pickOutcome({ "7@2": "4SN+1" }, play)).toBe("4SN+1");
    expect(pickOutcome({ "7@2/3": "4HS=" }, play)).toBe("4HS=");
    // The round must match for the most specific form.
    expect(pickOutcome({ "7@2/1": "4HS=" }, play)).toBeUndefined();
  });

  it("prefers the most specific key", () => {
    const outcomes = { "7": "3NTN=", "7@2": "4SN+1", "7@2/3": "4HS=" };
    expect(pickOutcome(outcomes, play)).toBe("4HS=");
    expect(pickOutcome(outcomes, { ...play, round: 1 })).toBe("4SN+1");
    expect(pickOutcome(outcomes, { ...play, table: 3 })).toBe("3NTN=");
  });
});

describe("isHeldBack", () => {
  const play = { board: 1, table: 2, round: 3 };

  it("holds nothing back by default", () => {
    expect(isHeldBack(undefined, play)).toBe(false);
    expect(isHeldBack([], play)).toBe(false);
  });

  it("matches a board at a table, or one exact play", () => {
    expect(isHeldBack(["1@2"], play)).toBe(true);
    expect(isHeldBack(["1@2/3"], play)).toBe(true);
    expect(isHeldBack(["1@2/1"], play)).toBe(false);
    expect(isHeldBack(["1@3", "2@2"], play)).toBe(false);
  });
});

describe("withOddRounds", () => {
  const pairs: SelectedMovement = {
    source: "SWISS",
    swiss: { tables: 4, rounds: 3, boardsPerRound: 3 },
  };
  const teams = (rounds: number): SelectedMovement => ({
    source: "SWISS_TEAMS",
    swissTeams: { teams: 5, rounds, boardsPerRound: 3 },
  });
  it("plans Swiss Pairs byes and half matches", () => {
    expect(withOddRounds(pairs, ["bye", "half", "bye"], 4, true)).toEqual({
      source: "SWISS",
      swiss: {
        tables: 4,
        rounds: 3,
        boardsPerRound: 3,
        oddHandling: "HALF_MATCHES",
        oddRoundPlan: ["BYE", "HALF_MATCHES", "BYE"],
      },
    });
  });
  it("groups adjacent LONG rounds into one long triple each", () => {
    const m = withOddRounds(
      teams(6),
      ["BYE", "LONG", "LONG", "LONG", "LONG", "SHORT"],
      5,
      false,
    );
    expect(m).toMatchObject({
      swissTeams: {
        oddHandling: "TRIPLE",
        oddRoundPlan: [
          "BYE",
          { kind: "LONG", group: 0 },
          { kind: "LONG", group: 0 },
          { kind: "LONG", group: 1 },
          { kind: "LONG", group: 1 },
          "SHORT",
        ],
      },
    });
  });
  it("explains why a plan can't be used", () => {
    expect(() => withOddRounds(pairs, ["BYE", "BYE", "BYE"], 4, false)).toThrow(
      /--sitOut/,
    );
    expect(() => withOddRounds(pairs, ["BYE"], 4, true)).toThrow(
      /one entry per round/,
    );
    expect(() =>
      withOddRounds(pairs, ["BYE", "SHORT", "BYE"], 4, true),
    ).toThrow(/BYE or HALF/);
    expect(() =>
      withOddRounds(teams(3), ["BYE", "BYE", "BYE"], 4, false),
    ).toThrow(/odd team count/);
    expect(() =>
      withOddRounds(teams(3), ["BYE", "LONG", "BYE"], 5, false),
    ).toThrow(/adjacent pairs/);
    expect(() =>
      withOddRounds(
        {
          source: "MITCHELL",
          mitchell: { tables: 3, rounds: 2, boardsPerRound: 3 },
        },
        ["BYE"],
        3,
        false,
      ),
    ).toThrow(/Swiss/);
  });
});
