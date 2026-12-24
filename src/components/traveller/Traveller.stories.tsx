import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { Traveller } from "@/components/traveller/Traveller";
import { impBoard1 } from "@/mocks/fixtures/ximp-travellers";
import { mpBoard1, mpBoardWithAssigned } from "@/mocks/fixtures/mp-travellers";
import { scoreBoard } from "@/modules/scoring";

const meta: Meta<typeof Traveller> = {
  title: "Components/Traveller/Traveller",
  component: Traveller,
  parameters: {
    layout: "fullscreen",
  },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<typeof Traveller>;

export const PairXIMP: Story = {
  args: {
    scoredBoard: scoreBoard(impBoard1, "XIMP"),
  },
};

export const PairMP: Story = {
  args: {
    scoredBoard: scoreBoard(mpBoard1, "MP"),
  },
};

/**
 * The pair matching `highlightAssignmentId` has its traveller row highlighted.
 * In `mpBoard1`, pair "3" plays as NS, so the row showing NS "3" is emphasised.
 */
export const PairMPHighlighted: Story = {
  args: {
    scoredBoard: scoreBoard(mpBoard1, "MP"),
    highlightAssignmentId: "3",
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole("table");

    const highlightedRows =
      canvasElement.querySelectorAll<HTMLTableRowElement>("tr.bg-blue-100");
    expect(highlightedRows).toHaveLength(1);
    expect(highlightedRows[0].cells[0]).toHaveTextContent("3");

    const striped = canvasElement.querySelectorAll(
      "tbody tr.even\\:bg-gray-200",
    );
    expect(striped).toHaveLength(0);
  },
};

/**
 * A board with a director's adjusted score (60% / 40%) and a weighted score
 * beside the played results. Every row is ordered by NS %, so each assigned
 * line sits where its award falls, with a blank score and exactly the
 * percentages awarded. The table still to play is not listed.
 */
export const PairMPWithAdjustedScores: Story = {
  args: {
    scoredBoard: scoreBoard(mpBoardWithAssigned, "MP"),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    // Three played results plus the adjusted and weighted lines.
    expect(rows).toHaveLength(5);
    // Highest NS % first, down the whole table.
    const nsPercent = rows.map((r) =>
      Number(r.querySelectorAll("td")[4].textContent),
    );
    expect(nsPercent).toEqual([...nsPercent].sort((a, b) => b - a));
    // The adjusted line shows exactly what was awarded.
    const adjusted = rows.find((r) =>
      /Adj 60%\/40%/.test(r.textContent ?? ""),
    )!;
    expect(adjusted).toHaveTextContent("60.00");
    expect(adjusted).toHaveTextContent("40.00");
    expect(rows.some((r) => /Wtd/.test(r.textContent ?? ""))).toBe(true);
    expect(canvas.queryByText("11")).not.toBeInTheDocument();
  },
};

/** The same board on the Cross-IMP traveller: its columns are cross-IMPs. */
export const PairXIMPWithAdjustedScores: Story = {
  args: {
    scoredBoard: scoreBoard(mpBoardWithAssigned, "XIMP"),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("table");
    expect(
      canvas.getByRole("columnheader", { name: "NS X-IMP" }),
    ).toBeVisible();
    expect(
      canvas.getByRole("columnheader", { name: "EW X-IMP" }),
    ).toBeVisible();
    expect(canvas.getByText(/Adj/)).toBeVisible();
  },
};
