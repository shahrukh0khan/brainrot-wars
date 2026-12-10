export type Side = 0 | 1;
export type Lane = 0 | 1 | 2;
export type Faction = 'og' | 'brainrot' | 'aura';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type SoundId = 'phonk' | 'eurodance' | 'lofi';
export type FusionId = 'ultra-sigma' | 'infinite-groove' | 'enlightened-chill';
export type CharId = 'doge' | 'sigma' | 'troll' | 'cat' | 'chill' | 'npc' | 'sonion' | 'sixseven';
export type ReactionId = 'ratio' | 'cook' | 'skill';
export type CardId = CharId | ReactionId | SoundId;

export interface CardInst { uid: string; card: CardId }

/** A character standing on the board. Its uid is the uid of the card that summoned it. */
export interface Unit {
  uid: string;
  card: CharId;
  hp: number;
  maxHp: number;
  sound: SoundId | null;
  fusion: FusionId | null;
  /** Attack gained for the current round only. */
  tempAtk: number;
  stunned: boolean;
}

export interface PlayerState {
  aura: number;
  hand: CardInst[];
  deck: CardInst[];
  lanes: (Unit | null)[];
  /** Number of failed draws so far; the next one costs fatigue + 1 Aura. */
  fatigue: number;
}

export type Action =
  | { type: 'deploy'; uid: string; lane: Lane }
  | { type: 'sound'; uid: string; target: string }
  | { type: 'react'; uid: string; target: string };

export type Winner = Side | 'draw' | null;

export interface GameState {
  seed: number;
  round: number;
  clout: number;
  players: [PlayerState, PlayerState];
  winner: Winner;
  /** Fusions already triggered this match (first one gets the full cinematic). */
  seenFusions?: FusionId[];
}

/** What both players may see of a unit. Attack is already fully computed. */
export interface UnitView extends Unit { atk: number }
export interface Snapshot {
  round: number;
  clout: number;
  aura: [number, number];
  hand: [number, number];
  deck: [number, number];
  lanes: [(UnitView | null)[], (UnitView | null)[]];
}

export interface Strike {
  side: Side;
  uid: string;
  card: CharId;
  fusion: FusionId | null;
  /** null = the hit lands on the opposing player's Aura. */
  targetUid: string | null;
  damage: number;
  /** HP or Aura of the target after the hit. */
  left: number;
  lethal: boolean;
}

export type GameEvent = { snap: Snapshot } & (
  | { t: 'reveal' }
  | { t: 'deploy'; side: Side; lane: Lane; uid: string; card: CharId; homeLane: boolean }
  | { t: 'sound'; side: Side; lane: Lane; uid: string; sound: SoundId; replaced: SoundId | null }
  | { t: 'fusion'; side: Side; lane: Lane; uid: string; fusion: FusionId; first: boolean }
  | { t: 'reaction'; side: Side; card: ReactionId; targetSide: Side; lane: Lane; uid: string; result: 'hit' | 'immune'; amount: number }
  | { t: 'fizzle'; side: Side; card: CardId }
  | { t: 'combat'; lane: Lane; volleys: Strike[][]; stunned: Side[] }
  | { t: 'defeat'; side: Side; lane: Lane; uid: string; card: CharId }
  | { t: 'heal'; side: Side; lane: Lane; uid: string; amount: number }
  | { t: 'healAura'; side: Side; lane: Lane; uid: string; amount: number }
  | { t: 'draw'; side: Side; card: CardInst | null; reason: 'round' | 'troll' }
  | { t: 'handFull'; side: Side }
  | { t: 'fatigue'; side: Side; amount: number }
  | { t: 'round'; round: number }
  | { t: 'end'; winner: Side | 'draw'; reason: 'aura' | 'rounds' }
);
export type EventOf<T extends GameEvent['t']> = Extract<GameEvent, { t: T }>;
