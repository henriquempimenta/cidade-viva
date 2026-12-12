// Fase 0: correções confirmadas na revisão de 12/12/2026 (cobrança, amigos, horários, festival, visita, diretor).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/sim/world';
import { Director, type DirectorWorld } from '../src/director/director';
import { DEFAULT_PARAMS } from '../src/shared/params';
import { HOUR_SECONDS } from '../src/shared/constants';
import { Act, ST_IN, purchaseOf } from '../src/sim/citizens';
import type { Building } from '../src/sim/buildings';
import type { SimEvent } from '../src/shared/protocol';

function world(seed = 1234) { return new World({ ...DEFAULT_PARAMS, seed }); }

/** a living resident with a household and a home, plus two other buildings to use as destinations */
function setup(w: World) {
  const C = w.citizens;
  for (const h of C.households.values()) {
    const home = w.buildings.byId.get(h.home);
    const i = h.members.find((m) => C.alive[m] && !C.tourist[m] && C.state[m] === ST_IN);
    if (!home || i === undefined) continue;
    const others = w.buildings.list.filter((b) => b.id !== home.id && b.state === 'done');
    const shop = others.find((b) => b.def.cat === 'com') ?? others[0];
    h.car = false; // sem custo de combustível na viagem: o saldo só muda pela compra
    return { C, h, home, i, shop, others };
  }
  throw new Error('sem morador');
}

describe('cobrança de compras', () => {
  it('confere o saldo pelo preço corrigido pelo índice, não pelo preço base', () => {
    const w = world();
    const { C, h, i, shop } = setup(w);
    w.economy.priceIndex = 1.5;
    h.money = 30; // paga 25 de base, mas 37,5 corrigido
    expect(w.economy.spend(i, shop, 25)).toBe(false);
    expect(h.money).toBe(30);
    h.money = 40;
    expect(w.economy.spend(i, shop, 25)).toBe(true);
    expect(h.money).toBeCloseTo(2.5, 5);
    expect(C.alive[i]).toBe(1);
  });

  it('só atividades de consumo pagam; trabalho e estudo não', () => {
    expect(purchaseOf(Act.Work)).toBe(0);
    expect(purchaseOf(Act.Study)).toBe(0);
    expect(purchaseOf(Act.Home)).toBe(0);
    expect(purchaseOf(Act.Shop)).toBe(25);
    expect(purchaseOf(Act.Eat)).toBe(18);
    expect(purchaseOf(Act.Bar)).toBe(12);
  });

  it('ir trabalhar num comércio não debita nada, nem na saída nem na chegada', () => {
    const w = world();
    const { C, h, home, i, shop } = setup(w);
    C.job[i] = shop.id;
    h.money = 500;
    C.perform(i, Act.Work, home, home, h, 8);
    expect(C.payDest[i]).toBe(-1);
    expect(h.money).toBe(500);
    C.arrive(i);
    expect(h.money).toBe(500);
  });

  it('a compra é cobrada na chegada à loja, e não se a viagem termina em outro lugar', () => {
    const w = world();
    const { C, h, home, i, shop } = setup(w);
    w.places.pick = () => shop; // a loja escolhida é sempre esta
    w.economy.priceIndex = 1;
    h.money = 500;
    C.perform(i, Act.Shop, home, home, h, 10);
    expect(C.payDest[i]).toBe(shop.id);
    expect(h.money).toBe(500); // nada na escolha do destino
    C.arrive(i);
    expect(h.money).toBe(475);
    expect(C.payDest[i]).toBe(-1);

    // nova ida às compras, mas a viagem acaba em casa (loja demolida, rota desviada…)
    C.loc[i] = home.id;
    C.perform(i, Act.Shop, home, home, h, 11);
    expect(C.payDest[i]).toBe(shop.id);
    C.tripDest[i] = home.id;
    C.arrive(i);
    expect(h.money).toBe(475);
  });
});
