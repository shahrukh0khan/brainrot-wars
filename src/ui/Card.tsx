import { useRef, type CSSProperties, type PointerEvent } from 'react';
import { CARDS } from '../engine/cards.ts';
import type { CardId, FusionId } from '../engine/types.ts';
import { CLIP, cardUrl } from '../stage/cardface.ts';

/** A collectible card: painted face, pointer tilt, and foil whose strength depends on rarity. */
export function Card({ id, fusion = null, className = '', style }: { id: CardId; fusion?: FusionId | null; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null), rarity = fusion ? 'mythic' : CARDS[id].rarity;
  const move = (e: PointerEvent) => { const r = ref.current!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, s = ref.current!.style; s.setProperty('--rx', `${(0.5 - y) * 22}deg`); s.setProperty('--ry', `${(x - 0.5) * 26}deg`); s.setProperty('--mx', `${x * 100}%`); s.setProperty('--my', `${y * 100}%`); };
  const leave = () => { const s = ref.current!.style; for (const k of ['--rx', '--ry', '--mx', '--my']) s.removeProperty(k); };
  return <div ref={ref} className={`card r-${rarity} ${className}`} style={style} onPointerMove={move} onPointerLeave={leave}>
    <div className="card-in" style={{ clipPath: CLIP }}><img src={cardUrl(id, fusion)} alt="" draggable={false} /><i className="foil" /><i className="glare" /></div>
  </div>;
}
export const cardLabel = (id: CardId) => { const d = CARDS[id]; return `${d.name}, ${d.cost} Clout${d.kind === 'character' ? `, ${d.atk} attack, ${d.hp} health` : ''}. ${d.text}`; };
