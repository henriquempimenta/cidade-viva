import type { Archetype } from '../catalog';
import { capFloors, type Ctx } from '../grammar/context';
import { buildVolume, type GroundFloor } from '../grammar/facade';
import { roof } from '../grammar/roofs';
import { slenderFloors } from '../grammar/slender';
import type { WindowKind } from '../styles';
import type { Zone } from '../types';

/**
 * "Caixa com fachada" paramétrica: usada por `candidates()` só quando nenhum arquétipo do
 * catálogo cabe no lote. Sempre cabe (recuo de 0,6 m nas laterais e no fundo, nada avança
 * sobre a calçada) e respeita o gabarito e a esbeltez. Não fica no registro do catálogo.
 */
const BY_ZONE: Record<Zone, { ground: GroundFloor; windows: WindowKind | 'high'; fh: number; floors: (L: number) => number }> = {
  residential: { ground: 'door', windows: 'punched', fh: 3.0, floors: (L) => 1 + L },
  commercial: { ground: 'shop', windows: 'ribbon', fh: 3.6, floors: (L) => 1 + L },
  office: { ground: 'lobby', windows: 'ribbon', fh: 3.5, floors: (L) => 2 + L * 2 },
  industrial: { ground: 'dock', windows: 'high', fh: 6.0, floors: () => 1 },
};

function genericBox(ctx: Ctx): void {
  const { W, D, L, p } = ctx;
  const z = BY_ZONE[p.zone];
  const m = 0.6;
  const front = D / 2 - ctx.sidewalk - 1.0, back = -D / 2 + m;
  const w = Math.max(2, W - 2 * m), d = Math.max(2, Math.min(front - back, 24));
  const cz = front - d / 2;
  const floors = capFloors(ctx, Math.min(z.floors(L), slenderFloors(Math.min(w, d), z.fh)));
  const y = buildVolume(ctx, { cx: 0, cz, w, d, floors, fh: z.fh, ground: z.ground, windows: z.windows, cornice: false, sign: null, awning: null });
  roof(ctx, { cx: 0, cz, w, d, y, kind: 'flat', clutter: 0.4 });
}

export const GENERIC_FALLBACK: Archetype = {
  id: 'generic.box',
  name: 'Caixa com fachada (genérico)',
  zone: 'residential',
  specs: [],
  weight: 1,
  ground: 'paved',
  build: genericBox,
};
