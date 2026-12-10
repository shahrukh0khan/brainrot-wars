import type { CharId } from '../../engine/types.ts';
import type { Actor, Fx } from './Actor.ts';
import { Cat } from './cat.ts';
import { Chill } from './chill.ts';
import { Doge } from './doge.ts';
import { Melancholy } from './melancholy.ts';
import { Npc } from './npc.ts';
import { Sigma } from './sigma.ts';

const CAST: Record<CharId, new (fx: Fx) => Actor> = { doge: Doge, sigma: Sigma, melancholy: Melancholy, cat: Cat, chill: Chill, npc: Npc };
export const ACTOR_IDS = Object.keys(CAST) as CharId[];
export const createActor = (id: CharId, fx: Fx): Actor => new CAST[id](fx);
