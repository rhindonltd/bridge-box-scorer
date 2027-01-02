import { CircleCheck, Hourglass, type LucideIcon } from "lucide-react";
import { formatClock } from "@/lib/format-clock";
import { TeaCupIcon } from "@/app/game/[gameId]/display/timer/TeaCupIcon";

type TimerDisplayProps = {
  title: string;
  remaining: number;
  phase: "play" | "move" | "break" | "awaitingDraw" | "finished" | null;
  isRunning: boolean;
  /** When the session should end; null when it can't be known (awaiting a Swiss draw). */
  projectedEndDate: Date | null;
  /** During a break: when the next round's play starts. */
  nextRoundStartDate?: Date | null;
  /** Seconds before end of play at which the "last minute" warning shows. */
  warningSeconds?: number;
};

/**
 * Shown in place of the clock when there is no countdown: a large icon and a
 * message, readable from across the room, as the tea cup is for a break.
 */
function PhasePanel({
  Icon,
  iconClass,
  message,
  children,
}: {
  Icon: LucideIcon;
  iconClass: string;
  message: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-8 px-8 text-center"
    >
      <Icon
        aria-hidden="true"
        strokeWidth={1.5}
        className={`h-[28vh] w-[28vh] ${iconClass}`}
      />
      <div className="text-5xl font-semibold">{message}</div>
      {children}
    </div>
  );
}

/** A Swiss round waiting for its draw: bouncing dots say "in progress". */
function AwaitingDrawPanel() {
  return (
    <PhasePanel
      Icon={Hourglass}
      iconClass="text-violet-300"
      message="The director is drawing the next round"
    >
      <div aria-hidden="true" className="flex gap-4">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            style={{ animationDelay: `${delay}ms` }}
            className="h-4 w-4 rounded-full bg-violet-300 motion-safe:animate-bounce"
          />
        ))}
      </div>
    </PhasePanel>
  );
}

/** The last round's play is over. */
function SessionCompletePanel() {
  return (
    <PhasePanel
      Icon={CircleCheck}
      iconClass="text-emerald-400"
      message="Session complete"
    />
  );
}

/**
 * The title (with the tea cup beside it in a break) and the line beneath it.
 * The tea cup sits beside the title rather than above it to keep the header
 * short enough for a full-size clock centred on the screen.
 */
function TimerHeader({
  title,
  isBreak,
  subtitle,
}: {
  title: string;
  isBreak: boolean;
  subtitle: string | null | undefined;
}) {
  return (
    <div className="flex flex-col items-center self-start px-8 pt-10 text-center">
      {title && (
        <div className="flex items-center gap-4 text-6xl font-bold">
          {isBreak && (
            <span className="text-amber-400">
              <TeaCupIcon className="h-16 w-16" />
            </span>
          )}
          {title}
        </div>
      )}
      {subtitle && <div className="mt-4 text-3xl opacity-80">{subtitle}</div>}
    </div>
  );
}

/**
 * The clock's size: 30% of the screen's width, but never taller than the
 * screen less the space kept clear above and below it (the header's or the
 * footer's height, whichever is larger), so it can sit in the middle. A break
 * header is taller than the footer; every other one fits within the footer's
 * 8rem. Tailwind needs whole class names, hence two strings.
 */
const CLOCK_SIZE = {
  break: "text-[length:min(30vw,calc(100vh_-_20rem))]",
  other: "text-[length:min(30vw,calc(100vh_-_16rem))]",
};

export function DisplayTimerPage({
  title,
  remaining,
  phase,
  isRunning,
  projectedEndDate,
  nextRoundStartDate,
  warningSeconds = 60,
}: TimerDisplayProps) {
  const isLastMinute =
    remaining > 0 && remaining < warningSeconds && phase === "play";

  const isMoving = phase === "move";
  const isBreak = phase === "break";
  const isFinished = phase === "finished";
  const isAwaitingDraw = phase === "awaitingDraw";

  const textClass = isMoving ? "text-cyan-400" : "text-white";

  const timerClass = isLastMinute
    ? "text-red-500 animate-pulse"
    : isBreak
      ? "text-amber-100"
      : textClass;

  const clockTime = (date: Date) =>
    date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  // Three rows: header, clock, footer. The outer two share the height the
  // clock leaves, equally, so the clock (or the panel that replaces it) sits
  // in the middle of the screen. Grid rows never overlap, and a header taller
  // than its share pushes the clock down rather than running into it.
  return (
    <div
      className={`fixed inset-0 grid grid-rows-[1fr_auto_1fr] bg-black ${textClass}`}
    >
      <TimerHeader
        title={title}
        isBreak={isBreak}
        subtitle={
          isBreak && nextRoundStartDate
            ? `Next round starts at ${clockTime(nextRoundStartDate)}`
            : null
        }
      />
      <div className="flex items-center justify-center">
        {/* A finished session and a Swiss between-rounds wait have no
            countdown, so they show a message instead. */}
        {isFinished ? (
          <SessionCompletePanel />
        ) : isAwaitingDraw ? (
          <AwaitingDrawPanel />
        ) : (
          <div
            role="timer"
            className={`${isBreak ? CLOCK_SIZE.break : CLOCK_SIZE.other} leading-none font-bold tabular-nums ${timerClass}`}
          >
            {formatClock(remaining)}
          </div>
        )}
      </div>
      {/* A fixed-height footer, so pausing never resizes the clock. */}
      <div className="flex h-32 flex-col items-center justify-end gap-3 self-end pb-8">
        {/* Paused — not shown while awaiting a draw (it is a deliberate wait,
            not a paused clock). */}
        {!isRunning && phase !== "finished" && !isAwaitingDraw && (
          <div className="text-3xl text-yellow-400">PAUSED</div>
        )}
        {/* Projected end — meaningless mid-Swiss (the next round starts on
            the director's draw), so omit it while awaiting a draw. */}
        {!isFinished && !isAwaitingDraw && projectedEndDate && (
          <div className="text-2xl opacity-70">
            Projected end: {clockTime(projectedEndDate)}
          </div>
        )}
      </div>
    </div>
  );
}
