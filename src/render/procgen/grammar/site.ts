import { box } from '../geom/primitives';
import { shade } from '../styles';
import type { Ctx } from './context';
import { car, tree, treeCrown } from './props';

export type GroundKind = 'lawn' | 'paved' | 'dirt' | 'gravel' | 'field' | 'none';

/** Chão do lote (placa fina abaixo de y=0) + calçada na frente. */
export function lotGround(ctx: Ctx, kind: GroundKind): void {
  // registra o lote no builder: efeitos (fumaça) derivam no máximo um pouco além dele
  ctx.b.lot = { hw: ctx.W / 2, hd: ctx.D / 2 };
  if (!ctx.p.ground) return;
  const { b, pal, W, D } = ctx;
  const color =
    kind === 'lawn' ? pal.grass : kind === 'paved' ? 0xb4b1a8 : kind === 'dirt' ? pal.soil : kind === 'field' ? shade(pal.soil, 0.04) : 0xa59f92;
  // 'none': o arquétipo desenha o próprio terreno (ex.: cava de mina)
  if (kind !== 'none') box(b, 0, -0.2, -ctx.sidewalk / 2, W, 0.2, D - ctx.sidewalk, color, { bottom: false });
  // calçada com meio-fio; sem calçada (`sidewalk: 0`), nada (nem meio-fio solto na divisa)
  if (ctx.sidewalk >= 0.01) box(b, 0, -0.2, D / 2 - ctx.sidewalk / 2, W, 0.22, ctx.sidewalk, 0xc9c6bc);
  if (b.lod === 0 && ctx.sidewalk >= 0.3) box(b, 0, -0.2, D / 2 - 0.12, W, 0.24, 0.24, 0xdedbd2);
}

/** Área pavimentada no chão (pátio, entrada, estacionamento). */
export function pave(ctx: Ctx, cx: number, cz: number, w: number, d: number, color?: number): void {
  if (w <= 0 || d <= 0) return;
  box(ctx.b, cx, 0, cz, w, 0.04, d, color ?? 0xb9b6ad);
}

/** Estacionamento com faixas e alguns carros. Vagas perpendiculares ao eixo X. */
export function parking(ctx: Ctx, cx: number, cz: number, w: number, d: number, fill = 0.6): void {
  if (w < 3 || d < 5) return;
  const { b } = ctx;
  pave(ctx, cx, cz, w, d, ctx.pal.asphalt);
  if (b.lod >= 2) return;
  const r = ctx.rng.fork(`parking${cx.toFixed(1)}${cz.toFixed(1)}`);
  const slots = Math.floor(w / 2.6);
  const rows = d >= 11 ? 2 : 1;
  for (let row = 0; row < rows; row++) {
    const z = rows === 2 ? cz + (row === 0 ? -d / 4 : d / 4) : cz;
    for (let i = 0; i < slots; i++) {
      const x = cx - w / 2 + (i + 0.5) * (w / slots);
      if (b.lod === 0) box(b, x - w / slots / 2, 0.04, z, 0.12, 0.01, Math.min(5, d / rows) * 0.9, 0xeeeae0);
      if (r.chance(fill)) car(b, r, x, z, row === 0 ? 0 : Math.PI);
    }
  }
}

/** Árvores e arbustos espalhados num retângulo, evitando colisões simples. */
export function scatterTrees(
  ctx: Ctx, cx: number, cz: number, w: number, d: number, count: number, kinds: ('round' | 'pine' | 'poplar')[] = ['round'],
  /** Canal fixo do RNG: com ele, as mesmas árvores se repetem mesmo que o retângulo mude (evolução de nível). */
  tag?: string,
): void {
  if (ctx.b.lod >= 2 || w < 1.5 || d < 1.5) return;
  const r = ctx.rng.fork(tag ? `trees|${tag}` : `trees${cx.toFixed(1)}${cz.toFixed(1)}`);
  // a copa fica dentro do retângulo pedido e do lote
  const x0 = Math.max(cx - w / 2, -ctx.W / 2), x1 = Math.min(cx + w / 2, ctx.W / 2);
  const z0 = Math.max(cz - d / 2, -ctx.D / 2), z1 = Math.min(cz + d / 2, ctx.D / 2);
  for (let i = 0; i < count; i++) {
    const x = cx + r.range(-w / 2 + 0.6, w / 2 - 0.6);
    const z = cz + r.range(-d / 2 + 0.6, d / 2 - 0.6);
    const h0 = r.range(3, 5.5);
    const kind = r.pick(kinds);
    const cr = treeCrown(h0, kind);
    // árvore menor se o espaço for estreito
    const h = Math.min(cr, (x1 - x0) / 2, (z1 - z0) / 2) / treeCrown(1, kind);
    const rr = treeCrown(h, kind);
    if (h < 1.5) continue;
    tree(ctx.b, ctx.pal, Math.min(x1 - rr, Math.max(x0 + rr, x)), Math.min(z1 - rr, Math.max(z0 + rr, z)), h, kind);
  }
}

/** Faixa de grama/jardim entre o edifício e a calçada, com caminho até a porta. */
export function frontYard(ctx: Ctx, buildingFrontZ: number, pathX: number, pathW = 1.2): void {
  const zEnd = ctx.D / 2 - ctx.sidewalk;
  const depth = zEnd - buildingFrontZ;
  if (depth <= 0.3) return;
  pave(ctx, pathX, buildingFrontZ + depth / 2, pathW, depth);
}
