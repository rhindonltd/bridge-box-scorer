"use client";

import { useState, type ReactNode } from "react";
import { ContractSuit, Doubling, Level, Levels } from "@/model/contract";
import { Direction, SuitMap } from "@/model/common";
import { PlayedContractCode, parsePlayedContract } from "@/model/result";
import { buildPlayedContractCode } from "@/model/build-played-contract-code";
import { StepSuit } from "./StepSuit";
import { StepDeclarer } from "./StepDeclarer";
import { StepResult } from "./StepResult";
import { clampWeight, weightTotals } from "./weighted-score";

/** A completed weighted component: a contract and its weight. */
type Component = {
  contract: PlayedContractCode;
  weight: number;
};

type Props = {
  onSubmit: (components: Component[]) => void;
};

type Phase =
  | { step: "list" }
  | { step: "level" }
  | { step: "suit"; level: Level }
  | { step: "declarer"; level: Level; suit: ContractSuit }
  | {
      step: "result";
      level: Level;
      suit: ContractSuit;
      declarer: Direction;
      dbl: Doubling;
    }
  | { step: "weight"; contract: PlayedContractCode };

/**
 * Director step for entering a weighted assigned score (Law 12C1c). The
 * director builds N components, each a real contract result + a percentage
 * weight. Weights must sum to 100.
 *
 * Each component is entered as level → suit → declarer → result → weight,
 * then the list shows the components so far.
 */
export function StepWeightedScore({ onSubmit }: Props) {
  const [components, setComponents] = useState<Component[]>([]);
  const [phase, setPhase] = useState<Phase>({ step: "list" });
  const [weight, setWeight] = useState(100);

  const { total: totalWeight, remaining } = weightTotals(
    components.map((c) => c.weight),
  );
  const componentNumber = components.length + 1;

  function handleBack() {
    switch (phase.step) {
      /* v8 ignore next 2 -- unreachable: the list phase renders no Back button, so handleBack is never invoked there */
      case "list":
        return; // caller handles outer back via the wizard shell
      case "level":
        setPhase({ step: "list" });
        return;
      case "suit":
        setPhase({ step: "level" });
        return;
      case "declarer":
        setPhase({ step: "suit", level: phase.level });
        return;
      case "result":
        setPhase({ step: "declarer", level: phase.level, suit: phase.suit });
        return;
      case "weight":
        setPhase({ step: "level" }); // restart the contract entry
        return;
    }
  }

  switch (phase.step) {
    case "level":
      return (
        <ComponentStep
          number={componentNumber}
          title="Level"
          onBack={handleBack}
        >
          <div className="flex-1 grid grid-cols-2 gap-3 p-4 min-h-0 auto-rows-fr">
            {Levels.map((level) => (
              <button
                key={level}
                type="button"
                className="rounded-xl text-center border-2 border-gray-200 bg-white hover:bg-gray-50 active:scale-[0.98] transition text-2xl font-bold text-gray-900 flex items-center justify-center"
                onClick={() => setPhase({ step: "suit", level })}
              >
                {level}
              </button>
            ))}
          </div>
        </ComponentStep>
      );

    case "suit":
      return (
        <ComponentStep
          number={componentNumber}
          title="Suit"
          onBack={handleBack}
        >
          <StepSuit
            level={phase.level}
            onSuitSelected={(suit) =>
              setPhase({ step: "declarer", level: phase.level, suit })
            }
          />
        </ComponentStep>
      );

    case "declarer":
      return (
        <ComponentStep
          number={componentNumber}
          title="Declarer"
          onBack={handleBack}
        >
          <StepDeclarer
            level={phase.level}
            suit={phase.suit}
            onDeclarerSelected={(declarer, dbl) =>
              setPhase({
                step: "result",
                level: phase.level,
                suit: phase.suit,
                declarer,
                dbl,
              })
            }
          />
        </ComponentStep>
      );

    case "result":
      return (
        <ComponentStep
          number={componentNumber}
          title="Result"
          onBack={handleBack}
        >
          <StepResult
            level={phase.level}
            onResultComplete={(mode, value) =>
              setPhase({
                step: "weight",
                contract: buildPlayedContractCode(
                  phase.level,
                  phase.suit,
                  phase.dbl,
                  phase.declarer,
                  mode === "down" ? -value : value,
                ),
              })
            }
          />
        </ComponentStep>
      );

    case "weight":
      return (
        <WeightEntry
          number={componentNumber}
          contract={phase.contract}
          weight={weight}
          maxWeight={remaining}
          onWeightChange={setWeight}
          onBack={handleBack}
          onConfirm={() => {
            setComponents((prev) => [
              ...prev,
              {
                contract: phase.contract,
                weight: clampWeight(weight, remaining),
              },
            ]);
            setPhase({ step: "list" });
          }}
        />
      );

    case "list":
      return (
        <ComponentList
          components={components}
          totalWeight={totalWeight}
          remaining={remaining}
          onRemove={(index) =>
            setComponents((prev) => prev.filter((_, i) => i !== index))
          }
          onAdd={() => {
            setWeight(remaining);
            setPhase({ step: "level" });
          }}
          onSubmit={() => onSubmit(components)}
        />
      );
  }
}

/** The "← Back" link that steps back one stage of the current component. */
function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="text-blue-600 font-semibold text-sm"
    >
      ← Back
    </button>
  );
}

/** One stage of entering a component's contract: a Back link and its title. */
function ComponentStep({
  number,
  title,
  onBack,
  children,
}: {
  number: number;
  title: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-4 pt-3 pb-1 flex items-center gap-2">
        <BackButton onBack={onBack} />
        <span className="text-sm text-gray-500 ml-auto">
          Component {number} — {title}
        </span>
      </div>
      {children}
    </div>
  );
}

/** The component's weight, up to what is left of the 100%. */
function WeightEntry({
  number,
  contract,
  weight,
  maxWeight,
  onWeightChange,
  onBack,
  onConfirm,
}: {
  number: number;
  contract: PlayedContractCode;
  weight: number;
  maxWeight: number;
  onWeightChange: (weight: number) => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="flex-1 flex flex-col p-4 min-h-0">
      <div className="shrink-0 flex items-center gap-2 mb-4">
        <BackButton onBack={onBack} />
        <span className="text-sm text-gray-500 ml-auto">
          Component {number} — Weight
        </span>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-4">
        <p className="text-xl font-bold text-gray-800">
          <ContractLabel contract={contract} />
        </p>
        <p className="text-sm text-gray-500">
          Enter percentage weight (remaining: {maxWeight}%)
        </p>
        <input
          type="number"
          min={0.01}
          max={maxWeight}
          step={0.01}
          value={weight}
          onChange={(e) => onWeightChange(Number(e.target.value))}
          className="w-24 text-center text-2xl font-bold border-2 border-gray-300 rounded-lg py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          aria-label="Weight percentage"
        />
        <button
          type="button"
          disabled={weight <= 0 || weight > maxWeight}
          onClick={onConfirm}
          className="w-full max-w-xs bg-blue-600 text-white py-3 text-lg font-bold rounded-xl disabled:opacity-40"
        >
          Add Component
        </button>
      </div>
    </div>
  );
}

/** The components entered so far, their total, and Add / Submit. */
function ComponentList({
  components,
  totalWeight,
  remaining,
  onRemove,
  onAdd,
  onSubmit,
}: {
  components: Component[];
  totalWeight: number;
  remaining: number;
  onRemove: (index: number) => void;
  onAdd: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="flex-1 flex flex-col p-4 min-h-0">
      <h2 className="text-lg font-bold text-gray-800 text-center mb-4">
        Weighted Score
      </h2>

      {components.length === 0 ? (
        <p className="text-sm text-gray-500 text-center mb-4">
          Add one or more contract components with weights that sum to 100%.
        </p>
      ) : (
        <div className="flex flex-col gap-2 mb-4">
          {components.map((c, i) => (
            <div
              key={i}
              className="flex items-center justify-between py-2 px-3 rounded-lg bg-gray-50 border border-gray-200"
            >
              <span className="font-semibold text-gray-800">
                {c.weight}% <ContractLabel contract={c.contract} />
              </span>
              <button
                type="button"
                onClick={() => onRemove(i)}
                className="text-red-500 hover:text-red-700 font-bold text-lg px-2"
                aria-label={`Remove component ${i + 1}`}
              >
                ✕
              </button>
            </div>
          ))}
          <div className="text-sm text-gray-500 text-center">
            Total: {totalWeight}%{" "}
            {remaining > 0 && (
              <span className="text-amber-700">({remaining}% remaining)</span>
            )}
          </div>
        </div>
      )}

      {remaining > 0 && (
        <button
          type="button"
          onClick={onAdd}
          className="w-full py-3 rounded-xl text-center border-2 border-blue-300 bg-blue-50 hover:bg-blue-100 active:scale-[0.98] transition text-base font-semibold text-blue-800 mb-3"
        >
          + Add Component
        </button>
      )}

      <div className="mt-auto pt-4">
        <button
          type="button"
          disabled={totalWeight !== 100}
          onClick={onSubmit}
          className="w-full bg-green-700 text-white py-3 text-lg font-bold rounded-xl disabled:opacity-40"
        >
          Submit
        </button>
      </div>
    </div>
  );
}

/** Display a PlayedContractCode with suit symbols. */
function ContractLabel({ contract }: { contract: PlayedContractCode }) {
  const parsed = parsePlayedContract(contract);
  const suitColor =
    parsed.suit === "H" || parsed.suit === "D" ? "text-red-600" : "";
  const suitDisplay =
    parsed.suit === "NT" ? "NT" : SuitMap[parsed.suit as keyof typeof SuitMap];

  return (
    <span>
      {parsed.level}
      <span className={suitColor}>{suitDisplay}</span>
      {parsed.doubling}
      {parsed.declarer}
      {parsed.result}
    </span>
  );
}
