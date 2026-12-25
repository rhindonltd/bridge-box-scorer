"use client";

import { useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/client/fetcher";
import { swrKeys } from "@/swr/swr-keys";
import { isSelectableEventDate, localDateOnly } from "@/model/event-date";
import {
  type EventTypeChoice,
  type PairsScoring,
  type TeamsScoring,
  EVENT_TYPE_MAP,
  scoringTypeFor,
} from "@/model/event-type-choice";
import type { GameFormat, GameType, ScoringType } from "@/model/game-types";
import type { BridgewebsEventsResponse } from "@/app/api/games/bridgewebs/events/route";

/** What a game's details start as. Anything left out takes the new-game default. */
export type GameDetailsInitial = Partial<{
  eventDate: string;
  eventName: string;
  director: string;
  eventType: EventTypeChoice;
  pairsScoring: PairsScoring;
  teamsScoring: TeamsScoring;
  leadCardRequired: boolean;
  handEntryEnabled: boolean;
  bridgewebsEventId: string;
}>;

/** The details to save, resolved from the form's fields. */
type GameDetails = {
  eventDate: string;
  eventName: string;
  director: string;
  gameType: GameType;
  eventFormat: GameFormat;
  scoringType: ScoringType;
  leadCardRequired: boolean;
  handEntryEnabled: boolean;
  bridgewebsEventId: string | null;
};

/**
 * The state and rules of the Game Details form, shared by creating a game and
 * editing one, so the two cannot drift apart. The caller supplies the starting
 * values, renders {@link GameDetailsForm} with the result, and on submit calls
 * `validate()` and saves `details`.
 *
 * The rules:
 *  - A game needs a real event date no earlier than today, an event name and a
 *    director. `validate()` reports whether they are all present; the first
 *    time it fails the empty fields are highlighted in red.
 *  - The BridgeWebs events offered are those of the chosen date, fetched again
 *    whenever the date changes. A BridgeWebs event belongs to its day, so
 *    changing the date drops the chosen event, and the event name that was
 *    copied from it. A name the director typed is left alone.
 */
export function useGameDetailsForm(initial: GameDetailsInitial = {}) {
  // Games are nearly always for today, so that is the default. Earlier days are
  // not offered: a game can only be played on its event day.
  const [today] = useState(() => localDateOnly(new Date()));
  const [eventDate, setEventDate] = useState(initial.eventDate ?? today);
  const [eventName, setEventName] = useState(initial.eventName ?? "");
  const [director, setDirector] = useState(initial.director ?? "");
  // The four event types the director picks from. Each maps to a
  // (gameType, eventFormat) pair: Swiss Pairs is a PAIRS game in the SWISS
  // format, and so on.
  const [eventType, setEventType] = useState<EventTypeChoice>(
    initial.eventType ?? "PAIRS",
  );
  // The scoring choice for each family; only the one matching the event type
  // applies, and Swiss Teams has no choice (it is always IMP Victory Points).
  const [pairsScoring, setPairsScoring] = useState<PairsScoring>(
    initial.pairsScoring ?? "MP",
  );
  const [teamsScoring, setTeamsScoring] = useState<TeamsScoring>(
    initial.teamsScoring ?? "IMP",
  );
  const [leadCardRequired, setLeadCardRequired] = useState(
    initial.leadCardRequired ?? true,
  );
  const [handEntryEnabled, setHandEntryEnabled] = useState(
    initial.handEntryEnabled ?? false,
  );
  const [bridgewebsEventId, setBridgewebsEventId] = useState(
    initial.bridgewebsEventId ?? "",
  );
  // Whether the Event Name is chosen from the BridgeWebs events instead of
  // typed. Only takes effect while a picker is available, so it can stay on
  // harmlessly while the picker is briefly unavailable (e.g. mid date change).
  const [useBridgewebsEvent, setUseBridgewebsEvent] = useState(
    Boolean(initial.bridgewebsEventId),
  );
  // Set once `validate()` has failed. Drives the red highlight on the fields
  // still missing, in place of a standing instruction.
  const [showErrors, setShowErrors] = useState(false);

  const eventDateValid = isSelectableEventDate(eventDate, today);
  const eventNameValid = eventName.trim().length > 0;
  const directorValid = director.trim().length > 0;
  const complete = eventDateValid && eventNameValid && directorValid;

  // BridgeWebs events for the chosen date. Only offered when the box has
  // BridgeWebs credentials and there are events for the day; a failed fetch
  // degrades to the plain text field. Nothing is fetched while the date is
  // blank or invalid.
  const { data: bridgewebs } = useSWR<BridgewebsEventsResponse>(
    eventDateValid ? swrKeys.bridgewebsEvents(eventDate) : null,
    fetcher,
  );
  const bridgewebsEvents = bridgewebs?.events ?? [];
  const eventPickerAvailable =
    (bridgewebs?.configured ?? false) && bridgewebsEvents.length > 0;
  // Derived rather than stored, so an unavailable picker falls back to the
  // text field with no effect needed.
  const showEventPicker = eventPickerAvailable && useBridgewebsEvent;
  // While the picker shows, an event that is not in the day's list (it was
  // removed from the calendar) counts as no choice, rather than silently
  // keeping an event the director cannot see.
  const selectedBridgewebsEventId = bridgewebsEvents.some(
    (e) => e.id === bridgewebsEventId,
  )
    ? bridgewebsEventId
    : "";

  function changeEventDate(date: string) {
    setEventDate(date);
    // The chosen BridgeWebs event is from the old day's calendar: drop it, and
    // the name that was copied from it, so the director picks again from the new
    // day's events (or types a name).
    if (bridgewebsEventId) {
      setBridgewebsEventId("");
      setEventName("");
    }
  }

  function selectBridgewebsEvent(id: string) {
    setBridgewebsEventId(id);
    const selected = bridgewebsEvents.find((e) => e.id === id);
    // Copy the event's title into the name; picking "none" clears the id but
    // leaves the name as it is.
    if (selected) {
      setEventName(selected.title);
    }
  }

  function changeUseBridgewebsEvent(use: boolean) {
    setUseBridgewebsEvent(use);
    // Back to a typed name: the game no longer maps to a BridgeWebs event.
    if (!use) {
      setBridgewebsEventId("");
    }
  }

  const { gameType, eventFormat } = EVENT_TYPE_MAP[eventType];
  const details: GameDetails = {
    eventDate,
    eventName: eventName.trim(),
    director: director.trim(),
    gameType,
    eventFormat,
    scoringType: scoringTypeFor(eventType, pairsScoring, teamsScoring),
    leadCardRequired,
    handEntryEnabled,
    bridgewebsEventId: showEventPicker
      ? selectedBridgewebsEventId || null
      : bridgewebsEventId || null,
  };

  /** Whether the details can be saved; if not, highlights what is missing. */
  function validate(): boolean {
    if (!complete) setShowErrors(true);
    return complete;
  }

  return {
    today,
    eventDate,
    changeEventDate,
    eventDateValid,
    eventName,
    setEventName,
    eventNameValid,
    director,
    setDirector,
    directorValid,
    eventType,
    setEventType,
    pairsScoring,
    setPairsScoring,
    teamsScoring,
    setTeamsScoring,
    leadCardRequired,
    setLeadCardRequired,
    handEntryEnabled,
    setHandEntryEnabled,
    bridgewebsEvents,
    eventPickerAvailable,
    useBridgewebsEvent,
    changeUseBridgewebsEvent,
    showEventPicker,
    selectedBridgewebsEventId,
    selectBridgewebsEvent,
    showErrors,
    validate,
    details,
  };
}

export type GameDetailsFormState = ReturnType<typeof useGameDetailsForm>;
