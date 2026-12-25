import { describe, it, expect } from "vitest";
import {
  classifyEvent,
  isTeamsMovement,
  isTeamsScoringFormat,
  isTwoWinnerPairs,
  usesPairsAbsenceRules,
} from "./event-format";
import type { SelectedMovement } from "@/model/selected-movement";

const SPEC: SelectedMovement = { source: "SPEC", specId: 1, boardsPerRound: 2 };
const MITCHELL: SelectedMovement = {
  source: "MITCHELL",
  mitchell: { tables: 4, rounds: 4, boardsPerRound: 2 },
};
const SWISS: SelectedMovement = {
  source: "SWISS",
  swiss: { tables: 4, rounds: 4, boardsPerRound: 2 },
};
const SWISS_TEAMS: SelectedMovement = {
  source: "SWISS_TEAMS",
  swissTeams: { teams: 4, rounds: 4, boardsPerRound: 2 },
};
const AMERICAN_WHIST_TEAMS: SelectedMovement = {
  source: "AMERICAN_WHIST_TEAMS",
  americanWhistTeams: { teams: 5, boardsPerRound: 2 },
};

describe("classifyEvent", () => {
  it("classifies a pairs game with no movement as PAIRS_BOARD", () => {
    expect(classifyEvent("PAIRS", "MP", null)).toEqual({
      format: "PAIRS_BOARD",
      scoringType: "MP",
      swissVpMode: null,
    });
  });

  it("classifies a pairs SPEC movement as PAIRS_BOARD", () => {
    expect(classifyEvent("PAIRS", "MP", SPEC).format).toBe("PAIRS_BOARD");
  });

  it("classifies a pairs MITCHELL movement as PAIRS_BOARD", () => {
    expect(classifyEvent("PAIRS", "MP", MITCHELL).format).toBe("PAIRS_BOARD");
  });

  it("classifies a Swiss Pairs MP game as SWISS_PAIRS_VP with MP mode", () => {
    expect(classifyEvent("PAIRS", "MP", SWISS)).toEqual({
      format: "SWISS_PAIRS_VP",
      scoringType: "MP",
      swissVpMode: "MP",
    });
  });

  it("classifies a Swiss Pairs IMP game as SWISS_PAIRS_VP with null mode", () => {
    // IMP (head-to-head) is a teams scoring type, not a Swiss Pairs VP mode.
    // Swiss Pairs are scored by MP or Cross-IMP only, so there is no VP mode
    // and the leaderboard falls back to the board-pooled overall.
    expect(classifyEvent("PAIRS", "IMP", SWISS)).toEqual({
      format: "SWISS_PAIRS_VP",
      scoringType: "IMP",
      swissVpMode: null,
    });
  });

  it("classifies a Swiss Pairs XIMP game as SWISS_PAIRS_VP with XIMP mode", () => {
    expect(classifyEvent("PAIRS", "XIMP", SWISS)).toEqual({
      format: "SWISS_PAIRS_VP",
      scoringType: "XIMP",
      swissVpMode: "XIMP",
    });
  });

  it("classifies a Teams + Swiss Teams IMP_VP game as TEAMS_VP with null mode", () => {
    expect(classifyEvent("TEAMS", "IMP_VP", SWISS_TEAMS)).toEqual({
      format: "TEAMS_VP",
      scoringType: "IMP_VP",
      swissVpMode: null,
    });
  });

  it("classifies a Teams + American Whist IMP_VP game as TEAMS_VP with null mode", () => {
    expect(classifyEvent("TEAMS", "IMP_VP", AMERICAN_WHIST_TEAMS)).toEqual({
      format: "TEAMS_VP",
      scoringType: "IMP_VP",
      swissVpMode: null,
    });
  });

  it("classifies a Teams + Swiss Teams IMP game as TEAMS_IMP_AGG (aggregate IMPs)", () => {
    expect(classifyEvent("TEAMS", "IMP", SWISS_TEAMS)).toEqual({
      format: "TEAMS_IMP_AGG",
      scoringType: "IMP",
      swissVpMode: null,
    });
  });

  it("classifies a Teams + American Whist IMP game as TEAMS_IMP_AGG", () => {
    expect(classifyEvent("TEAMS", "IMP", AMERICAN_WHIST_TEAMS).format).toBe(
      "TEAMS_IMP_AGG",
    );
  });

  it("classifies a Teams + Swiss Teams BAM game as TEAMS_BAM", () => {
    expect(classifyEvent("TEAMS", "BAM", SWISS_TEAMS)).toEqual({
      format: "TEAMS_BAM",
      scoringType: "BAM",
      swissVpMode: null,
    });
  });

  it("classifies a Teams + American Whist BAM game as TEAMS_BAM", () => {
    expect(classifyEvent("TEAMS", "BAM", AMERICAN_WHIST_TEAMS).format).toBe(
      "TEAMS_BAM",
    );
  });

  it("defaults a Teams teams-movement game to TEAMS_VP for IMP_VP or an unmapped scoring", () => {
    expect(classifyEvent("TEAMS", "IMP_VP", SWISS_TEAMS).format).toBe(
      "TEAMS_VP",
    );
    expect(classifyEvent("TEAMS", "MP", SWISS_TEAMS).format).toBe("TEAMS_VP");
  });

  it("classifies a Teams + Swiss Teams PAB game as TEAMS_PAB", () => {
    expect(classifyEvent("TEAMS", "PAB", SWISS_TEAMS)).toEqual({
      format: "TEAMS_PAB",
      scoringType: "PAB",
      swissVpMode: null,
    });
  });

  it("classifies a Teams + American Whist PAB game as TEAMS_PAB", () => {
    expect(classifyEvent("TEAMS", "PAB", AMERICAN_WHIST_TEAMS).format).toBe(
      "TEAMS_PAB",
    );
  });

  it("does not make a PAB PAIRS game a teams format", () => {
    expect(classifyEvent("PAIRS", "PAB", MITCHELL).format).toBe("PAIRS_BOARD");
  });

  it("does not make a BAM PAIRS game a teams format", () => {
    // BAM only means Board-a-Match for a teams movement; a pairs game with a
    // stray BAM scoring type is still board-scored.
    expect(classifyEvent("PAIRS", "BAM", MITCHELL).format).toBe("PAIRS_BOARD");
  });

  it("treats an American Whist teams movement in a PAIRS game as PAIRS_BOARD", () => {
    // The teams format needs the TEAMS game type as well as a teams movement.
    expect(classifyEvent("PAIRS", "IMP", AMERICAN_WHIST_TEAMS).format).toBe(
      "PAIRS_BOARD",
    );
  });

  it("classifies a TEAMS game whose movement is not a teams movement as PAIRS_BOARD", () => {
    // Edge case: the TEAMS game type alone does not imply the teams format —
    // the movement must also be Swiss Teams.
    expect(classifyEvent("TEAMS", "IMP", SPEC).format).toBe("PAIRS_BOARD");
    expect(classifyEvent("TEAMS", "IMP", null).format).toBe("PAIRS_BOARD");
  });

  it("leaves swissVpMode null for PAIRS_BOARD regardless of scoring type", () => {
    for (const scoring of ["MP", "IMP", "XIMP"] as const) {
      expect(classifyEvent("PAIRS", scoring, SPEC).swissVpMode).toBeNull();
    }
  });

  it("leaves swissVpMode null for TEAMS_VP regardless of scoring type", () => {
    for (const scoring of ["MP", "IMP", "XIMP"] as const) {
      expect(
        classifyEvent("TEAMS", scoring, SWISS_TEAMS).swissVpMode,
      ).toBeNull();
    }
  });
});

describe("isTwoWinnerPairs", () => {
  it("is true for a standard Mitchell pairs game (no arrow switch)", () => {
    expect(isTwoWinnerPairs("PAIRS", MITCHELL)).toBe(true);
  });

  it("is true for a Mitchell variant with no arrow switch (e.g. skip)", () => {
    const skipMitchell: SelectedMovement = {
      source: "MITCHELL",
      mitchell: { tables: 5, rounds: 5, boardsPerRound: 2, skip: true },
    };
    expect(isTwoWinnerPairs("PAIRS", skipMitchell)).toBe(true);
  });

  it("is false for an arrow-switched Mitchell (one winner)", () => {
    const arrowSwitched: SelectedMovement = {
      source: "MITCHELL",
      mitchell: {
        tables: 4,
        rounds: 4,
        boardsPerRound: 2,
        arrowSwitchRounds: 1,
      },
    };
    expect(isTwoWinnerPairs("PAIRS", arrowSwitched)).toBe(false);
  });

  it("is false for SPEC, Swiss, and teams movements", () => {
    expect(isTwoWinnerPairs("PAIRS", SPEC)).toBe(false);
    expect(isTwoWinnerPairs("PAIRS", SWISS)).toBe(false);
    expect(isTwoWinnerPairs("TEAMS", SWISS_TEAMS)).toBe(false);
    expect(isTwoWinnerPairs("TEAMS", AMERICAN_WHIST_TEAMS)).toBe(false);
  });

  it("is false for a teams game even with a Mitchell movement", () => {
    expect(isTwoWinnerPairs("TEAMS", MITCHELL)).toBe(false);
  });

  it("is false when there is no movement selected yet", () => {
    expect(isTwoWinnerPairs("PAIRS", null)).toBe(false);
  });
});

describe("stored teams movements", () => {
  const stored: SelectedMovement = {
    source: "TEAMS_SPEC",
    specId: 1,
    boardsPerRound: 4,
  };

  it("are teams movements, scored as teams", () => {
    expect(isTeamsMovement(stored)).toBe(true);
    expect(isTeamsMovement(null)).toBe(false);
    expect(classifyEvent("TEAMS", "IMP_VP", stored).format).toBe("TEAMS_VP");
    expect(classifyEvent("TEAMS", "IMP", stored).format).toBe("TEAMS_IMP_AGG");
  });
});
describe("Circulation teams movements", () => {
  const circulation: SelectedMovement = {
    source: "CIRCULATION_TEAMS",
    circulationTeams: { boardsPerRound: 8 },
  };
  it("are teams movements, scored as teams", () => {
    expect(isTeamsMovement(circulation)).toBe(true);
    expect(classifyEvent("TEAMS", "IMP_VP", circulation).format).toBe(
      "TEAMS_VP",
    );
  });
});
describe("Thurner teams movements", () => {
  it("are teams movements", () => {
    expect(
      isTeamsMovement({
        source: "THURNER_TEAMS",
        thurnerTeams: { teams: 6, boardsPerRound: 3 },
      }),
    ).toBe(true);
  });
});
describe("Stagger teams movements", () => {
  it("are teams movements", () => {
    expect(
      isTeamsMovement({
        source: "STAGGER_TEAMS",
        staggerTeams: { teams: 6, boardsPerRound: 4 },
      }),
    ).toBe(true);
  });
});
describe("head-to-head teams movements", () => {
  it("are teams movements", () => {
    expect(
      isTeamsMovement({
        source: "HEAD_TO_HEAD_TEAMS",
        headToHeadTeams: { boardsPerRound: 12 },
      }),
    ).toBe(true);
  });
});
describe("isTeamsScoringFormat", () => {
  it("is true for the four teams formats only", () => {
    for (const format of [
      "TEAMS_VP",
      "TEAMS_IMP_AGG",
      "TEAMS_BAM",
      "TEAMS_PAB",
    ] as const) {
      expect(isTeamsScoringFormat(format)).toBe(true);
    }
    expect(isTeamsScoringFormat("PAIRS_BOARD")).toBe(false);
    expect(isTeamsScoringFormat("SWISS_PAIRS_VP")).toBe(false);
  });
});
describe("usesPairsAbsenceRules", () => {
  it("applies to a standard pairs event only", () => {
    expect(
      usesPairsAbsenceRules({ gameType: "PAIRS", eventFormat: "STANDARD" }),
    ).toBe(true);
    expect(
      usesPairsAbsenceRules({ gameType: "PAIRS", eventFormat: "SWISS" }),
    ).toBe(false);
    expect(
      usesPairsAbsenceRules({ gameType: "TEAMS", eventFormat: "STANDARD" }),
    ).toBe(false);
    expect(
      usesPairsAbsenceRules({ gameType: "TEAMS", eventFormat: "SWISS" }),
    ).toBe(false);
  });
});
