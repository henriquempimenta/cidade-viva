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

describe('amigos e reaproveitamento de índice', () => {
  it('um amigo cujo índice foi reaproveitado por outra pessoa deixa de ser amigo', () => {
    const w = world();
    const C = w.citizens;
    let k = -1;
    for (let j = 0; j < C.max * 3; j++) if (C.friendAt(j) >= 0) { k = j; break; }
    expect(k).toBeGreaterThanOrEqual(0);
    const f = C.friends[k];
    C.remove(f);
    expect(C.friendAt(k)).toBe(-1);
    // o mesmo índice volta a ser usado por um recém-chegado
    let reused = -1;
    for (let n = 0; n < 50 && reused !== f; n++) reused = C.add({ age: 30, hh: -1 });
    expect(reused).toBe(f);
    expect(C.alive[f]).toBe(1);
    expect(C.friendAt(k)).toBe(-1);
  });
});

describe('eventos com hora marcada', () => {
  function collect(w: World) {
    const evs: SimEvent[] = [];
    w.events.onEmit = (e) => evs.push(e);
    return evs;
  }
  function stepHours(w: World, hours: number) { for (let s = 0; s < hours * HOUR_SECONDS / 0.5; s++) w.step(0.5); }

  it('o show de fogos de encerramento do festival dispara às 19h, uma vez', () => {
    const w = world();
    const evs = collect(w);
    w.festivalDays = 1;
    stepHours(w, 24);
    const shows = evs.filter((e) => e.type === 'fireworks' && e.text.includes('festival'));
    expect(shows.length).toBe(1);
    expect(Math.floor((shows[0].t % (HOUR_SECONDS * 24)) / HOUR_SECONDS)).toBe(19);
  });

  it('o jogo do estádio é anunciado às 15h do dia de jogo sem consumir o sorteio da simulação', () => {
    const w = world();
    const evs = collect(w);
    const st = w.buildings.list.find((b) => b.state === 'done')!;
    const kind = st.kind;
    (st as { kind: string }).kind = 'stadium';
    w.gameDay = w.day;
    const before = w.rng.next.bind(w.rng);
    let draws = 0;
    w.rng.next = () => { draws++; return before(); };
    // dispara só o hourly de eventos, para medir o sorteio dele isoladamente
    for (let h = 0; h < 24; h++) { w.hourIdx = Math.floor(w.t / HOUR_SECONDS) + h; w.happen.hourly(); }
    w.rng.next = before;
    (st as { kind: string }).kind = kind;
    const games = evs.filter((e) => e.type === 'stadium_game');
    expect(games.length).toBe(1);
    expect(draws).toBe(0);
  });
});

describe('festival', () => {
  function participants(w: World, plaza: Building, day: number) {
    const picked = new Set<number>();
    const C = w.citizens;
    const orig = C.startTrip.bind(C);
    C.startTrip = (i: number) => { picked.add(i); };
    (w.happen as unknown as { bestPlaza: () => Building | null }).bestPlaza = () => plaza;
    w.day = day;
    w.happen.festival();
    C.startTrip = orig;
    return picked;
  }

  it('festivais em dias diferentes convidam partes diferentes da cidade', () => {
    const w = world();
    const plaza = w.buildings.list.find((b) => b.state === 'done')!;
    for (let n = 0; n < 1500; n++) w.citizens.add({ age: 30, hh: -1 }); // cidade maior que um festival
    const elsewhere = w.buildings.list.find((b) => b.id !== plaza.id)!;
    for (let i = 0; i < w.citizens.max; i++) if (w.citizens.alive[i] && !w.buildings.byId.get(w.citizens.loc[i])) w.citizens.loc[i] = elsewhere.id;
    const a = participants(w, plaza, 4);
    const b = participants(w, plaza, 16);
    expect(a.size).toBeGreaterThan(0);
    expect(b.size).toBeGreaterThan(0);
    let shared = 0;
    for (const i of a) if (b.has(i)) shared++;
    expect(shared / Math.min(a.size, b.size)).toBeLessThan(0.5);
  });

  it('sem praça nem parque, não anuncia festival', () => {
    const w = world();
    const evs: SimEvent[] = [];
    w.events.onEmit = (e) => evs.push(e);
    (w.happen as unknown as { bestPlaza: () => Building | null }).bestPlaza = () => null;
    w.festivalDays = 0;
    w.happen.festival();
    expect(evs.filter((e) => e.type === 'festival').length).toBe(0);
    expect(w.festivalDays).toBe(0);
  });
});

describe('visita a um amigo', () => {
  it('não visita quem herdou o índice de um amigo que saiu da cidade', () => {
    const w = world();
    const C = w.citizens;
    const { h, home, i, shop } = setup(w);
    // um morador de outro domicílio, com casa própria
    let f = -1, fHome = -1;
    for (const hh of C.households.values()) {
      if (hh === h || hh.home === home.id) continue;
      const m = hh.members.find((x) => C.alive[x] && !C.tourist[x]);
      if (m !== undefined && w.buildings.byId.get(hh.home)) { f = m; fHome = hh.home; break; }
    }
    expect(f).toBeGreaterThanOrEqual(0);

    // vínculo válido: a visita vai até a casa dele
    for (let k = 0; k < 3; k++) { C.friends[i * 3 + k] = f; C.friendGen[i * 3 + k] = C.gen[f]; }
    C.loc[i] = shop.id;
    C.perform(i, Act.Visit, shop, home, h, 19);
    expect(C.tripDest[i]).toBe(fHome);

    // mesmo índice, outra geração: é outra pessoa, e a visita não vai até lá
    for (let k = 0; k < 3; k++) C.friendGen[i * 3 + k] = (C.gen[f] + 1) & 0xffff;
    C.loc[i] = shop.id;
    C.perform(i, Act.Visit, shop, home, h, 19);
    expect(C.tripDest[i]).not.toBe(fHome);
  });
});

describe('diretor', () => {
  it('um evento sem plano de câmera (ex.: road_maintenance) ganha um plano geral, sem erro', () => {
    const dw: DirectorWorld = {
      groundClear: () => 20, mapSize: 2400,
      center: () => new THREE.Vector3(1200, 20, 1200), cityRadius: () => 500,
      buildingTop: () => 40, buildingProgress: () => 0.5, buildingPos: () => new THREE.Vector3(1200, 20, 1200),
      edgePts: () => null, edgeProgress: () => 0.5,
      vehiclePos: () => null, pedPos: () => null, trainPos: () => null, citizenPos: () => null,
      flyPaths: () => [], dateLabel: () => 'Ano 1',
    };
    const dir = new Director(dw);
    for (const type of ['road_maintenance', 'loan', 'overtourism', 'param', 'water', 'fire_out']) {
      expect(() => dir.feature({ id: 1, type, t: 0, day: 1, x: 1200, z: 1200, mag: 0.4, text: type })).not.toThrow();
      expect(() => { for (let k = 0; k < 30; k++) dir.update(1 / 30); }).not.toThrow();
    }
  });
});
