import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, mocked } from "storybook/test";
import { http, HttpResponse } from "msw/http";
import { delay } from "msw/utils/delay";
import { SWRConfig } from "swr";
import { ReviewMismatchesPage } from "@/app/game/[gameId]/manage/mismatches/ReviewMismatchesPage";
import { emitWithAck } from "@/lib/client/socket";
import type { SectionMismatchCandidate } from "@/modules/swiss";
import { withGame } from "@storybook/decorators/GameDecorator";
import { mockGame } from "@/mocks/fixtures/game";
import { swrKeys } from "@/swr/swr-keys";

const GAME_ID = mockGame.gameId;

function section(letter: string, label = letter) {
  return {
    section: letter,
    label,
    tables: 4,
    ordinal: letter.charCodeAt(0) - 65,
    selectedMovement: null,
  };
}

/** Pair 5 met pair 6, but the corrected draw gives the stronger pair 7. */
const pairCandidate: SectionMismatchCandidate = {
  section: "A",
  participantKind: "PAIR",
  roundNumber: 3,
  tableNumber: 2,
  boardNumber: 9,
  side: "NS",
  mismatchedId: 5,
  actualOpponent: 6,
  actualOpponentVp: 20,
  correctOpponent: 7,
  correctOpponentVp: 30,
  direction: "HIGHER",
} as SectionMismatchCandidate;

/** Team 8 in section B met a team 9 VP weaker than its corrected opponent. */
const teamCandidate: SectionMismatchCandidate = {
  ...pairCandidate,
  section: "B",
  participantKind: "TEAM",
  mismatchedId: 8,
  actualOpponent: 3,
  actualOpponentVp: 31,
  correctOpponent: 4,
  correctOpponentVp: 22,
  direction: "LOWER",
  boardNumber: 10,
} as SectionMismatchCandidate;

/** The game's sections, and each section's mismatch candidates. */
function handlers(
  sections: ReturnType<typeof section>[],
  bySection: Record<string, SectionMismatchCandidate[]>,
) {
  return [
    http.get(swrKeys.sections(GAME_ID), () =>
      HttpResponse.json({ success: true, result: { sections } }),
    ),
    http.get(`/api/games/${GAME_ID}/mismatch-candidates`, ({ request }) => {
      const letter = new URL(request.url).searchParams.get("section")!;
      return HttpResponse.json({
        success: true,
        result: { candidates: bySection[letter] ?? [] },
      });
    }),
  ];
}

const meta: Meta<typeof ReviewMismatchesPage> = {
  component: ReviewMismatchesPage,
  decorators: [
    // A fresh SWR cache per story, so one story's data never shows in the next.
    (Story) => (
      <SWRConfig value={{ provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
    withGame(mockGame),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/game/${GAME_ID}/manage/mismatches` },
    },
  },
  tags: ["autodocs"],
  args: { gameId: GAME_ID },
};
export default meta;
type Story = StoryObj<typeof ReviewMismatchesPage>;

/**
 * A pair in section A and a team in section B are flagged. The director
 * dismisses one and applies a ruling to the other; each card leaves the list.
 */
export const Candidates: Story = {
  beforeEach({ msw }) {
    msw.use(
      ...handlers([section("A", "Red"), section("B", "Blue")], {
        A: [pairCandidate],
        B: [teamCandidate],
      }),
    );
    mocked(emitWithAck).mockResolvedValue(undefined);
  },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByText("Red, round 3, table 2"),
    ).toBeVisible();
    await expect(canvas.getByText("Blue, round 3, table 2")).toBeVisible();

    // Section B's team could legitimately have met several teams.
    const [, dismissTeam] = canvas.getAllByRole("button", {
      name: "Not a mismatch",
    });
    await userEvent.click(dismissTeam);
    await expect(canvas.queryByText("Blue, round 3, table 2")).toBeNull();

    // Section A's pair caused its own mismatch.
    await userEvent.click(
      canvas.getByRole("button", { name: "Apply — their own fault" }),
    );
    await expect(
      await canvas.findByText(/No mismatches to review/),
    ).toBeVisible();
    await expect(emitWithAck).toHaveBeenCalledWith(
      "traveller:markMismatch",
      expect.objectContaining({
        section: "A",
        roundNumber: 3,
        tableNumber: 2,
        boardNumber: 9,
        fault: "OWN",
      }),
    );
  },
};

/** Applying the ruling failed: the card stays, with the reason above it. */
export const ApplyFailed: Story = {
  beforeEach({ msw }) {
    msw.use(...handlers([section("A")], { A: [pairCandidate] }));
    mocked(emitWithAck).mockRejectedValue(new Error("Game not found"));
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Apply — not their fault" }),
    );
    await expect(await canvas.findByText("Game not found")).toBeVisible();
    await expect(canvas.getByText("A, round 3, table 2")).toBeVisible();
  },
};

/** No pair or team was flagged. */
export const NoMismatches: Story = {
  beforeEach({ msw }) {
    msw.use(...handlers([section("A")], {}));
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/No mismatches to review/),
    ).toBeVisible();
  },
};

/** The candidates could not be loaded. */
export const LoadFailed: Story = {
  beforeEach({ msw }) {
    msw.use(
      handlers([section("A")], {})[0],
      http.get(`/api/games/${GAME_ID}/mismatch-candidates`, () =>
        HttpResponse.json(
          { success: false, error: "Failed to load mismatch candidates" },
          { status: 500 },
        ),
      ),
    );
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Failed to load mismatch candidates"),
    ).toBeVisible();
  },
};

/** Waiting for the sections and candidates. */
export const Loading: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get(swrKeys.sections(GAME_ID), async () => {
        await delay("infinite");
        return HttpResponse.json({ success: true, result: { sections: [] } });
      }),
    );
  },
};
