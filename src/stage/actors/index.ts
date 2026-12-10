import type { CharId } from '../../engine/types.ts';
import type { Actor, Fx } from './Actor.ts';
import { Cat } from './cat.ts';
import { Chill } from './chill.ts';
import { Doge } from './doge.ts';
import { Npc } from './npc.ts';
import { Sigma } from './sigma.ts';
import { SixSeven } from './sixseven.ts';
import { Sonion } from './sonion.ts';
import { Troll } from './troll.ts';

const CAST: Record<CharId, new (fx: Fx) => Actor> = { doge: Doge, sigma: Sigma, troll: Troll, sonion: Sonion, sixseven: SixSeven, cat: Cat, chill: Chill, npc: Npc };
export const ACTOR_IDS = Object.keys(CAST) as CharId[];
export const createActor = (id: CharId, fx: Fx): Actor => new CAST[id](fx);
