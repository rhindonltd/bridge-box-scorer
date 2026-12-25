import { Tables } from "@/model/movement";
import { MitchellMovementSpec } from "./mitchell-utils";
import { generateSkipMitchell } from "@/modules/movement-catalog/pairs/skip-mitchell/skip-mitchell";
import { generateShareAndRelayMitchell } from "@/modules/movement-catalog/pairs/share-and-relay-mitchell/share-and-relay-mitchell";
import { generateStandardMitchell } from "@/modules/movement-catalog/pairs/standard-mitchell/standard-mitchell";
import { generateBlackpool } from "@/modules/movement-catalog/pairs/blackpool/blackpool";
import { generateHesitationMitchell } from "@/modules/movement-catalog/pairs/hesitation-mitchell/hesitation-mitchell";
import { generateDoubleHesitationMitchell } from "@/modules/movement-catalog/pairs/hesitation-mitchell/double-hesitation-mitchell";
import { generateWebMitchell } from "@/modules/movement-catalog/pairs/web-mitchell/web-mitchell";
import { generateAmericanWhistMitchell } from "@/modules/movement-catalog/pairs/american-whist-mitchell/american-whist-mitchell";

/**
 * Single entry point for generating any Mitchell-family pair movement.
 *
 * The spec carries optional discriminant flags (skip, shareAndRelay, blackpool,
 * hesitation, doubleHesitation, web); at most one should be set. When none is
 * set a Standard Mitchell is produced.
 *
 * NOTE: only some of these can be chosen for a game. `mitchellSpecSchema`
 * (`src/model/selected-movement.ts`) keeps `skip`, `shareAndRelay`,
 * `hesitation`, `web` and `americanWhist`, so those reach the start flow; it
 * has no `blackpool`, `doubleHesitation`, `revengeRounds` or `modified`, so
 * Blackpool and Double Hesitation are reachable only through this function.
 * Offering them is an open decision (see "Changing this module" in the
 * movement-catalog README).
 */
/**
 * The variant discriminant flags, in the order they are checked. The first flag
 * present on the spec selects its generator; when none is present a Standard
 * Mitchell is produced. Adding a variant is one entry here (plus its generator)
 * rather than another arm in an if-chain.
 */
type VariantFlag =
  | "skip"
  | "shareAndRelay"
  | "blackpool"
  | "hesitation"
  | "doubleHesitation"
  | "web"
  | "americanWhist";

const VARIANT_GENERATORS: {
  flag: VariantFlag;
  generate: (spec: MitchellMovementSpec) => Tables;
}[] = [
  { flag: "skip", generate: (s) => generateSkipMitchell({ ...s, skip: true }) },
  {
    flag: "shareAndRelay",
    generate: (s) =>
      generateShareAndRelayMitchell({ ...s, shareAndRelay: true }),
  },
  {
    flag: "blackpool",
    generate: (s) => generateBlackpool({ ...s, blackpool: true }),
  },
  {
    flag: "hesitation",
    generate: (s) => generateHesitationMitchell({ ...s, hesitation: true }),
  },
  {
    flag: "doubleHesitation",
    generate: (s) =>
      generateDoubleHesitationMitchell({ ...s, doubleHesitation: true }),
  },
  { flag: "web", generate: (s) => generateWebMitchell({ ...s, web: true }) },
  {
    flag: "americanWhist",
    generate: (s) =>
      generateAmericanWhistMitchell({ ...s, americanWhist: true }),
  },
];

export function generateMitchell(spec: MitchellMovementSpec): Tables {
  const variant = VARIANT_GENERATORS.find(({ flag }) => spec[flag]);
  return variant ? variant.generate(spec) : generateStandardMitchell(spec);
}
