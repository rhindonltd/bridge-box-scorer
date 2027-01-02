import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { ContractWizard } from "@/app/game/[gameId]/play/[initialSeat]/ContractWizard";
import { GameContext } from "@/context/GameContext";
import { AssignmentContext } from "@/context/AssignmentContext";
import { KeyedMutator } from "swr";
import type { BridgeGame } from "@/db/game-index/schema";
import { mockGame } from "@/mocks/fixtures/game";
import { storyPlayHeader } from "@storybook/decorators/PlayHeaderDecorator";

const mockAssignment = {
  type: "PAIR" as const,
  id: "3",
};

const mockMutateGame: KeyedMutator<BridgeGame | null> = async () => {
  return undefined;
};

const meta: Meta<typeof ContractWizard> = {
  title: "App/Play/Game/Assignment/ContractWizard",
  component: ContractWizard,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
  },
  tags: ["autodocs"],
  args: {
    round: 2,
    table: 3,
    roundBoards: [7, 8, 9],
    playedBoards: [],
    leadCardRequired: false,
    onComplete: fn(),
    headerRight: storyPlayHeader(),
  },
  decorators: [
    (Story) => (
      <GameContext.Provider
        value={{
          game: mockGame as any,
          isLoading: false,
          mutateGame: mockMutateGame,
        }}
      >
        <AssignmentContext.Provider
          value={{ assignment: mockAssignment, pair: null, isLoading: false }}
        >
          <div style={{ height: "100dvh" }} className="flex flex-col">
            <Story />
          </div>
        </AssignmentContext.Provider>
      </GameContext.Provider>
    ),
  ],
};

export default meta;

type Story = StoryObj<typeof ContractWizard>;

export const Default: Story = {};

export const WithLeadRequired: Story = {
  args: {
    leadCardRequired: true,
  },
};

export const SingleBoard: Story = {
  args: {
    roundBoards: [1],
  },
};

export const WithPlayedBoards: Story = {
  args: {
    playedBoards: [7],
  },
};
