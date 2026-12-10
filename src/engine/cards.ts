import type { CardId, CharId, Faction, FusionId, Lane, Rarity, ReactionId, SoundId } from './types.ts';

interface Base { id: CardId; name: string; cost: number; rarity: Rarity; text: string; flavor: string }
export interface CharDef extends Base {
  kind: 'character'; id: CharId; faction: Faction; atk: number; hp: number;
  immune?: boolean; armor?: number; allyBoost?: Faction; drawOnDeath?: boolean;
  soundBonus?: Partial<Record<SoundId, number>>;
}
export interface ReactionDef extends Base { kind: 'reaction'; id: ReactionId; target: 'enemy' | 'friend'; effect: 'damage' | 'buff' | 'stun'; amount: number }
export interface SoundDef extends Base { kind: 'sound'; id: SoundId; atk: number; heal: number; bpm: number }
export type CardDef = CharDef | ReactionDef | SoundDef;

/** All balance numbers live here. The engine reads them and has no card-specific branches. */
export const CARDS: Record<CardId, CardDef> = {
  doge: {
    kind: 'character', id: 'doge', name: 'Buff Doge', cost: 3, rarity: 'epic', faction: 'og', atk: 4, hp: 5, allyBoost: 'og',
    text: 'Nostalgia Boost: +1 attack for each other OG Internet ally.', flavor: 'Much lift. Very chest day.',
  },
  sigma: {
    kind: 'character', id: 'sigma', name: 'Sigma', cost: 3, rarity: 'legendary', faction: 'aura', atk: 4, hp: 4, immune: true,
    text: 'Unbothered: immune to negative status effects. Craves Phonk.', flavor: 'He was told there were rules.',
  },
  troll: {
    kind: 'character', id: 'troll', name: 'Problem Head', cost: 2, rarity: 'rare', faction: 'og', atk: 2, hp: 3, drawOnDeath: true,
    text: 'Draw a card when defeated. That was the plan.', flavor: 'You mad?',
  },
  cat: {
    kind: 'character', id: 'cat', name: 'Dancing Cat', cost: 2, rarity: 'rare', faction: 'brainrot', atk: 2, hp: 3, soundBonus: { eurodance: 2 },
    text: '+2 attack while a dance track plays. Craves Eurodance.', flavor: 'Rendered in 1999. Never stopped.',
  },
  chill: {
    kind: 'character', id: 'chill', name: 'Chill Dude', cost: 2, rarity: 'rare', faction: 'aura', atk: 1, hp: 5, armor: 1,
    text: 'Takes 1 less damage from characters. Craves Lo-fi.', flavor: 'Lowkey does not mind.',
  },
  npc: {
    kind: 'character', id: 'npc', name: 'Corrupted NPC', cost: 1, rarity: 'common', faction: 'brainrot', atk: 1, hp: 3,
    text: 'No ability. Just vibes and memory leaks.', flavor: 'Hello traveller. Hello traveller. Hel',
  },
  sonion: {
    kind: 'character', id: 'sonion', name: 'Sonion', cost: 2, rarity: 'rare', faction: 'brainrot', atk: 3, hp: 2,
    text: 'Hits hard, peels easily.', flavor: 'Son. Son. Son.',
  },
  sixseven: {
    kind: 'character', id: 'sixseven', name: 'Six Seven', cost: 5, rarity: 'legendary', faction: 'brainrot', atk: 6, hp: 7,
    text: 'Six attack. Seven health. That’s the whole joke.', flavor: 'Nobody can explain it. Nobody will stop.',
  },
  ratio: {
    kind: 'reaction', id: 'ratio', name: 'Ratio', cost: 2, rarity: 'rare', target: 'enemy', effect: 'damage', amount: 3,
    text: 'Deal 3 damage to an enemy character.', flavor: 'Plus nobody asked.',
  },
  cook: {
    kind: 'reaction', id: 'cook', name: 'Let Him Cook', cost: 1, rarity: 'common', target: 'friend', effect: 'buff', amount: 2,
    text: 'A friendly character gets +2 attack this round.', flavor: 'Nobody touch the stove.',
  },
  skill: {
    kind: 'reaction', id: 'skill', name: 'Skill Issue', cost: 2, rarity: 'rare', target: 'enemy', effect: 'stun', amount: 0,
    text: 'An enemy character can’t attack this round.', flavor: 'Have you tried being better?',
  },
  phonk: {
    kind: 'sound', id: 'phonk', name: 'Phonk', cost: 2, rarity: 'epic', atk: 2, heal: 0, bpm: 140,
    text: 'Equip: +2 attack.', flavor: 'The cowbell knows your sins.',
  },
  eurodance: {
    kind: 'sound', id: 'eurodance', name: 'Eurodance', cost: 2, rarity: 'rare', atk: 1, heal: 0, bpm: 140,
    text: 'Equip: +1 attack.', flavor: 'Eternal summer, 1996.',
  },
  lofi: {
    kind: 'sound', id: 'lofi', name: 'Lo-fi', cost: 1, rarity: 'common', atk: 0, heal: 1, bpm: 80,
    text: 'Equip: heal 1 HP after combat.', flavor: 'Beats to survive to.',
  },
};

export interface FusionDef {
  id: FusionId; card: CharId; sound: SoundId; name: string; text: string; hint: string;
  /** Replaces the soundtrack's normal attack bonus. */
  atk: number; doubleStrike?: boolean; auraHeal?: number;
}
export const FUSIONS: FusionDef[] = [
  { id: 'ultra-sigma', card: 'sigma', sound: 'phonk', name: 'Ultra Sigma', atk: 3, text: '+3 attack instead of +2.', hint: 'Someone unbothered needs a cowbell.' },
  { id: 'infinite-groove', card: 'cat', sound: 'eurodance', name: 'Infinite Groove', atk: 1, doubleStrike: true, text: 'Strikes twice against characters.', hint: 'A dancer is missing its decade.' },
  { id: 'enlightened-chill', card: 'chill', sound: 'lofi', name: 'Enlightened Chill', atk: 0, auraHeal: 2, text: 'Also restores 2 of your Aura after combat.', hint: 'Relax harder than anyone has relaxed.' },
];
export const fusionFor = (card: CharId, sound: SoundId) => FUSIONS.find(f => f.card === card && f.sound === sound) ?? null;
export const fusionDef = (id: FusionId) => FUSIONS.find(f => f.id === id)!;

export const LANES: { name: string; faction: Faction }[] = [
  { name: 'The Archive', faction: 'og' },
  { name: 'For You Page', faction: 'brainrot' },
  { name: 'The Edit Zone', faction: 'aura' },
];
export const FACTION_NAMES: Record<Faction, string> = { og: 'OG Internet', brainrot: 'Brainrot', aura: 'Aura' };

export const STARTER_DECK: CardId[] = [
  'doge', 'sigma', 'troll', 'cat', 'cat', 'chill', 'npc', 'sonion', 'sixseven',
  'ratio', 'cook', 'skill', 'phonk', 'eurodance', 'lofi',
];

export const RULES = { startAura: 20, openingHand: 4, startClout: 3, maxClout: 6, maxHand: 7, maxRounds: 12, homeLaneAtk: 1 };

export const charDef = (id: CharId) => CARDS[id] as CharDef;
export const soundDef = (id: SoundId) => CARDS[id] as SoundDef;
export const allLanes: Lane[] = [0, 1, 2];
