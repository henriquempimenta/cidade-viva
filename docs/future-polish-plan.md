# Planejamento Futuro — Vida nas Edificações, Platôs, Cadeias Produtivas, Vias & Mercado de Veículos

> **Status:** Apenas planejamento arquitetural (sem desenvolvimento iniciado).
> **Base analisada:** `master` (`134c81a`; código idêntico a `89f7144` — os commits seguintes só tocam este documento), após integração da Frente 5 (`procgen-buildings`, lotes rentes à calçada e desapropriação financiada em dívida).
> **Revisão contra o código (2026-12-10):** todas as referências `arquivo:linha`, fórmulas e afirmações de "estado atual" foram conferidas e corrigidas no corpo do texto; os achados que mudam premissas e a solução adotada para cada um estão em [Revisão contra o código e soluções](#revisão-contra-o-código-e-soluções-2026-12-10).
> **Decisões registradas (2026-12-10):** as 13 perguntas em aberto foram respondidas e incorporadas aos planos — ver [Decisões](#decisões-registradas-em-2026-12-10). A decisão sobre falta de insumo gerou o novo **Plano F**.

Este documento consolida seis frentes futuras de polimento visual e de simulação urbana no *Cidade Viva*:
1. **[Plano A](#plano-a--vida-veicular-nas-edificações-garagens-subsolo--estacionamento-físico)** — conservação física de carros e motos, limite real de vagas por edifício, estacionamento subterrâneo em alta densidade, reuso dos modelos de `vehicleGeom.ts` e preparação para animação de estacionamento.
2. **[Plano B](#plano-b--terraplanagem-de-platôs-planos-12-m-nivelados-à-altura-da-rua)** — terreno aproximadamente plano sob e ao redor (`1–2 m`) de cada edificação, união de platôs entre construções próximas e alinhamento estrito à cota da rua.
3. **[Plano C](#plano-c--economia-real-comércio--indústria-estoques-tipificados-frete--exportação)** — acoplamento real entre comércio local e indústrias, estoques distintos por tipo de mercadoria e perfil de loja, vantagem econômica de frete no mercado local, transbordo automático para exportação na saturação e importação como válvula de segurança.
4. **[Plano D](#plano-d--acoplamento-qualidade-das-estradas--manutenção-velocidade-e-risco-veicular)** — fechar o ciclo entre desgaste real do pavimento (`REdge.wear`), desgaste/manutenção de carros, ônibus e frotas de carga, velocidade/roteamento, risco de panes/colisões e priorização inteligente do recapeamento municipal.
5. **[Plano E](#plano-e--mercado-de-veículos-concessionárias-seminovos-venda-e-cadeia-automotiva)** — compra e venda reais de carros e motos novos e usados, concessionárias com estoque/pátio físico, revenda em aperto financeiro ou na troca por carro novo e acoplamento à cadeia industrial/importação.
6. **[Plano F](#plano-f--modelo-linear-de-decisão-das-empresas-indústria-comércio-serviços)** — modelo linear barato de demanda esperada e sensibilidade a preço para cada empresa decidir quanto produzir/comprar, de onde abastecer (estoque, local, importação), para onde vender (local, exportação) e quando expandir ou encolher.

---

## Plano A — Vida Veicular nas Edificações, Garagens, Subsolo & Estacionamento Físico

### 1. Objetivo e Regra de Ouro
- **Conservação física total:** nenhum carro ou moto desaparece sem motivo — todo veículo motorizado existe sempre em um lugar físico identificável (vaga de superfície, garagem fechada, subsolo, meio-fio, oficina ou em circulação).
- **Limite real de capacidade:** cada edificação comporta apenas o número de automóveis/motos compatível com sua tipologia, porte, era e infraestrutura.
- **Modelos unificados:** substituir os carros estáticos de caixinha do `procgen-buildings` pelos modelos 3D reais já estabelecidos em `src/render/vehicleGeom.ts` e `src/shared/vehiclePresets.ts`.
- **Estacionamento subterrâneo realista:** presente sobretudo em edifícios de alta densidade (torres, grandes escritórios, hotéis, shoppings, hospitais, estádios), ausente em casas/sobrados/comércio de rua/informais e restrito por água/alagamento.
- **Preparação para o futuro:** já registrar âncoras geométricas compatíveis com animação futura de carros e motos entrando/saindo da vaga ou da rampa subterrânea.

### 2. Lacunas Atuais Identificadas no Código
- **Carros estáticos baked na malha:** `car()` (`src/render/procgen/grammar/props.ts:82`) emite caixas estáticas sem vínculo com os veículos reais nem com `vehicleGeom.ts`. Além de `parking()` (`src/render/procgen/grammar/site.ts:30-46`, que sorteia ocupação `r.chance(fill)` com `fill` entre `0,4` e `0,75` por arquétipo), `car()` é chamado diretamente em `residential-low.ts:262,265,568-569` (carro antigo/carport e frente da garagem), `commercial.ts:604,614` (carros nas bombas do posto `com.gas`) e `industrial/generic.ts:144,264,276` (vaga de carro elétrico, elevador e pátio da `ind.workshop` "Oficina mecânica"). O hook `skipCars` precisa cobrir todos esses pontos, não só `parking()`.
- **Desaparecimento visual ao estacionar:** `Citizens.arrive()` (`src/sim/citizens.ts:654-685`) já rastreia `h.carLoc = this.loc[i]` (linha 677), mas o `Traffic` chama `onArrive` e em seguida `despawn()` (`src/sim/traffic.ts:972-975`), removendo o veículo da cena sem instanciá-lo estacionado e sem respeitar teto de vagas do prédio.
- **Identidade visual só parcial:** o **modelo** do carro já é persistente por domicílio (`Household.carVariant`, `0 = vintage`, `1..11 = MODERN_CAR_POOL`, repassado a `traffic.spawn` em `citizens.ts:554` e a `pickVehiclePreset` em `agentsLayer.ts:489`), mas a **cor** é derivada do slot de tráfego (`agentsLayer.ts:508`: `cIdx = i * 7 + carVar * 5`), mudando a cada viagem. Não existe `carColor` nem id persistente de veículo.
- **Moto sem identidade persistente:** `Citizens.startTrip()` (`src/sim/citizens.ts:545`) sorteia `VType.Moto` (`r.chance(0.08)`) na saída da viagem, fazendo o veículo do domicílio alternar entre carro e moto; motos não recebem `carVariant` (`-1`) e a cor vem de `MOTO_COLORS[hash]`.
- **Teletransporte em congestionamento:** `Citizens.switchToWalk()` (`src/sim/citizens.ts:625-651`, bloco nas linhas 640-645) devolve o carro abandonado direto para `h.home` em vez de estacioná-lo nas proximidades.
- **Teletransporte também em demolição e oficina:** `onBuildingDemolished()` (`citizens.ts:261-268`) devolve carros estacionados no prédio demolido para `h.home` (ou `carLoc = -1`, carro sem local físico se a casa foi a demolida); pane/acidente leve (`incidents.ts:1298-1302`) e perda total com reposição (`incidents.ts:1286`) também fazem `h.carLoc = h.home`, ou seja, o carro "em oficina" fica logicamente em casa.
- **Oficina sem endereço:** a manutenção periódica (`citizens.ts:751-766`) paga uma "oficina" sorteada entre **qualquer** `com`/`warehouse`/`factory` (`citizens.ts:745`); a simulação não sabe qual lote é de fato a `ind.workshop` desenhada pelo procgen.

### 3. Máquina de Estados Fechada de Veículos Privados

Cada veículo privado possui identidade persistente (`id`, `vtype: VType.Car | VType.Moto`, `variant`, `color`, `ownerHousehold`, `age`, `km`, `wear`) e permanece sempre em exatamente **1 de 5 estados físicos**. **Decisão 1:** um domicílio pode ter **mais de um veículo** (ex.: carro e moto); a garagem da casa não precisa comportar todos, mas todo veículo precisa estar estacionado em algum lugar físico (o excedente vai para o meio-fio ou para uma vaga próxima).

| Estado | Onde está fisicamente | Renderizado em 3D? |
|---|---|---|
| `SURFACE_BAY` | Vaga descoberta no lote (recuo frontal, garagem aberta, pátio/estacionamento) | **Sim** (modelo real de `vehicleGeom.ts`, faróis apagados) |
| `ENCLOSED_GARAGE` / `UNDERGROUND` | Garagem térrea fechada (portão) ou subsolo de prédio denso | **Não** (oculto por motivo físico real, contabilizado na lotação do prédio) |
| `CURB_BAY` | Estacionado paralelo ao meio-fio em rua local/coletora | **Sim** (modelo real encostado na guia) |
| `IN_TRANSIT` | Circulando em `Traffic` (ou em manobra `MANEUVER_IN`/`OUT` na Fase 4) | **Sim** (`AgentsLayer`) |
| `WORKSHOP` | Em manutenção (`repairUntil > w.t`) numa oficina real (lote com perfil `workshop`) | **Sim** (no pátio/elevador da oficina) |

**Solução — entidade de veículo (`src/sim/vehicles.ts`, novo):**
- Armazenamento em SoA no padrão de `Citizens` (`Int32Array`/`Float32Array` crescíveis): `id`, `owner` (domicílio, ou empresa para estoque de concessionária), `vtype`, `variant`, `color`, `age`, `km`, `wear`, `state`, `loc` (prédio ou aresta de meio-fio), `bay` (índice da vaga), `repairUntil`, `user` (cidadão dirigindo).
- `Household` troca os campos `car*` por `vehicles: number[]`. Migração em dois passos para não quebrar os gates: **A1a** cria a entidade espelhando o carro único atual (com cor e tipo persistentes); **A1b** libera vários veículos por domicílio.
- **Quantos veículos:** até um por adulto com idade de dirigir, limitado pela renda e pelo custo esperado de estacionar perto de casa (vagas livres no lote + meio-fio a até 250 m). Sem vaga em lugar nenhum, a compra fica bem menos provável — sem isso o meio-fio satura.
- **Escolha do veículo na viagem:** o motorista usa um veículo do domicílio parado no ponto de partida; a moto passa a ser um veículo próprio e deixa de ser sorteada a cada viagem (`r.chance(0.08)`).
- **Cor no render sem mudar o tamanho do snapshot:** o campo `cv[o + 7]` (hoje `lineOrVar`, `agentsLayer.ts:486`) passa a levar `variant | (color << 8)` para carros e motos; o `AgentsLayer` lê a cor do próprio veículo em vez de derivá-la do slot.

**Invariantes anti-sumiço:**
- Identidade visual 1:1 entre estacionado e em movimento (`pickVehiclePreset` + cor persistente por veículo).
- Sem teleporte em `switchToWalk()`: estacionar na vaga de meio-fio livre mais próxima do ponto de abandono antes de seguir a pé e registrar o local para o dono buscar na volta.
- Em demolição (`Citizens.onBuildingDemolished()`, `src/sim/citizens.ts:261-268`, hoje teleporta para `h.home` ou deixa `carLoc = -1`): mover cada veículo para a vaga livre mais próxima (lote vizinho ou meio-fio, raio de 250 m); sem vaga, o veículo vai fisicamente para o meio-fio mais próximo da nova casa do dono quando ele se mudar.
- Pane, acidente leve e perda total (`incidents.ts:1277-1302`): o guincho (`VType.Tow`, já despachado para incidentes em `incidents.ts:913`) leva o veículo para a oficina mais próxima, onde ele fica em `WORKSHOP` até `repairUntil`; o dono busca na oficina (a próxima viagem dele começa lá), em vez de o carro aparecer em casa.
- Em viagens virtuais sob alta população (`World.lodAllowsVehicle()`, `src/sim/world.ts:619-625`: todas físicas abaixo de 1.800 veículos, nenhuma acima de 3.000): priorizar orçamento de veículos físicos perto da câmera e manter a conservação 1:1 (sai da vaga na partida, ocupa vaga no destino na chegada). Observação: `Traffic.capacityLeft` retorna fixo `1e9` (`src/sim/traffic.ts:122`), então hoje o único teto efetivo de veículos físicos é `lodAllowsVehicle`; a A1b passa a calculá-lo a partir do mesmo orçamento (Revisão, achado 9).

### 4. Capacidade de Vagas e Regra de Estacionamento Subterrâneo

| Categoria / Densidade | Vagas de Superfície | Garagem Fechada / Subsolo | Restrições / Regras |
|---|---|---|---|
| **Informal (`informal`)** | 0–1 (moto / recuo mínimo) | **0** | Depende de meio-fio ou transporte coletivo |
| **Residencial baixo (`res` N1–N2)** | 1–2 no recuo (`driveway`) | **0** hoje (ver nota) · proposta: **1–2** garagem térrea fechada decidida pelo `parkingSpec` (largura útil `>= 10,5 m`, renda e era), independente do nível visual | Limite rígido por porte do lote |
| **Residencial médio (`res` N3, `wallToWall`)** | 0–4 nos fundos (se houver pátio) | **0** na Era 0–1 · **2–6** em garagem térrea (`ground: 'garage'`) na Era 2+ | Sem subsolo na maioria dos lotes |
| **Alta densidade (`res` N4–N5, `off` N3+, `hotel`)** | 0–8 (embarque/visitantes) | **Subsolo real**: `1..3` pavimentos conforme `floors` e `era >= 2` (~1 vaga por `35–42 m²` por subsolo) | **Bloqueio geotécnico:** área `flood` (`Terrain.isFlood()`, `src/sim/terrain.ts:226-230`; várzea `h < 2,4 m` a menos de 320 m do rio) ou cota muito próxima de `seaLevel` impede ou limita escavação de subsolo |
| **Comércio de rua (`com` N1–N2, `restaurant`, `souvenir`)** | 0–6 (conforme recuo/pátio) | **0** | Depende de meio-fio e fluxo de pedestres |
| **Grandes geradores (`mall`, `techPark`, `hospital`, `university`, `stadium`, `airport`)** | Amplo pátio (`parking()` em `mall`/`techPark`; **novo** pátio em `buildingGeom.ts` para os demais) | Subsolo em `mall` N2+, `hospital`, `techPark` e `stadium` modernos | Separação entre clientes/funcionários e viaturas/docas. Só `mall` e `techPark` passam pelo procgen; `hospital`, `university`, `stadium` e `airport` usam a geometria legada, que hoje **não desenha estacionamento nem carros**. `mall` e `airport` existem no catálogo mas nunca são construídos pela simulação (ver Revisão) |
| **Industrial (`factory`, `warehouse`, `foodPlant`, `steelMill`)** | Pátio de funcionários | **0** | Docas de caminhão separadas das vagas de passeio |
| **Motos** | 2–3 motos por vaga de carro ou mini-vagas (`1,1 × 2,4 m`) | Fração `0,35` de vaga no subsolo | Vantagem orgânica no centro saturado |

> **Nota (estado atual):** a garagem fechada de `house()` (`residential-low.ts:160`, `garageW = 6,2 / 3,4 m` conforme a largura útil; construída nas linhas 252-262 só quando `L >= 3`) **nunca aparece no jogo**: o adaptador manda `res` N1–N2 para densidade `low` e `res` N3+ para `high` (`buildingAdapter.ts:192-198`), então casas só recebem `L <= 2` (carport com carro antigo). Ela só é exercitada no workbench/testes. Já `ground: 'garage'` existe como `GroundFloor` (`grammar/facade.ts:14`) e é usado apenas por `narrow-res.ts:143` (lotes profundos `korean`/`modern`), não como opção do conjugado `wallToWall`. O termo `driveway` não existe no código procgen — é proposta nova.
>
> **Solução:** a garagem deixa de depender de `L >= 3`. O `parkingSpec` (item 5.2) decide `enclosedCap` a partir do lote e da família, o valor viaja no `BuildingView`, e `house()` desenha a garagem fechada sempre que `enclosedCap > 0` (largura `6,2 m` para 2 carros, `3,4 m` para 1). O mesmo vale para `ground: 'garage'` nos conjugados: passa a ser escolhido quando o spec pede garagem térrea, não só nos lotes profundos `korean`/`modern`.

**Visual do subsolo:** nos arquétipos de alta densidade (`residential-high.ts`, `office.ts`, `commercial.ts`), adicionar boca de rampa descendente discreta com cancela/faixa zebrada e interior escuro. Atenção: o "embasamento de 12 m" de `src/render/buildingAdapter.ts` (`buildPlinthArrays()`, linhas 364-377) é um **plinto de contenção em 3 degraus que desce até 12 m abaixo de `y = 0`** em todo prédio procgen (para lotes em encosta não flutuarem), não um pódio visível acima do solo; a boca da rampa precisa recortar a frente desse plinto e o platô do Plano B.

### 5. Contrato Técnico (`procgen-buildings`, Worker e Renderizador)
1. **Hook `skipCars?: boolean` no `procgen-buildings`** (`types.ts`, `resolve.ts`, `grammar/props.ts`, `grammar/site.ts`), espelhando `skipPeople` (`types.ts:107,146`, `resolve.ts:157`):
   - Suprime as caixas estáticas de `car()` sem alterar o stream de RNG (fachadas 100% preservadas), mantendo as faixas pintadas no asfalto. Viável porque todas as chamadas usam `rng` local/forkado (`parking()` usa `ctx.rng.fork('parking…')`; as demais usam `r.fork('car')`, `rc`, `ri`); ainda assim `car()` deve continuar consumindo `rng.pick(CAR_COLORS)` quando `skipCars` estiver ativo, para não mudar quais vagas de `parking()` saem ocupadas no mesmo fork.
   - **Solução para os vários pontos de chamada:** trocar `car()` por um único `parkedCar(ctx, x, z, rotY, use)` em `grammar/props.ts`, que **sempre** emite a âncora correspondente e só desenha a caixa quando `skipCars` está desligado (workbench). `use` diferencia o papel da vaga: `'bay'` (`parking()`, carport, garagem), `'fuel'` (bombas do `com.gas`, ocupação transitória), `'service'` (elevador e pátio da `ind.workshop`, vagas de recarga). Assim nenhum arquétipo precisa saber de `skipCars`, e os pontos de `residential-low.ts`, `commercial.ts` e `industrial/generic.ts` viram vagas reais automaticamente.
   - Emite novas âncoras em `meta.anchors` (hoje `AnchorKind` em `types.ts:38-40` só tem efeitos: `smoke`, `steam`, `flare`, `rotor`, `pumpjack`, `beacon`, `flag`, `conveyor`, `crane`, `fountain`, `sign` — os três tipos abaixo são novos):
     - `parkingBay`: `{ pos, rotY, vehicleClass: 'car' | 'moto', zone: 'driveway' | 'lot' }`
     - `garagePortal`: `{ pos, rotY, portalType: 'enclosed' | 'underground', capacityHint }`
     - `drivewayExit` *(preparação para animação futura)*: ponto na divisa frontal (`z = D/2`) ligando o acesso do lote ao meio-fio.
2. **Módulo compartilhado `src/shared/parkingSpec.ts`** (sem Three.js/DOM):
   - Calcula deterministicamente `(surfaceCarCap, surfaceMotoCap, enclosedCap, undergroundCap)` no Worker com a mesma fórmula de grade de `parking()` (`slots = floor(w / 2.6)`, `rows = d >= 11 ? 2 : 1`, capacidade `slots * rows`; o termo de *driveways* é novo). Problema: hoje os retângulos passados a `parking()` são calculados **dentro de cada arquétipo** (recuos, `backD`, `pz0/pz1`), e o arquétipo é escolhido no render a partir do `seed`, então o Worker não consegue reproduzir a contagem.
   - **Solução — capacidade autoritativa no sim, contrato verificado por teste:** o `parkingSpec` é uma função pura de `(kind, level, era, wealth, profile, w, d)` que **não** depende do arquétipo e é conservadora (usa só a área de recuo/fundos garantida para o porte). O sim usa esse número como limite real; o valor vai no `BuildingView` (`parking: { surface, moto, enclosed, underground }`) e o procgen deve emitir **pelo menos** essa quantidade de âncoras `parkingBay` (vagas extras desenhadas ficam pintadas e vazias). Um teste em `tests/procgenBuildings.test.ts` percorre tipos × níveis × eras × seeds e falha se algum arquétipo emitir menos vagas que o spec. Isso dispensa rodar o procgen no Worker e mantém a paridade sem canal de volta render → sim.
   - **Decisão 3 — prédios cívicos na Fase 1:** os 46 tipos não procedurais (61 tipos do catálogo − 15 de `PROCGEN_KINDS`; cívicos, utilidades, transporte, marcos e `informal`, desenhados por `src/render/buildingGeom.ts`) entram já na Fase A1. Como a geometria legada não desenha estacionamento, cada tipo relevante (hospital, clínica, polícia, bombeiros, escola, universidade, estádio, estação, garagem de ônibus…) ganha no `parkingSpec` uma entrada com vagas de visitantes, funcionários e viaturas, e `buildingGeom.ts` ganha um pátio simples (asfalto + faixas) com as mesmas âncoras `parkingBay`, mais `use: 'fleet'` para viaturas e ambulâncias.
3. **Protocolo e Renderização de Alta Performance**:
   - **Zero overhead em 60 Hz:** veículos estacionados sincronizados via diffs discretos em `WorldDiff` (`src/shared/protocol.ts:172`; campos novos `parkedAdd` / `parkedRemove`), nunca no `Snapshot.veh` (`protocol.ts:159-163`).
   - **Instancing + LOD agressivo:** camada dedicada (`ParkedVehiclesLayer` ou extensão de `src/render/agentsLayer.ts`) reutilizando as geometrias de `vehicleGeom.ts` **sem a malha de brilho** (faróis apagados — `vehicleGeom.ts` não tem parâmetro `glow`; o brilho é uma geometria separada `built.glow`, consumida em `agentsLayer.ts:256-259`, que basta não instanciar), atualização de matrizes apenas sob demanda e corte de distância agressivo (`high < 50 m`, `med < 130 m`, `low < 240 m`, culled `> 240 m` — limiares novos; hoje `agentsLayer.ts` usa 42/115 m para pedestres e 90/220 m para trens).
   - **Inspeção na UI:** painel do edifício exibindo lotação real (ex.: *`6/8 vagas de superfície · 34/40 subsolo`*) e clique no veículo estacionado apontando para a família proprietária.

### 6. Emergência na Simulação e Escolha Modal
1. **Ordem de estacionamento no destino:** vaga privativa (se casa) → vaga de superfície/subsolo do destino → meio-fio na mesma rua (`Local`/`Collector`, fora de pontes, faixas BRT, esquinas e guias rebaixadas) → transbordo em raio de até `250 m` + trecho final a pé (`ST_WALK`). **Decisão 2:** o meio-fio entra já na Fase A1. As vagas de meio-fio são derivadas de cada aresta elegível (comprimento útil − esquinas − acessos de lote `drivewayExit`) e ficam num índice espacial `ParkingIndex` junto com as vagas de lote, consultado também pelos transbordos de demolição e `switchToWalk`.
2. **Retroalimentação modal (`src/sim/citizens.ts:517-534`):** hoje `parkCost = landValue(dest) * 6` (`citizens.ts:519`, zero no próprio domicílio) é um proxy de valor do solo, sem nenhum termo de ocupação de vagas; a proposta é somar a ele a saturação `> 85%` no destino, elevando `parkCost` e tempo de busca/caminhada, incentivando transição orgânica para moto, ônibus/BRT, metrô e caminhada — e abrindo espaço para edifícios-garagem emergentes no futuro.

### 7. Preparação para o Futuro (Fase 4 — Animação de Manobra)
Deixar os 3 pontos por âncora desde a Fase 1 evita qualquer retrabalho futuro:
```text
[Faixa da rua: curbPoint] ──(cruza calçada devagar, cede a pedestres)──► [Acesso/Corredor: apronPoint] ──► [Vaga / Rampa Subsolo: bayPose]
```
- **Entrada (`MANEUVER_IN`, ~2,5–4 s):** curva suave (Bézier / arco de Ackermann respeitando raio mínimo ~5 m para carro e ~2,2 m para moto), seta ligada, luz de ré se estacionar de ré, ou descida pela rampa de `-12°` até cruzar o portal escuro do subsolo.
- **Saída (`MANEUVER_OUT`):** acende faróis, verifica pedestres na calçada e brecha na faixa (`Traffic`), entra diretamente no fluxo.
- **Limitação por distância & anti-colisão:** ativo apenas perto da câmera (`< 160 m`); trava simples `apronLock` por portal/driveway (1 veículo manobrando por vez).

### 8. Roadmap Incremental do Plano A
- [ ] **Fase A1a — Entidade de veículo (1 por domicílio):** `src/sim/vehicles.ts` espelhando o carro atual, cor e tipo persistentes, cor no snapshot (`variant | color << 8`).
- [ ] **Fase A1b — Vagas reais + meio-fio + cívicos + vários veículos:** `parkedCar()` + âncoras `parkingBay`/`garagePortal`, `parkingSpec` autoritativo com teste de contrato, garagem fechada sem depender de `L`, pátios nos 46 tipos legados, vagas de meio-fio e `ParkingIndex`, vários veículos por domicílio, `capacityLeft()` real, render instanciado via diff incremental e exibição no painel do edifício.
- [ ] **Fase A2 — Transbordo, Fim dos Teleportes e Escolha Modal:** estacionamento em quarteirão vizinho com trecho final a pé, fim dos teleportes (`switchToWalk`, demolição, oficina via guincho) e pressão de vagas na escolha modal.
- [ ] **Fase A3 — Motos Dedicadas, Oficinas e Edifícios-Garagem:** mini-vagas de moto, carros em reparo visíveis em oficinas reais (perfil `workshop`) e eventual emergência de edifícios-garagem em centros saturados.
- [ ] **Fase A4 (Futuro) — Animação de Estacionamento:** micro-trajetória `curbPoint ↔ apronPoint ↔ bayPose` / rampa subterrânea perto da câmera, setas/luz de ré e cedência a pedestres.

---

## Plano B — Terraplanagem de Platôs Planos (+1–2 m) Nivelados à Altura da Rua

### 1. Objetivo
- Cada edificação assenta sobre um **platô aproximadamente plano** que se estende **1 a 2 metros** além de suas bordas externas.
- Edificações próximas (coladas ou a poucos metros de distância) compartilham ou fundem suas margens planas de `1–2 m`, aparentando estar **sobre um mesmo plano contínuo**.
- Os platôs respeitam rigorosamente a **altura da rua/calçada** à sua frente, eliminando muros verticais frontais desnecessários sem jamais invadir ou deformar o leito viário.

### 2. Causas Raiz das Limitações Atuais
Mesmo com `Terraforming.gradeBuilding()` já existente (`src/sim/terraforming.ts:254-311`) — que **já aplica uma margem plana de `1,4 m` em lotes comuns e `2,2 m` em complexos com `max(w, d) > 35 m`** (`terraforming.ts:272-275`), com peso `1,3` / `2,2` e talude por `geotechnicalBlendWidth()` (`terraforming.ts:14`) —, três gargalos estruturais impedem esse resultado hoje:
1. **Resolução grossa do terreno (`Terrain.step = 12,5 m` em `src/sim/terrain.ts:25`; mapa `params.mapSize = 2400 m` → grade `193 × 193`):** uma casa típica (`14 × 16 m`) somada à margem cobre só ~2×2 células; não há vértices suficientes para sustentar uma borda plana precisa de `1–2 m` sem puxar a pista ou criar rampas diagonais no interior do lote. O único refinamento existente é o *patch* fino de `TerrainView.setCuts()` (`src/render/terrainMesh.ts:129-244`, `sub = max(4, ceil(step / 1,25)) = 10` → `1,25 m`), que é **só de render** e só cobre células tocadas por cortes de via/ferrovia (trincheiras).
2. **Cota `padY` desacoplada da rua + `footY` pelo máximo:** `gradeBuilding()` calcula `padY` como média do centro (peso 2) e dos 4 cantos do footprint (`terraforming.ts:262-270`), sem consultar `edge`/`edgeT` do lote nem a cota da via; `gradeCell()` atenua o nivelamento pela presença do peso prévio da rua (`u * weight / (weight + prior * 1.25)`, `terraforming.ts:56`); e `Buildings.footY()` (`src/sim/buildings.ts:168-176`) eleva `b.y` ao **`MAX` de `meshY`/`heightAt` em 9 pontos** do lote (piso `0,3 m`), calculado **depois** do próprio `gradeBuilding()` (`onBeforeCreate` em `buildings.ts:128`, `footY` em `:129`) — suspendendo a frente da casa acima da calçada quando o fundo é mais alto. É esse desnível que hoje é escondido pelo plinto de 12 m de `buildPlinthArrays()` (`buildingAdapter.ts:364-377`).
3. **Terraplanagem incremental destrutiva:** cada nova construção altera `T.heights` em cima das anteriores (não existe cópia do relevo virgem — só o peso acumulado `Terraforming.graded`, `terraforming.ts:32`, limitado a 4), puxando ruas e vizinhos já assentados e gerando degraus entre lotes contíguos. Nada impede `gradeBuilding()` de mexer em vértices do corredor viário além da atenuação `prior * 1.25`.
4. **Propagação sem dirty-rect:** `World.collectDiff()` envia `diff.heights = terrain.heights.slice()` inteiro sempre que `heightsDirty` (`src/sim/world.ts:1304-1306`), e `TerrainView.updateHeights()` (`terrainMesh.ts:254-278`) reescreve todos os vértices, recalcula normais/cores e refaz `setCuts()`. Não há chunks nem contador de versão — o canal de dirty-rect da Opção 2 é trabalho novo dos dois lados.

### 3. Arquitetura Proposta

#### A. Resolução Fina Localizada (para 1–2 m existirem na geometria)
Duas opções viáveis — com forte preferência pela **Opção 2**:
- **Opção 1 — Terreno em chunks com `step ≈ 3,125–4,0 m` + dirty-rect:** em `2400 m`, `step = 4 m` gera `601 × 601` vértices (~1,4 MB); dividindo `TerrainView` em chunks (ex.: `150 × 150 m`), apenas o chunk modificado recalcula geometria/normais/cores (`< 1 ms`). Simples, porém menos nítido para `1 m` exato e gasta memória fora da cidade.
- **Opção 2 (Recomendada) — Malha Adaptativa em 2 Níveis (estendendo o *patch* fino de `TerrainView.setCuts()`, `src/render/terrainMesh.ts:129-244`, exposto pelo getter `cutPatch` em `:117`):**
  - **Áreas rurais/montanhas:** permanecem em `12,5 m`.
  - **Células urbanizadas (tocadas por vias/lotes):** subdivididas em grade fina de **`1,56 m` (`sub = 8`)** ou **`2,08 m` (`sub = 6`)**, organizadas em chunks (`200 × 200 m`) com costura sem rachaduras na borda (`isOuterBorder`, mesmo padrão já validado em `terrainMesh.ts:191`). O patch de trincheiras atual já usa `sub = 10` (`1,25 m`, `terrainMesh.ts:163`); vale decidir se os platôs reaproveitam essa mesma resolução para não ter duas grades finas diferentes.
  - **Fonte única de verdade (`src/shared/terrainPads.ts`):** simulação (`buildings`, `roads`, `peds`, `vehicles`) e renderização (`TerrainView`) amostram exatamente o mesmo campo de altura fino. Hoje o sim só conhece a grade grossa (`Terrain.heightAt()` bilinear e `Terrain.meshY()` planar, `src/sim/terrain.ts:198-215`); o patch fino de trincheiras existe apenas no render.
  - **Solução — platôs analíticos em vez de grade fina no sim:** o campo fino não é armazenado como grade. `terrainPads.ts` exporta `surfaceY(x, z)` = relevo grosso de `baseHeights` composto com primitivas analíticas (retângulo do platô com `padY`, margem e talude; faixa da via; cruzamento), avaliadas na ordem fixa de prioridades do item D. O sim chama essa função diretamente (custo O(platôs próximos) via índice espacial, sem memória extra); o render tessela só as células urbanas em `1,25 m` (mesmo `sub = 10` do patch de trincheiras, para existir uma única grade fina) amostrando a mesma função. O diff passa a enviar eventos pequenos (`padAdd` / `padRemove` / `padUpdate`) em vez de `heights.slice()` inteiro; `heights` completo só volta a ser enviado quando o relevo grosso muda (diques, eventos).

#### B. Cota do Platô (`padY`) Ancorada na Rua
1. **Lote lindeiro (`c.edge >= 0`; `Candidate { edge, t, side }` em `src/sim/buildings.ts:9-11`, persistido em `Building.edge/edgeT/side`, `buildings.ts:42`):** amostrar a superfície da via/calçada em 3 pontos da testada (`t_esq`, `t_centro`, `t_dir` ao longo da largura `w`):
   - **Trecho plano ou aclive suave (`|y_dir - y_esq| <= 0,35 m`):** `padY = média(y_testada) + 0,15 m` (alinhado ao topo do meio-fio da calçada).
   - **Rua em ladeira (`|y_dir - y_esq| > 0,35 m`):** `padY = max(y_esq, y_centro, y_dir) + 0,10 m`, garantindo que a calçada nunca fique acima do piso de entrada nem vaze terreno sobre o passeio.
2. **Cut & Fill a partir da rua:** o platô (`w/2 + margin × d/2 + margin`) corta a encosta nos fundos e aterra a parte baixa, assentando `b.y = padY` diretamente (substituindo o `MAX` de 9 cantos).
   - **Margem (Decisão 4 — recomendação):** manter a margem proporcional ao porte que o código já usa, mas contínua: `margin = clamp(1,4 + (max(w, d) − 20) · 0,03, 1,4, 2,2)`. Lotes até 20 m ficam com os `1,4 m` atuais; a margem cresce até `2,2 m` em ~47 m, sem o salto de `1,4 → 2,2 m` em 35 m (`terraforming.ts:272-275`), que hoje faz dois lotes quase do mesmo tamanho terem platôs bem diferentes. Uma margem fixa (`1,5 m`) seria curta para pátios e rampas de lotes grandes e larga demais para casas em encosta. Validação na B1: capturar no workbench os mesmos lotes com a regra contínua e com `1,5 m` fixo, em `planicie` e `serra`, e manter a de menor corte visível com rampas conectadas.
3. **Fundação em desnível extremo (Decisão 5):** quando a testada ou o fundo do lote ficam muito acima/abaixo da rua, o lote **não é recusado**: o platô fica na cota da entrada (`padY` do item 1) e a diferença é vencida por uma **fundação construída**, cujo custo cresce com o desnível, o tamanho e a carga do prédio.
   - **Desnível a vencer:** `Δh = max(0, padY − y_terreno)` no lado baixo (aterro estrutural/embasamento) e `max(0, y_terreno − padY)` no lado alto (corte com muro de arrimo), medidos nos cantos do platô.
   - **Tipo de fundação (visual e custo):** `Δh <= 1,0 m` → só aterro/talude (sem custo extra relevante); `1,0–3,0 m` → muro de arrimo/plinto de pedra aparente; `> 3,0 m` → embasamento estrutural ou pilotis aparentes no lado baixo. O plinto fixo de 12 m de `buildPlinthArrays()` (`buildingAdapter.ts:364-377`) vira paramétrico: a altura visível no lado baixo passa a ser exatamente `Δh`, com o material do tipo de fundação.
   - **Custo (linear, barato):** `custoFundação = Δh_médio · (k_área · A + k_carga · A · andares · ρ_tipo) · priceIndex`, com `A` = área do footprint, `andares` = `floors` e `ρ_tipo` = carga relativa por m² e por andar (ex.: `res 1,0`, `com 1,1`, `off 1,2`, `ind 1,6`). Acima de `Δh = 6 m`, cada metro adicional pesa `1,5×` (contenção e estrutura mais caras), o que desestimula sem proibir. Para empresas privadas, o custo entra no custo fixo diário (hoje `def.cost * 0,05`, `economy.ts:274`) amortizado; para obras públicas, soma ao custo do projeto da Prefeitura. A obra também demora mais (`buildSecs` cresce com `Δh`).
   - **Escolha do lote:** o termo `earthwork` que já existe no `siting.ts` (`clamp(slopeAt · 4, 0, 2)`, linha 222) passa a usar o custo de fundação estimado, então incorporadores preferem lotes planos sem que as encostas fiquem proibidas. Só se mantém um teto rígido para casos absurdos (ex.: `Δh > 12 m`), no lugar das regras atuais de `valid()`.
   - **Relação com as regras atuais:** o limite rígido `|cornerY - streetY| <= maxCutFill` (`5–6 m`) proposto na versão anterior deste plano deixa de recusar lotes e vira o ponto a partir do qual o custo da fundação cresce mais rápido; isso vale também em encostas íngremes (`serra` é um **tipo de terreno do mapa inteiro** — `params.ts:1`, amplitude 110 m em `terrain.ts:43` —, não um bairro). Hoje `valid()` (`siting.ts:125-159`) já recusa lotes com desnível `> 10,5 m` entre cantos ou declividade `>= 0,16` (formais), e `informal` relaxa para `0,45` sem checar desnível; com a fundação, essas recusas por desnível/declividade passam a ser custo (exceto o teto rígido acima). Lotes `informal` (desenhados pela geometria legada, fora do procgen) podem manter margem reduzida (`0,5–1,0 m`) com plinto para preservar o caráter de encosta — comportamento que ainda não existe.

#### C. União de Platôs entre Construções Próximas ("Mesmo Plano")
1. **Herança de cota (`snapPadY`):** ao criar um lote `B`, consultar platôs ativos num raio de borda `<= 5 m` (vizinhos laterais na mesma rua e lotes de fundo no mesmo quarteirão). Gancho existente para os vizinhos laterais: o recálculo de `Building.neighbors { left, right }` em `syncNeighborsNear()` (`src/sim/buildings.ts:248-279`) já encontra lotes na mesma aresta/lado com folga `<= 1,2 m`; os lotes de fundo exigem busca nova.
   - Se existir vizinho `A` com `|A.padY - streetY(B)| <= 0,55 m` (e sem ficar mais de `0,10 m` abaixo da calçada de `B`), `B` adota exatamente **`padY = A.padY`**.
   - Como ambos estendem seu plano por **`1–2 m`**, vãos de até `2–4 m` entre lotes se fundem na mesma cota `padY`, formando visualmente **um único platô plano contínuo** pela quadra.
   - Em ladeiras íngremes (`> 0,55 m`), os lotes escalonam em patamares limpos acompanhando a via.
2. **Fundação (`World.found()`, privado, `src/sim/world.ts:188`):** resolver os `padY` da vila inicial em lote por trecho de rua antes da primeira composição do terreno (hoje a fundação já faz uma passada em lote — `gradeRoad` em todas as vias → `gradeJunction` → `gradeBuilding` em todos os lotes → `footY` reaplicado, `world.ts:296-312` —, que é o ponto natural para trocar por `snapPadY` em lote).

#### D. Composição Não-Destrutiva sobre `baseHeights` (`PadRegistry`)
Guardar o relevo virgem `baseHeights: Float32Array` separado do `heights` composto e manter um índice espacial `PadRegistry` (vias, cruzamentos, ferrovias e platôs de lotes `{ id, x, z, angle, hw, hd, margin, padY, blendW }`). Ao criar ou demolir um prédio, recomputar apenas o `dirty-rect` de forma funcional e independente de ordem com 3 prioridades fixas:
1. **Prioridade 1 (Hard-lock) — Corredor viário e calçadas (`edgeOuterWidth()`, `src/shared/roadGeom.ts:35`):** nenhum platô de lote deforma a pista ou a calçada. Hoje `gradeRoad()` (`terraforming.ts:70-142`, `flatW = hw + SIDEWALK_WIDTH + 2`, peso `1,0`), `gradeJunction()` (`:143`, peso `1,3`) e `gradeRail()` (`:202`, peso `1,1`) só são protegidos pela atenuação `prior * 1,25` — a trava é comportamento novo. O teste existente em `tests/infraBacklog.test.ts:650,663-667` cobre degrau `< 0,03 m` na boca de trincheiras e **zero** intrusões `> 0,03 m` do patch de cortes sobre asfalto/passeios internos; a Fase B3 precisa de uma regressão equivalente para platôs de lotes.
2. **Prioridade 2 — Interior dos platôs (`dist <= 0` dentro de `w/2 + margin × d/2 + margin`):** plano em `padY` com peso total (`u = 1`); transição controlada na divisa apenas quando vizinhos em ladeira têm cotas distintas.
3. **Prioridade 3 — Talude externo (`0 < dist < blendW`):** `smoothstep` via `geotechnicalBlendWidth()` (`terraforming.ts:14`) de volta para `baseHeights`, preservando todas as travas de `water`, `riverDist < riverWidth * 0,65`, `seaLevel + 0,35 m` (`terraforming.ts:45-52,258`), pontes, viadutos e trincheiras (o marcador `under` existe nos cruzamentos rodoferroviários, `c.under = true` em `src/sim/rail.ts:559`, não nos candidatos a lote).

**Após demolição (Decisão 6 — restaurar suavemente):** remover o platô do `PadRegistry` e recompor o retângulo afetado a partir de `baseHeights`, mantendo as travas das vias e dos platôs vizinhos (que continuam no registro). Como a composição é funcional, o resultado não depende da ordem em que os prédios foram construídos. No render, a transição entre a altura antiga e a nova é interpolada em ~2–3 s para o terreno não "saltar". Lotes vizinhos que herdaram a cota por `snapPadY` mantêm seu `padY`.

### 4. Roadmap Incremental do Plano B
- [ ] **Fase B1 — `baseHeights` + `PadRegistry` + `padY` ancorado na rua:** substituir a terraplanagem destrutiva por recomposição funcional em `dirty-rect`, ancorar `padY` na testada da rua (`streetY + 0,15 m`), adotar `snapPadY` entre lotes próximos e trocar `footY` por `padY` nos lotes terraplanados.
- [ ] **Fase B2 — Platôs Analíticos + Subdivisão Fina Urbana:** `surfaceY()` analítico em `src/shared/terrainPads.ts` usado pelo sim, tesselação das células urbanas em `1,25 m` no render (reaproveitando o padrão do patch de trincheiras) e diff por eventos de platô em vez do `heights` inteiro.
- [ ] **Fase B3 — Fundações, Validação Geotécnica & Encostas:** fundação com custo por desnível/área/carga, plinto paramétrico aparente, termo de custo no `siting.ts`, restauração suave após demolição e regressões automáticas garantindo zero intrusão em vias/calçadas (`<= 0,03 m`), zero desnível abrupto entre lotes no mesmo patamar e regeneração limpa após demolição/alargamento.

---

## Plano C — Economia Real Comércio ↔ Indústria: Estoques Tipificados, Frete & Exportação

### 1. Objetivo
- Criar **influência real e bidirecional** entre o comércio local e as indústrias da cidade: comércios compram mercadorias específicas das indústrias locais (ou importam) e indústrias faturam vendendo localmente ou exportando excedentes.
- Distinguir **diferentes tipos de estoques** conforme o ramo de cada comércio (somente alimentos, somente eletrônicos, bens gerais, mistos/departamentos, shoppings e atacadões).
- Estabelecer **incentivo natural de custo de transporte** para abastecimento local, com **migração automática para exportação** assim que o comércio local ficar saturado — e **importação mais cara** como válvula de segurança quando faltar produção local.

### 2. Lacunas Atuais Identificadas no Código
- **Cadeia física sem troca econômica real:** `Rail.cargoHourly()` (`src/sim/rail.ts:984-1008`, chamado de `world.ts:1163`) gera, por timer e sem olhar estoque, até 4 veículos `P_CARGO` por elo/hora nas cadeias `farm → foodPlant` (`Truck`), `foodPlant → shops` (`Van`), `mine → steelMill` (`Truck`), `steelMill → factory/warehouse` (`Truck`) e `factory/warehouse → freightTerminal ?? port ?? shops` (`Truck`). `shops` aqui é só `com`/`mall`/`restaurant` (`rail.ts:989`) — `hotel`, `hostel` e `souvenir` nunca recebem carga. Na chegada, `World.vehicleArrived()` (`world.ts:557-565`) trata `P_CITIZEN`/`P_BUS`/`P_INCIDENT` e repassa o resto a `Services.arrived()` (`services.ts:195`), que só conhece patrulha/serviço/lixo: **`P_CARGO` é descartado sem transferir estoque nem dinheiro**.
- **Receita industrial desconectada do comércio:** `Economy.daily()` (`src/sim/economy.ts:271`) paga toda indústria (`cat === 'ind'`) pela fórmula fixa `workers.length * 75 * priceIndex * (1 + railBonus * 0.15 * railAccess) * (crise ? 0,6 : 1) * (energizada ? 1 : 0,4)` sem checar se alguém comprou ou se a carga escoou. O único acoplamento logística → economia existente é o `railBonus`: cada parada de trem de carga soma `+0,2` (teto 2, `rail.ts:280`) e decai `× 0,7` ao dia (`economy.ts:289`) — gancho natural para o frete ferroviário do item 5.
- **Campos ociosos:** `Building.stockIn`/`stockOut` (`src/sim/buildings.ts:75`, só inicializados em `:138`) e `Economy.exportDemand` (`src/sim/economy.ts:28`, escrito em `:336` como `pop * 0.05 * vocInd` e nunca lido) já existem na estrutura, mas não operam de fato.
- **Comércio indiferenciado na simulação:** todo `com` (`src/shared/catalog.ts:65`) fatura `workers.length * 25 * priceIndex` (`economy.ts:273`) mais as visitas, sem distinção de ramo ou mix de prateleiras. Já no render, o procgen sorteia pelo `seed` arquétipos bem distintos para o mesmo `com` (`com.shop`, `com.diner`, `com.gas` "Posto de combustível", `com.strip`, `com.mixed`, `com.dept`, `com.mall`, `org.market`, `com.row*`… em `commercial.ts:1188-1210`) — ou seja, o jogador já **vê** ramos que a simulação ignora, e nada garante que o ramo simulado bata com o desenhado.
- **Sem gateway rodoviário de carga:** hoje a única saída de exportação efetiva é o `freightTerminal` (criado pela ferrovia, `rail.ts:712-724,902`). A rodovia regional com pontos de borda já existe (`world.ts:207-225`) e `World.entryNode()` (`world.ts:583`) já é usado por imigrantes/emigrantes e turistas, mas nenhum caminhão o utiliza — o gateway rodoviário pode reaproveitar esse nó.
- **Elos órfãos:** `mine`, `port`, `airport` e `mall` existem no catálogo e no render, mas **nenhum caminho da simulação os constrói** (não estão no `runMarket()` de `world.ts:1208-1241`, nem nas propostas da Prefeitura/ferrovia/eventos). Na prática a cadeia `ore → steelMill` nunca recebe minério, o `exitB` sempre cai no terminal ferroviário (ou nas lojas) e os gateways portuário/aeroportuário do item 5.B não existem em jogo.

### 2a. Caminhos de Construção para os Tipos Órfãos (Decisão 10 — devem ser incluídos)
- **`mine` (jazidas):** a geração do mapa passa a sortear de 1 a 4 jazidas (`Terrain.oreDeposits: { x, z, r, reserve }[]`), em encostas e morros, mais numerosas em `serra` e raras em `planicie`. `runMarket()` (`world.ts:1208-1241`) inclui `mine` no pool industrial quando há jazida livre ao alcance da malha viária e existe siderúrgica na cidade (regra simples da C1); com o Plano F2, o peso passa a ser o lucro de produzir `ore` localmente em vez de importar. O perfil de localização já existe (`siting.ts:184`) e ganha um termo de proximidade da jazida; a reserva se esgota devagar com a extração.
- **`mall` (Era 2+):** entra no `runMarket()` quando a cidade passa de ~6.000 habitantes, `d.com` está positivo e não há outro shopping a menos de ~2 km (cerca de 1 para cada 8.000 habitantes). Usa o perfil de localização de `com` reforçando acessibilidade e avenida. É `cat: 'com'` privado, então segue as regras de lucro/falência das demais empresas.
- **`port` (mapas `litoral`, Era 2+, como o `eraMin: 2` do catálogo):** proposta da Prefeitura (via `World.extraProjects`, como já faz o terminal ferroviário) quando `Terrain.coastSide >= 0` e o volume exportado/importado por rodovia e ferrovia vezes a economia de frete do porto justifica o custo (`5000` no catálogo). Precisa de um modo de localização novo: lote na linha da costa, com água ao lado e acesso viário.
- **`airport` (Era 3, `eraMin: 3`):** proposta da Prefeitura quando a população passa de ~15.000 ou quando a pressão turística somada à exportação de alto valor (`electronics`) justifica. Localização `offRoad` como a do estádio (que já é construído assim), longe de bairros densos (`noise: 3`, `undesir: 1,4` no catálogo) e ligado à rodovia.

### 3. Taxonomia Enxuta de Mercadorias (`GoodId` — 6 Bens Base)

Uma lista compacta de 6 bens cria cadeias produtivas ricas e legíveis sem explosão combinatória:

| `GoodId` | Classe | Produtores Locais | Consumidores / Compradores |
|---|---|---|---|
| `agri` | Matéria-prima | `farm` | `foodPlant` (e mercados rurais simples na Era 0) |
| `ore` | Matéria-prima | `mine` | `steelMill` |
| `steel` | Insumo industrial | `steelMill` | `factory` (e futuramente canteiros de obras em `constructionLogistics`) |
| `food` | Consumo final | `foodPlant` | `restaurant`, mercearias/mercados, `hotel`/`hostel`, lojas mistas, `mall` |
| `goods` | Consumo final | `factory` (N1–N2) | Lojas de bens gerais/vestuário, `souvenir`, lojas mistas, `mall` |
| `electronics` | Consumo final (Era 2+) | `factory` (N3+ / Indústria 4.0) e `techPark` (hardware) | Lojas de eletrônicos, lojas mistas, `mall`, escritórios (`off`) |

*(Extensões opcionais futuras: `fuel` para postos — o arquétipo `com.gas` já existe no render — e `construction` dedicado para obras, aproveitando `World.constructionLogistics()` (`world.ts:895`), que já despacha caminhões `VType.Construction` e operários `P_CONSTRUCTION` para os canteiros, ainda sem material.)*

> **Notas de aderência ao código:**
> - **"N1–N2" vs. "N3+" de `factory`:** na simulação `factory` nasce sempre `level = 1` e o `redevelop()` (`planner.ts:49-90`) só sobe nível de `res`/`com`/`off`; o nível visual 1–3 da fábrica vem da **era** no adaptador (`buildingAdapter.ts:281-287`: Era 0 → 1, Era 1 → 2, Era 2+ → 3, onde aparece `ind.glass` "Fábrica de vidro e eletrônicos"). A divisão `goods`/`electronics` precisa então ser por era (ou por um novo nível industrial simulado), não por `level`.
> - **`ore` e `mall`:** dependem dos caminhos de construção do item 2a (jazidas no mapa e `mall` no `runMarket()`).
> - **Solução para `goods`/`electronics`:** usar a era como no adaptador (Era 0–1 → `goods`; Era 2+ → `goods` e `electronics`), e deixar o Plano F decidir o mix de cada fábrica pelo lucro esperado de cada bem.

### 4. Perfis de Comércio (`RetailProfile` — Especialização de Estoque)

Sem precisar multiplicar tipos no catálogo base, cada lote comercial recebe um perfil (`Building.profile`, tipo `RetailProfile`) coerente com `kind`, `level`, `era` e renda do bairro (guiando também nome da loja e arquétipo visual no `procgen-buildings`). Como hoje o arquétipo é sorteado **no render** a partir do `seed` (`buildingAdapter.ts:199-204` só repassa zona/densidade/nível e às vezes `wallToWall`), o perfil precisa ser decidido no Worker, viajar no `BuildingView` (`buildings.ts:283-288`) e filtrar os arquétipos candidatos em `resolve.ts` — caso contrário uma "Loja de Eletrônicos" simulada pode ser desenhada como posto de combustível. Os nomes já variam por `kind` em `Buildings.nameFor()` (`buildings.ts:195-205`: `Hotel`, `Restaurante`, `Shopping`, `Comércio` + empresa), não por ramo.

**Solução — o perfil nasce no sim e manda no render (Decisão 8: sim, inclusive o nome):**
1. **Escolha:** ao criar um `com`, o Worker sorteia o perfil com pesos dados pela demanda local não atendida de cada ramo (sinal do Plano F: lucro perdido por falta de loja daquele tipo num raio de ~600 m), filtrados por `level`, `era`, renda do bairro e tamanho do lote. Fica salvo em `Building.profile` e só muda numa reconstrução.
2. **Tabela única em `src/shared/retail.ts`:** para cada perfil, o mix de estoque, os arquétipos permitidos e os radicais de nome. Ex.: `grocery → { com.shop, org.grocer, org.market, com.strip }`, `dining → { com.diner, lei.restaurant }`, `general → { com.shop, com.narrowShop, com.strip, com.row* }`, `electronics → { com.shop, com.dept }`, `mixed → { com.mixed, com.dept }`, `fuel → { com.gas }` (loja de conveniência vendendo `goods` até existir o bem `fuel`), `dealer`/`usedDealer` → novo arquétipo `com.dealer` (Plano E).
3. **Render:** `profile` entra no `BuildingView`; o adaptador passa a lista de arquétipos permitidos e `resolve.ts` sorteia pelo `seed` **só dentro dessa lista** (o determinismo visual continua). Se nenhum arquétipo do perfil couber no lote, cai em `com.shop` com a fachada/letreiro do perfil.
4. **Nome:** `nameFor()` usa o radical do perfil (*Mercado*, *Eletro*, *Magazine*, *Posto*, *Auto*…) + o nome da empresa.
5. **Indústrias também:** o mesmo problema existe no `ind` (uma `factory` da Era 0 pode ser desenhada como `ind.workshop` "Oficina mecânica"). Por isso o campo se chama `Building.profile` e vale para `com` e `ind`; `workshop` é o perfil usado pelas oficinas reais dos Planos A e E.

Perfis e estoques:

| Estabelecimento / Perfil | Mix de Estoque (`stockIn`) | Comportamento & Sensibilidade |
|---|---|---|
| **Restaurante / Padaria** (`restaurant`, perfil `dining`) | **100% `food`** | Alto giro diário; falta de `food` derruba faturamento e atendimento de fome. |
| **Mercearia / Supermercado** (`com` perfil `grocery`) | **85% `food` + 15% `goods`** | Presente em todos os bairros (Era 0–3); margem enxuta e **altíssima sensibilidade ao frete**. |
| **Loja de Bens Gerais / Vestuário** (`com` perfil `general`) | **100% `goods`** | Roupas, utilidades e móveis; compra de `factory` N1–N2 ou importa. |
| **Loja de Eletrônicos** (`com` perfil `electronics`, Era 2+) | **100% `electronics`** | Alto ticket médio; concentra-se em avenidas e bairros de renda média/alta. |
| **Loja Turística** (`souvenir`, perfil `tourist`) | **70% `goods` + 30% `food`** | Prioriza produção local (artesanato/alimentos típicos) para turistas. |
| **Loja de Departamentos / Mista** (`com` N3+, perfil `mixed`) | **`food` + `goods` + `electronics`** | Atende múltiplas necessidades na mesma visita; mais resiliente à falta pontual de um item. |
| **Shopping Center** (`mall`, Era 2+) | **Grande estoque misto (`food` + `goods` + `electronics`)** | Compra em lote grande direto de `warehouse`/fábricas; atrai clientes de toda a cidade. |
| **Armazém Logístico / Atacadão** (`warehouse`, perfil `hub`) | **Multi-produto intermediário** (`food`, `goods`, `electronics`, `steel`) | Consolida cargas pesadas (`Truck`) da indústria/gateways e redistribui em vans rápidas (`Van`) para o varejo de bairro. |

### 5. Dinâmica Econômica: Frete, Vantagem Local, Saturação & Exportação

#### A. Formação de Preço e Incentivo de Frete Local
Para cada bem `g`, há um preço de referência externo (`worldPrice[g] * priceIndex`) e um frete dependente da distância e do congestionamento real da rota (`freight(dist, congestion)`):
- **Comércio comprando localmente:** paga `factoryPrice[g] + freightLocal`. Como `freightLocal` é baixo (distância curta dentro da cidade, sem tarifa externa), o varejo local consegue **custo de mercadoria bem menor** que importando (`worldPrice[g] + importFreight + importTariff`), elevando sua margem e segurando a inflação (`priceIndex`).
- **Indústria vendendo localmente vs. exportando:**
  - Na **venda local**, recebe `factoryPrice[g]` praticamente líquido.
  - Na **exportação**, recebe `exportNetPrice[g] = worldPrice[g] - exportFreight(gateway) - exportFee`.
  - Logo, enquanto houver comércio/armazém local com estoque abaixo do alvo disposto a pagar acima de `exportNetPrice`, **a indústria prioriza naturalmente o mercado interno**.

#### B. Saturação Local → Transbordo Automático para Exportação
1. Quando a produção industrial excede o consumo da cidade, `stockIn[g]` nos comércios e armazéns fica cheio (`> 80–90%`).
2. Sem pedidos locais pendentes, o `stockOut[g]` da indústria acumula (`> 65%`) e o preço local recua até o piso de exportação.
3. A indústria passa automaticamente a despachar o excedente pelo **gateway externo de menor custo total**:
   - **Rodovia Regional (bordas do mapa) — Decisão 9: desde a Era 0:** caminhões de exportação e importação entram e saem por `World.entryNode()` (a rodovia é traçada em `World.found()`, `world.ts:207-225`), com **frete externo alto** e sensível ao congestionamento urbano e ao desgaste das vias (Plano D) até a saída.
   - **Terminal de Cargas Ferroviário (`freightTerminal`):** reduz drasticamente o frete externo (ex.: `-45%`) e escoa grandes volumes nos trens de carga, premiando distritos industriais junto aos trilhos. **Só funciona depois de construído fisicamente** — nunca há exportação ferroviária "virtual". Hoje ele já é proposto pela ferrovia quando há `> 30` de benefício em indústrias a até 900 m (`rail.ts:712-724`); a solução é somar ao benefício dessa proposta a economia anual de frete que o terminal traria sobre o volume que hoje sai por rodovia, para ele ser priorizado quando a exportação rodoviária fica cara.
   - **Porto de Cargas (`port`):** menor frete externo (ex.: `-60%`) e maior vazão para economia exportadora de grande porte. Construído pelo caminho do item 2a.
   - **Aeroporto (`airport`):** escoamento expresso com menor penalidade para alto valor agregado (`electronics`). Construído pelo caminho do item 2a.

> **Com o Plano F:** os limiares fixos acima (`> 80–90%`, `> 65%`) e os do despacho horário (item 6) viram apenas travas de segurança. Quem decide vender localmente, exportar, importar ou reduzir a produção é a ordem de mérito do Plano F — o transbordo para exportação acontece quando o preço que o mercado local pagaria pela próxima unidade fica abaixo do preço líquido de exportação.

#### C. Retroalimentação Bidirecional (Comércio ⇄ Indústria)
- **Comércio puxando a Indústria (*Demand Pull*):**
  - Hoje a demanda é um escalar por categoria (`demand.res/com/ind/off`, `Economy.computeDemand()`, `economy.ts:316-345`) e `World.runMarket()` (`world.ts:1208-1241`) sorteia o tipo industrial de um pool fixo (`farm`/`foodPlant`/`warehouse` na Era 0 ou vocação agrícola; `factory`/`warehouse`/`foodPlant`/`farm` + `factory`/`steelMill` a partir da Era 1). O *demand pull* por bem precisa entrar como peso desse sorteio (e/ou como termo novo em `d.ind`), já que não há sinal por mercadoria hoje.
  - Cada bem mantém um indicador agregado de **custo de importação + falta de estoque (`stockout`)**.
  - Se muitos mercados/restaurantes estão importando `food` caro ou ficando sem prateleira, dispara a demanda específica por `foodPlant` (que por sua vez puxa `farm` via demanda por `agri`).
  - Se lojas de eletrônicos/shoppings dependem fortemente de `electronics` importado caro, o mercado investe em `factory` N3+ / `techPark`.
  - Se o consumo local retrai (crise, êxodo ou imposto alto), indústrias sem bom acesso a ferrovia/porto perdem margem e encolhem, enquanto indústrias exportadoras bem conectadas sobrevivem pivotando para fora.
- **Indústria impulsionando o Comércio (*Supply Push*):**
  - Oferta local abundante e barata reduz o custo de reposição do varejo → aumenta o lucro das lojas, incentiva abertura de comércios especializados (ex.: lojas de eletrônicos quando há fábrica local de tecnologia) e reduz o custo de vida dos moradores.
  - **Congestionamento com consequência econômica real:** engarrafamentos atrasam caminhões/vans `P_CARGO`, causando prateleiras vazias no varejo (`stockout`) e estoque travado nas fábricas (`stockOut` cheio) — justificando economicamente investimentos viários e ferroviários.
- **Importação como válvula de segurança (zero deadlock):**
  - Cidades vocacionadas para serviços/turismo (ou vilas iniciais na Era 0 sem siderúrgica/eletrônicos) nunca travam: importam automaticamente pela rodovia/ferrovia/porto pagando frete maior, mantendo lojas abastecidas com tráfego real de caminhões entrando pela rodovia regional.

### 6. Consumo dos Cidadãos e Modelo de Dados Leve (Worker)
- **Consumo no varejo (`Economy.spend()`, `src/sim/economy.ts:79-86`, chamado na escolha da agenda em `citizens.ts:479`):** hoje toda ida a `com`/`restaurant` (`Act.Eat` → 18, `Act.Shop` → 25, demais → 12, `× priceIndex`) debita a família e credita `b.revenue` no momento em que o destino é escolhido, sem checar estoque; turistas gastam por um caminho separado (`tourism.ts:148-149`). Proposta: cada visita (`Act.Shop`, `Act.Eat`, `Act.Bar`) consome `1` unidade do estoque compatível com o motivo da ida (fome → `food`; compras gerais → `goods`; renda média/alta → `goods`/`electronics`), nos dois caminhos. Se a loja estiver em `stockout`, a venda falha/cai e reduz a satisfação do cliente. `Economy.unservedShopping` **já existe** (`economy.ts:17`, incrementado em `citizens.ts:458` quando não há loja alcançável, alimenta `d.com` em `economy.ts:340` e decai `× 0,3`); para não misturar "não há loja" com "loja sem prateleira", o *stockout* deve ganhar contador próprio (ex.: `stockoutShopping[g]`).
- **Estrutura compacta em `Building`:** substituir os escalares `stockIn`/`stockOut` por vetores fixos de 6 floats (`Float32Array(6)` para `stockIn`, `stockInCap`, `stockOut`, `stockOutCap`) + `profile` (Plano C, item 4) e os campos do Plano F (item 4 daquele plano).
- **Despacho horário (`SupplyChain.hourly()`):**
  1. Indústrias convertem `stockIn` (ou insumo importado com custo maior) + trabalhadores + energia em `stockOut`.
  2. Compradores (`com`, `warehouse`, indústrias downstream) com `stockIn[g] < 45%` escolhem o fornecedor de menor custo entregue (`local` vs. `import`).
  3. Indústrias com `stockOut[g] > 65%` após atender o mercado local despacham lotes de exportação para o melhor gateway.
  4. Caminhões/vans `P_CARGO` referenciam uma ordem leve (`cargoOrders.get(orderId) = { good, qty, pricePaid, kind: 'local' | 'export' | 'import' }`) — o payload atual já carrega `{ kind: P_CARGO, id: destino, aux: origem }` (`rail.ts:1002`), então o `orderId` pode ocupar `aux` ou um campo novo; ao chegar, um novo ramo `P_CARGO` em `World.vehicleArrived()` efetiva estoque e caixa. O fallback virtual equivalente deve seguir `World.lodAllowsVehicle()` (o "cap físico" de `Traffic.capacityLeft` é fixo em `1e9`, então a guarda `capacityLeft < 400` de `cargoHourly()` nunca dispara) e também cobrir rota inexistente (`carPlan()` nulo), que hoje simplesmente não gera o veículo.
- **Inspeção & Crônica na UI:**
  - **Indústria:** produção diária, barras de insumos/saída, divisão `% mercado local vs. % exportação` e custo médio de frete.
  - **Comércio:** ramo (`Mercado`, `Eletrônicos`, `Loja Mista`, etc.), barras de estoque por tipo, `% fornecedor local vs. importação` e alerta de prateleira vazia.
  - **Crônica:** eventos emergentes de saturação exportadora, gargalo de abastecimento por trânsito ou substituição de importações.

### 7. Roadmap Incremental do Plano C
- [ ] **Fase C1 — Taxonomia de Bens, Perfis & Estoque Real:** definir os 6 `GoodId`, `Building.profile` decidido no sim com tabela `src/shared/retail.ts` (estoque + arquétipos + nome), filtro de arquétipos no `resolve.ts`, ativar `stockIn`/`stockOut` tipificados, fazer `P_CARGO` transferir estoque/receita de verdade (novo ramo em `World.vehicleArrived()`), conectar `Economy.spend()` e o gasto turístico ao consumo de estoque, e criar jazidas + `mine` e `mall` no `runMarket()`.
- [ ] **Fase C2 — Frete, Gateways & Importação:** custo de transporte por distância/congestionamento/desgaste, gateway rodoviário desde a Era 0 via `entryNode()`, terminal ferroviário só quando construído (com economia de frete no benefício da proposta), `port` e `airport` pelos caminhos do item 2a, e importação como válvula de segurança.
- [ ] **Fase C3 — `warehouse` Hub & UI:** papel real de última milha do `warehouse` (`Truck → Van`), painel de inspeção detalhado e crônicas econômicas. A demanda dirigida por bem (antes prevista aqui) passa a ser o Plano F2.

---

## Plano D — Acoplamento Qualidade das Estradas ↔ Manutenção, Velocidade e Risco Veicular

### 1. Objetivo
Fechar o ciclo econômico e físico entre o sistema já existente de desgaste de vias (`REdge.wear` acumulado em `RoadNetwork.dayTick()`, `src/sim/roads.ts:765-778`: `dw = clamp(0,004 + volNorm·0,010 + heavyNorm·0,005 + chuva·0,006, 0,004, 0,025)` por dia, só em vias pavimentadas concluídas e fora de obra; recapeamento em `src/sim/cityhall.ts:61-95`) e o ciclo de vida dos veículos (`carWear` em `src/sim/citizens.ts`, `fleetWear` em `src/sim/transit.ts` e incidentes em `src/sim/incidents.ts`). Hoje o único termo de desgaste veicular que depende da via é `tripDirt` (fração de terra na rota); asfalto esburacado (`e.wear = 0,90`) não impacta carros, ônibus, caminhões nem velocidade — os únicos consumidores de `REdge.wear` são o recapeamento (`cityhall.ts:71-79`), o reset ao concluir alargamento (`World.finishUpgrade()`, `world.ts:1138`), a cópia em `splitEdge` (`roads.ts:496`) e o visual de `RoadsLayer`.

### 2. Arquitetura do Acoplamento (5 Pontos Cirúrgicos)

1. **Carros e motos particulares (`tripDirt` → `tripRoughness`; cálculo em `src/sim/citizens.ts:546-552`, gravado em `:561`/`:576`, consumido em `arrive()` `:670-676`):**
   - Ao traçar a rota em `startTrip()`, acumular a rugosidade ponderada pelo comprimento (`tripRoughness` em `0..1`):
     - `RoadClass.Dirt` → peso `1,0`;
     - Via pavimentada → `Math.max(0, e.wear - 0.15) * 0.85` (pavimento novo `<= 0,15` impõe desgaste mínimo; pavimento crítico `0,90–1,0` desgasta suspensão e pneus quase como terra).
   - Em `arrive()`: `h.carWear = Math.min(1, h.carWear + km * (0.0032 + this.tripRoughness[i] * 0.0075 * (0.6 + 0.4 · speedN̄)))`, onde `speedN̄` é a média de `speedN` (ver item 3) na rota — o mesmo buraco a 90 km/h estraga mais que a 30 km/h. Com a entidade de veículo do Plano A, o desgaste vai para o veículo, não para o domicílio. **Linha de base atual** (`citizens.ts:673`): `km * (0.0038 + tripDirt * 0.006)`, além de `+0,007/dia` fixo de envelhecimento (`citizens.ts:749`) e `+0,018/dia` quando a manutenção é adiada (`:765`). A proposta reduz a base por km (`0,0038 → 0,0032`) e aumenta o peso da rugosidade (`0,006 → 0,0075`) — recalibração que precisa ser checada contra os limiares existentes de serviço (`>= 0,52`, ou `>= 0,36` no ciclo de 12 dias, `:751`), renovação (`>= 0,80`, `:770`) e aposentadoria (`>= 0,96`, `:783`).
   - **Resultado esperado:** asfalto bem recapeado reduz idas à oficina (`carMaintenances`, `citizens.ts:106,757`) e poupa o orçamento familiar; vias abandonadas encarecem a oficina e aceleram a troca/aposentadoria do carro. ("Dobrar o gasto" é uma meta de calibração, não algo modelado hoje.)
2. **Frotas de ônibus (`Transit.daily()`, `src/sim/transit.ts:758`; bloco de frota em `:773-788`):**
   - Calcular `avgRouteWear` ponderado pelo comprimento das arestas de `l.edges` (um `Set<number>` de ids de aresta, `transit.ts:43`; `Dirt = 1,0`, pavimentada = `e.wear`).
   - Adicionar `+ avgRouteWear * 0.032/dia` ao `fleetWear` da linha — hoje `+0,022/dia + min(0,035, ridersYday / (fleet·1800))` (`transit.ts:775`), com manutenção em `>= 0,36` (`busMaintCostToday += fleet * 4`) e renovação em `fleetAge >= 28` ou `fleetWear >= 0,78` —, elevando `busMaintCostToday` e antecipando renovação quando a Prefeitura negligencia corredores de ônibus/BRT.
3. **Velocidade operacional, roteamento e risco de incidentes (`src/sim/roads.ts:694-704`, `src/sim/incidents.ts:227-330`):**
   - **Velocidade & desvio natural (Decisão 11 — manter `-20%` como teto, ponderado por velocidade e peso):** para vias pavimentadas com `e.wear > 0,45`, o fator é `1 - 0.20 · s · k`, com `s = clamp((e.wear - 0.45) / 0.55, 0, 1)` (a mesma rampa de hoje: `0,55 · 0,36 ≈ 0,20`) e `k = 0.60 + 0.25 · massN + 0.15 · speedN`:
     - `massN` (peso do veículo): caminhão `1,0`, ônibus `0,9`, van `0,4`, carro `0,15`, moto `0,05`;
     - `speedN` (velocidade da via): `(ROAD_LIMIT_KMH[cls] - 30) / 60` — `0` na rua local, `1` na via expressa (`constants.ts:39`);
     - exemplos em `wear = 1,0`: carro em rua local `-12,8%`, carro na via expressa `-15,8%`, caminhão na via expressa `-20%` (o teto atual só é atingido no pior caso).
   - **Onde aplicar:** o grafo de rotas é um só, então `freeSpeed()` usa o `k` de um carro naquela classe de via; o `vmax` físico do `Traffic` usa o `k` de cada veículo (caminhões e ônibus andam mais devagar sobre buracos que carros). Rotas próprias para caminhão ficam fora do escopo. Recomendação: aplicar o fator em `freeSpeed()` (`roads.ts:699`, usado por `travelTime()` em `:700-704` e pelo grafo de rotas em `:828`) e no `vmax` físico do `Traffic` (`traffic.ts:713`, hoje `R.speedLimit(e) * rainF`), **não** dentro de `speedLimit()` — este é o limite sinalizado exibido no inspetor (`hostApi.ts:143`) e em `traffic.inspect` (`traffic.ts:1281`). Outros usuários de `freeSpeed()` (`roadUpgrades.ts:39`, `trips.ts:116`, `incidents.ts:801`) também passam a enxergar a penalidade. Propagação: o grafo de custos é reconstruído a cada 20 s de simulação (`routeGraph()`, `roads.ts:812`) e as árvores de rota em até 3 h (`roads.ts:874`), folga irrelevante para um desgaste que muda uma vez por dia.
   - **Panes e colisões (`incidents.ts`):** multiplicar o score em `pickBreakdownCandidate()` (`incidents.ts:288-312`, hoje `(wear − 0,32)² · (0,5 + rnd)` só para carros de cidadãos e ônibus com `wear >= 0,36`) por `1 + e.wear * 0.85`, e aplicar `1 + e.wear * 0,35` na escolha de `pickCrashCandidate()` (`:314-330`, hoje volume/frenagem/velocidade). A chuva **já** entra na probabilidade global de colisão (`weatherRisk = 1 + rain·2,4 + fog·1,4`, `incidents.ts:229`) e na gravidade (`+ rain·0,14`, `:248`); o termo `rain * 0,65` proposto deve ser só a **interação** buraco × chuva, para não contar a chuva duas vezes.
4. **Frotas de carga (`P_CARGO`) e priorização do recapeamento (`src/sim/cityhall.ts:68-72`):**
   - Em sinergia com o Plano C, vias degradadas encarecem o frete rodoviário por km (`1 + avgRouteWear * 0.40`) e aumentam risco de pane em caminhões. Pré-requisito: caminhões/vans `P_CARGO` não têm desgaste algum hoje e `pickBreakdownCandidate()` os ignora (desgaste `0`).
   - **Solução — frota por empresa:** `Building.fleetWear` na empresa que despacha a carga (a origem já vem no payload: `{ kind: P_CARGO, id: destino, aux: origem }`, `rail.ts:1002`). Cada viagem soma `km · (0.004 + avgRouteWear · 0.010) · massN`; `+0,02/dia` de envelhecimento; manutenção diária `fleet · 3 · priceIndex` sai da receita da empresa quando `fleetWear >= 0,40`, com renovação parcial em `>= 0,80` (custo de capital). `pickBreakdownCandidate()` passa a considerar caminhões/vans `P_CARGO` usando o `fleetWear` da empresa de origem.
   - **Desgaste da via por peso:** em `dayTick()` o termo `heavyNorm` (`e.sndMean[2] / 8`, `roads.ts:772`) passa a ser ponderado por eixo-padrão simplificado (lei da 4ª potência truncada: carro `1`, van `3`, ônibus `12`, caminhão `15`), mantendo o teto de `0,025/dia` — rotas de carga pesada pedem recapeamento antes.
   - Em `CityHall.daily()`, ordenar vias candidatas ao recapeamento por impacto real `e.wear * (1 + volNorm + (hasBusRoute ? 0.8 : 0))`. Hoje o filtro é `wear >= 0,45` e a ordem é `wear` desc → classe desc → id (`cityhall.ts:70-72`), com teto de 6 trechos/dia e orçamento `min(25% do caixa livre, 950)` (`:69,73-77`); a nova ordem só reordena esse conjunto. `volNorm` é calculado dentro de `dayTick()` e não fica salvo na aresta (persistir ou recalcular a partir de `e.volume`/`capacity()`), e `hasBusRoute` exige um índice aresta → linhas (hoje só existe o inverso, `l.edges`).
5. **Transparência na UI e Crônica:**
   - Inspetor de rua exibindo condição do pavimento (`Bom / Regular / Crítico`, `% desgaste` e impacto na velocidade/manutenção). O inspetor de aresta (`src/sim/hostApi.ts:128-150`) hoje expõe limite, V/C, volume, histórico, ruído e OD, **mas não `wear`**; o desgaste só chega ao cliente pelo `edgeView` do render (`roads.ts:1036`). O inspetor de UI mostra desgaste apenas do carro da família (`src/ui/inspector.ts`).
   - Crônica alertando quando a média de desgaste pavimentado ultrapassar `0,55` (aumento de panes e gasto em oficinas). Hoje o único evento ligado a pavimento é `road_maintenance`, emitido no recapeamento (`cityhall.ts:93-95`, no máximo 1 a cada 7 dias).

### 3. Roadmap Incremental do Plano D
- [ ] **Fase D1 — Acoplamento de Desgaste & Velocidade:** substituir `tripDirt` por `tripRoughness` em `citizens.ts`, acoplar `avgRouteWear` ao `fleetWear` em `transit.ts` e aplicar a penalidade de velocidade (teto `-20%`, ponderada por peso e velocidade) em `freeSpeed()` e no `vmax` do `Traffic`.
- [ ] **Fase D1b — Frota de carga (depois do Plano C1):** `Building.fleetWear` por empresa, panes de caminhão, frete encarecido por desgaste e desgaste da via ponderado por peso.
- [ ] **Fase D2 — Risco de Incidentes, Recapeamento Inteligente & UI:** integrar `e.wear` em panes/colisões (`incidents.ts`), atualizar a fila de prioridade de recapeamento (`cityhall.ts`), expor condição na UI e validar por testes determinísticos (`wear = 0,05` vs. `wear = 0,90`) mantendo verdes os gates de `tests/stabilityGates.test.ts` (hoje há **um** gate de 40 dias — "saúde de fluxo", `stabilityGates.test.ts:50-53` — e os demais rodam até o dia 20). Sugestão: depois do Plano C, um segundo gate de 40 dias para a economia (gasto de oficina por família e caixa das transportadoras dentro de faixas), porque o efeito do desgaste só aparece depois de semanas de jogo.

---

## Plano E — Mercado de Veículos: Concessionárias, Seminovos, Venda e Cadeia Automotiva

### 1. Objetivo
Evoluir o atual ciclo abstrato de compra/aposentadoria para um **mercado vivo de compra e venda de carros e motos (novos e usados)**. Estado atual verificado:
- **1ª compra** (`Economy.daily()`, `economy.ts:246-251`): família sem carro com `h.money > [1500, 2500, 4000][wealth]` compra com 10% de chance/dia por **`800` fixos** (sem `priceIndex`), recebendo `carVariant = 0` (vintage) na Era 0.
- **Renovação/aposentadoria** (`citizens.ts:769-796`): renova quando `carWear >= 0,80`, `carAge >= 42` dias ou (Era 1+, vintage com `>= 18` dias), por `[420, 680, 1100][wealth] × priceIndex` — o mesmo carro "renasce" com idade/km/desgaste zerados e novo `carVariant`; sem dinheiro e com `wear >= 0,96`, o carro é aposentado (`h.car = false`).
- **Perda total** (`incidents.ts:1277-1297`): reposição pelo mesmo preço da renovação (com `+100` de folga) ou perda do carro.
- **Para onde vai o dinheiro:** compra, renovação e reposição só debitam `h.money`, sem vendedor; a renovação soma `45%` em `gdpToday` (contabilidade, não caixa de ninguém). O único fluxo que já paga uma empresa é a manutenção (`55%` para uma "oficina" sorteada, `citizens.ts:758-761`).
- **Escala de tempo:** 1 dia de jogo = `DAY_SECONDS = 2400` s de movimento (40 min em 1×) e o ano tem 12 dias (`src/shared/constants.ts:1-7`); portanto `age / 45` na fórmula abaixo equivale a ~3,75 anos de jogo.
- Famílias podem **comprar novos** (em concessionárias ou importação), **comprar usados** mais baratos conforme sua faixa de renda e **vender seu veículo** quando trocam por um mais novo ou quando passam por aperto financeiro.
- O dinheiro da compra e venda **circula na economia local** (concessionárias, revendedoras de seminovos, montadoras/indústria automotiva e impostos) em vez de sumir de `h.money`.
- Os veículos usados **preservam identidade, idade, quilometragem, cor e desgaste** ao mudar de dono (total alinhamento com o Plano A: nenhum carro nasce do nada nem evapora sem motivo). Pré-requisito do Plano A: hoje o carro é um conjunto de campos do `Household` (`car`, `carLoc`, `carUser`, `carDriver`, `carAge`, `carKm`, `carWear`, `carVariant`, `carRepairUntil`, `citizens.ts:22-50`), sem id próprio, sem cor e sem distinção carro/moto; para mudar de dono, o veículo precisa virar entidade.

### 2. Componentes do Mercado de Veículos

#### A. Concessionárias e Revendedoras (`profile: 'dealer'` / `'usedDealer'`)
- **Decisão 12 — perfil comercial, não `KindDef` novo:** é um perfil de `com` (Plano C, item 4), Era 1+, em avenidas/coletoras de média ou alta acessibilidade. Só é sorteado em lotes com testada `>= 24 m` e área para o pátio; o render ganha o arquétipo `com.dealer` (showroom envidraçado + pátio frontal com âncoras `parkingBay` de uso `'display'`, Plano A) para exibir os carros à venda. Herda de `com` as regras de lucro, falência, impostos e empregos sem duplicar nada no catálogo.
- **Concessionária de novos:** compra veículos novos (`GoodId: 'vehicles'` no Plano C — produzidos por `factory` de alto porte/montadora local ou importados via rodovia/ferrovia/porto) e vende para famílias de renda média/alta e para a Prefeitura (renovação de ônibus/viaturas).
- **Revenda de seminovos / mercado secundário:** recebe veículos vendidos ou dados na troca por famílias, realiza revisão básica (reduzindo um pouco `carWear` se viável) e revende com desconto proporcional a idade/desgaste.
- **Reposição de estoque:** a quantidade a pedir (à fábrica local ou por importação) vem da regra de pedido do Plano F, com o bem `vehicles` (elasticidade alta: vendas caem rápido quando o preço sobe).

#### A2. Venda Direta entre Moradores (Decisão 13 — sim, desde a Era 0)
- **`UsedVehiclePool` da cidade:** quem quer vender anuncia o veículo no pool; o veículo **continua estacionado na vaga do vendedor** (estado `forSale` na entidade do Plano A), sem teleporte.
- **Compra:** uma família compradora escolhe no pool pelo preço e pela distância; o dinheiro vai do comprador para o vendedor, menos uma taxa de transferência para a Prefeitura (ex.: `3%`). Um adulto do domicílio comprador vai a pé ou de ônibus buscar o veículo e volta dirigindo — a troca de dono é visível no mapa.
- **Prazo:** a venda direta paga mais (ex.: `~95%` de `resaleValue`), mas demora (o anúncio pode ficar dias); a revenda (Era 1+) paga na hora (`~75–85%`). A partir da Era 1 as revendas compram anúncios parados há muito tempo e passam a concentrar a maior parte do volume, sem eliminar a venda direta.

#### B. Precificação Real de Compra, Troca e Revenda
- **Valor de mercado do veículo (`resaleValue`):** função contínua de categoria (`moto`, `hatch`, `sedan`, `suv`, `pickup`, `vintage`), `age`, `km`, `wear` e `priceIndex`. As categorias já existem como presets visuais (`VehicleId` em `src/shared/vehiclePresets.ts:3-22`) e são deriváveis do `carVariant` atual (`0 → vintage`; `1..11 → MODERN_CAR_POOL` = 4 `sedan`, 3 `hatch`, 2 `suv`, 2 `pickup`, `vehiclePresets.ts:50-55`); hoje `moto` só existe como `VType.Moto` sorteado por viagem e não tem preço base nem dono (com o Plano A3 vira veículo próprio):
  - `resaleValue = baseNewPrice * Math.max(0.12, (1 - wear * 0.65) * Math.exp(-age / 45))`
  - **Clássicos/Colecionáveis (detalhe charmoso):** um `vintage` bem conservado (`wear < 0,35` na Era 2+) mantém piso de valor maior em vez de zerar!
- **Fluxo na troca (upgrade/renovação):**
  - Quando uma família de renda alta/média troca um carro ainda utilizável (ex.: aos 18–30 dias de uso), **ela vende/entrega o usado na troca** abatendo `~75–85%` de `resaleValue` do preço do novo; o carro antigo entra no estoque de seminovos (mantendo seu `variant`, `color`, `age`, `km`, `wear`!).
  - **Solução para os limiares — manter os do código:** `0,80` continua sendo a troca obrigatória (`citizens.ts:770`) e `0,96` a sucata (`:783`). A diferença é o destino: entre `0,80` e `0,96` o carro vai para o pool de usados (comprador de renda baixa o leva barato, porque o `resaleValue` já desconta o desgaste); a partir de `0,96`, ou com perda total em colisão grave, vai para **sucata/desmanche** (valor residual `~5–8%`). Os `0,82`/`0,88` do rascunho saem do plano, e os gates de estabilidade não precisam ser recalibrados.
  - **Preço do novo — tabela única:** `vehiclePrice(cat) = BASE[cat] · priceIndex`, usado na 1ª compra, na renovação e na reposição por perda total. A renda passa a escolher a **categoria** (e novo ou usado), não o preço. Valores iniciais na escala atual: moto `260`, vintage `520`, hatch `640`, sedan `820`, pickup `980`, suv `1100`. Hoje a 1ª compra custa `800` fixos e a renovação `[420, 680, 1100] × priceIndex`, então renovar sai mais barato que comprar o primeiro carro na renda baixa.
- **Fluxo de venda por aperto financeiro:**
  - Se uma família fica com saldo negativo persistente (`h.money < -200` por vários dias ou após desemprego), pode **vender seu carro** (recebendo `resaleValue · 0,80` na hora numa revenda, Era 1+, ou anunciando no pool de moradores, mais lento e mais bem pago) e migrar para ônibus, bicicleta, caminhada ou comprar uma **moto usada barata**! Hoje não existe gatilho de aperto financeiro para o carro: `h.money` só bloqueia compra, renovação, manutenção (adiada, `+0,018/dia`) e o custo operacional da viagem.
- **Acesso à mobilidade para renda baixa/média:**
  - Famílias de renda baixa (`wealth = 0`) raramente compram carro zero km — compram **motos** ou **carros usados** das faixas mais altas no mercado de seminovos, criando uma pirâmide realista de frota por bairro (bairros nobres com SUVs/sedans novos; bairros populares com hatches/usados mais antigos e motos).
  - **Vários veículos por domicílio (Decisão 1):** cada adulto pode ter um veículo se a renda e o custo de estacionar perto de casa permitirem (Plano A, item 3). Quando o domicílio precisa de dinheiro, vende primeiro o veículo menos usado.

#### C. Integração com a Cadeia Produtiva (Plano C) e Vida Física (Plano A)
- **Pátio físico de concessionária (Plano A):** os carros em estoque de uma concessionária/revenda ficam **estacionados fisicamente** nas vagas `parkingBay` do pátio da loja com seus modelos reais (`vehicleGeom.ts`) e saem de lá quando comprados!
- **Abastecimento (Plano C):** concessionárias compram veículos novos de fábricas locais (se houver indústria avançada/montadora) ou importam pela rodovia/ferrovia/porto (pagando frete externo).
- **Frota pública:** compra de novos ônibus em `transit.ts` e viaturas de emergência passa a refletir custo real corrigido por `priceIndex` e pode beneficiar o comércio/indústria local. Hoje cada ônibus renovado custa `40` fixos (`busRenewalCostAcc`, `transit.ts:635`, aplicado só quando o ônibus volta à garagem) e viaturas de polícia/bombeiros/ambulância **não têm custo de aquisição** — só os prédios (`police`, `fire`, `hospital`/`clinic`) têm custo no catálogo.
- **Oficinas reais:** o procgen já desenha uma "Oficina mecânica" (`ind.workshop`, `industrial/generic.ts:242,683`) com elevador e pátio de carros. Com `Building.profile = 'workshop'` (Plano C, item 4) o sim sabe qual lote é oficina; ela vira o destino real de manutenção, reboque (Plano A) e revisão de seminovos.

### 3. Roadmap Incremental do Plano E
- [ ] **Fase E1 — Preço Único, Revenda & Venda entre Moradores (Era 0+):** `vehiclePrice(cat)`, `resaleValue`, `UsedVehiclePool` com o veículo parado na vaga do vendedor, venda por aperto financeiro, destino `0,80 → usados` / `0,96 → sucata`, taxa de transferência e preservação de identidade (`vtype`, `variant`, `color`, `age`, `km`, `wear`) entre donos (incluindo motos). **Depende** da entidade de veículo da Fase A1a.
- [ ] **Fase E2 — Concessionárias & Cadeia Automotiva (Era 1+):** perfis `dealer`/`usedDealer` de `com` com o arquétipo `com.dealer`, estoque físico no pátio (Plano A), receita real de compra/venda no caixa das empresas e impostos, reposição pelo Plano F e acoplamento com `factory`/importação (Plano C).

---

## Plano F — Modelo Linear de Decisão das Empresas (Indústria, Comércio, Serviços)

> **Status:** abordagem aprovada em 2026-12-10 (demanda linear `D̂(p) = a − b·p`, custo em degraus estoque → local → importação, escolha do degrau de maior lucro).

### 1. Objetivo
Responder à Decisão 7 — *quando falta insumo, a indústria importa ou reduz a produção?* — com um modelo **barato e determinístico** em que a escolha depende da demanda esperada e da sensibilidade ao preço, e usar o mesmo modelo no comércio e nos escritórios. Não precisa ser fiel à realidade; precisa alocar recursos de forma coerente e explicável:
- cada empresa, uma vez por dia, decide **quanto** produzir/vender, **de onde** abastecer (estoque próprio, fornecedor local, importação), **por quanto** vender e **para onde** (mercado local ou exportação);
- tudo em forma fechada (fórmulas diretas sobre no máximo 4 faixas de custo), sem otimizador nem iteração;
- os limiares fixos do Plano C (`> 80–90%`, `> 65%`) e, aos poucos, os pools fixos do `runMarket()` viram consequência desse modelo.

### 2. Estado Atual no Código
- **Receita sem produto:** indústria fatura `trabalhadores · 75 · priceIndex · bônus` (`economy.ts:271`), escritório `Σ (70 + edu · 45) · priceIndex` (`:272`) e comércio `trabalhadores · 25 · priceIndex` mais o gasto dos clientes (`:273`). Nenhuma empresa tem preço, insumo, fornecedor ou demanda própria.
- **Demanda só agregada:** `Economy.computeDemand()` (`economy.ts:316-345`) calcula `d.com`, `d.ind` e `d.off` por razões de população; `runMarket()` (`world.ts:1208-1241`) escolhe o tipo industrial num pool fixo por era/vocação (`['farm', 'farm', 'foodPlant', 'warehouse']` ou `['factory', 'warehouse', 'foodPlant', 'farm']` + `factory`/`steelMill` na Era 1+).
- **Sinais aproveitáveis:** `unservedShopping` (compras não atendidas, `economy.ts:17`), `b.revenue`/`b.customers` por prédio, `badDays`/falência (`:279-280`) e `priceIndex` (`:287`).

### 3. O Modelo (por empresa `f` e bem `g`)

#### 3.1 Demanda linear esperada
`D̂(p) = max(0, a − b · p)` — quanto a empresa espera vender por dia ao preço `p`.
- **Sensibilidade ao preço (`b`):** vem de uma tabela de elasticidade por bem, `b = ε · D_ref / p_ref`. Valores iniciais: `food 0,3`, `agri 0,2`, `ore 0,2`, `steel 0,2`, `goods 0,8`, `electronics 1,3`, `vehicles 1,6`, `services 0,6`. Com concorrentes no raio de atendimento, a demanda da empresa fica mais sensível: `ε_f = ε_g · (1 + 0,5 · concorrentes)`.
- **Nível da demanda (`a`):** aprendido por média móvel diária. Com vendas `q` ao preço `p` ontem, `a_obs = q + b · p` e `a ← 0,7 · a + 0,3 · a_obs`. Quando faltou estoque, `q` inclui a demanda perdida (clientes que não acharam o bem, como `unservedShopping` já faz), senão o modelo aprenderia que "ninguém quer" justamente o que acabou.
- **Ponto de partida:** empresa nova começa com `a` estimado pela área de atendimento (população × fatia de gasto do bem ÷ concorrentes, no comércio; pedidos recebidos pelos fornecedores do mesmo bem, na indústria).

#### 3.2 Custo por faixa (ordem de mérito do abastecimento)
Para cada insumo, as fontes são ordenadas pelo custo entregue por unidade:
1. **estoque próprio** (já pago);
2. **fornecedor local:** `preço de fábrica + frete(distância, congestionamento, desgaste da via)` (frete do Plano C, desgaste do Plano D), limitado ao estoque dele;
3. **importação:** `preço mundial · priceIndex + frete externo do gateway + tarifa`, sem limite de quantidade, mas com prazo de entrega (rodovia mais lenta e cara; terminal, porto e aeroporto mais baratos, quando construídos).

Somando o custo de produção por unidade (salários ÷ produtividade), isso dá uma curva de custo em degraus: `c_1 ≤ c_2 ≤ c_3`, cada faixa com sua capacidade. A capacidade da fábrica (`trabalhadores · produtividade`) corta a curva.

#### 3.3 Decisão do dia (no máximo 4 avaliações)
Para cada faixa `k` (usar as fontes até `k`):
1. **Preço:** `p_k = clamp((a/b + c_k) / 2, max(1,05 · c_k, p_x), 1,40 · c_k)` — o preço ótimo de uma demanda linear, com margem entre `5%` e `40%` e nunca abaixo do preço líquido de exportação `p_x` (não vale vender aqui mais barato do que lá fora).
2. **Venda local:** `q_k = min(Q_k, D̂(p_k))`, onde `Q_k` é a quantidade disponível usando as fontes até `k`.
3. **Exportação:** se `p_x > c_k` e há gateway (Plano C, item 5.B), exporta `x_k = Q_k − q_k`.
4. **Lucro:** `π_k = p_k · q_k + p_x · x_k − custo das unidades usadas (das faixas mais baratas primeiro) − custo fixo`.

A empresa escolhe o `k` de maior `π_k`. Se nenhum cobre o custo variável, produz o mínimo (mantém a planta; a falência continua pela regra de `badDays`). A saída do dia é: quantidade a produzir, preço, pedido por fonte (os pedidos locais viram caminhões `P_CARGO`; o de importação, caminhões entrando pelo gateway) e quantidade a exportar.

**Como isso responde à Decisão 7:**
- **Siderúrgica sem minério local:** a única faixa é a importação. Se o preço que a demanda de aço sustenta cobre `c_imp`, ela importa e mantém a produção; se não, a melhor faixa é produzir pouco ou nada.
- **Sensibilidade ao preço decide:** bem pouco sensível (`food`, `ε = 0,3`) repassa o custo do insumo importado e continua produzindo; bem muito sensível (`electronics`, `ε = 1,3`) perde vendas se subir o preço, então reduz a produção.
- **Insumo local parcial:** a fábrica de alimentos usa primeiro a `agri` das fazendas próximas e só importa o resto se a unidade extra ainda der lucro.
- **Saturação vira exportação:** quando a demanda local já não paga a próxima unidade melhor que `p_x`, o excedente sai pelo gateway — sem limiar fixo.

#### 3.4 Comércio
- Mesmo modelo, em que "produzir" é revender: as fontes são fábricas/armazéns locais ou importação, e o custo de produção é o salário da loja.
- **Pedido de reposição:** `pedido = D̂(p) · (prazo de entrega + 1 dia de segurança) − estoque − pedidos a caminho`, feito à fonte mais barata com estoque. Concessionárias (Plano E) usam a mesma regra com o bem `vehicles`.
- **Estoque parado:** se o estoque passa de 3 dias de `D̂`, o preço cai até `max(c, p_x)` (liquidação) antes de qualquer novo pedido.
- **Perfil da loja (Plano C, item 4):** o sorteio do perfil de uma loja nova usa o `unmetProfit` (item 3.6) de cada ramo no bairro.

#### 3.5 Escritórios e serviços
- O bem é `services`, sem insumo físico: a capacidade é `Σ produtividade dos trabalhadores` (que já depende de `edu`, como em `economy.ts:272`).
- **Demanda:** `a` cresce com população × escolaridade no raio de atendimento e com o número de empresas da cidade (serviços entre empresas: contabilidade, logística, TI).
- **Decisão:** contratar enquanto o lucro de mais um trabalhador (`(p − c) · produtividade`) passa do salário; demitir/encolher quando fica abaixo por vários dias.

#### 3.6 Sinais de investimento (substituem os pools fixos)
- Cada empresa informa quanto ganharia com **uma unidade a mais de capacidade** (`p − c` quando a capacidade é o limite, `0` se não é) e quanto da demanda ficou sem atender.
- Somando por bem e por região: `unmetProfit[g]` = lucro perdido por falta de capacidade + economia possível ao trocar importação por produção local (`(c_imp − c_local_estimado) · quantidade importada`).
- `runMarket()` passa a sortear o tipo industrial/comercial com peso proporcional a `unmetProfit` (com um piso pequeno para manter a variedade), no lugar dos pools fixos. É isso que faz surgir a `mine` quando o minério importado sai caro, ou o `mall` quando sobra demanda de `goods`/`electronics` (Plano C, item 2a).
- `d.com`/`d.ind`/`d.off` continuam controlando o **volume** de obras em F1 e passam a ser derivados desses sinais em F2.

### 4. Custo Computacional e Dados
- Por empresa e bem: `a`, `b`, `p`, estoque, pedidos a caminho, vendas (média), demanda perdida (média), capacidade-sombra — 8 `Float32`. Com até 6 bens por empresa, 48 floats; 5.000 empresas ≈ 1 MB.
- Processamento: uma vez por dia, `O(empresas · bens · fontes)` com no máximo 4 fontes; os 3 fornecedores mais próximos de cada bem ficam em cache e são recalculados semanalmente ou quando um fornecedor abre/fecha.
- **Determinismo:** nenhum sorteio dentro do modelo; empates resolvidos pelo `id`. O mesmo mapa e a mesma semente dão as mesmas decisões, como os testes atuais exigem.
- **Calibração:** os preços de referência são ajustados para que, sem choques, a receita média por trabalhador fique perto da atual (`75 · priceIndex` na indústria, `25 · priceIndex` + gasto no comércio), para não desequilibrar os gates de estabilidade.

### 5. Transparência
- **Inspetor — "Por que importou?":** tabela da empresa com as fontes e seus custos, a faixa escolhida, o preço, a demanda esperada `D̂(p)` e o lucro estimado das alternativas (ex.: *importar: +120/dia · reduzir: +45/dia*).
- **Crônica:** eventos como *"Siderúrgica Aurora reduziu a produção: minério importado ficou caro"* ou *"Fábrica de alimentos começou a exportar pela rodovia"*.

### 6. Integração com os Outros Planos
- **Plano C:** fornece os bens, estoques, frete e gateways; o Plano F decide os fluxos. Os limiares fixos viram travas de segurança.
- **Plano D:** o desgaste das vias entra no frete local; via ruim pode tornar a importação por trilho mais barata que o fornecedor da cidade, ou reduzir a produção.
- **Plano E:** concessionárias repõem estoque pela regra do item 3.4 (bem `vehicles`, alta sensibilidade ao preço).
- **Plano A:** os pedidos viram caminhões e vans reais, que precisam de docas e vagas de carga.

### 7. Por que linear e não algo mais fiel
- Um otimizador (programação linear por empresa ou equilíbrio geral da cidade) acertaria melhor os preços, mas custa mais por dia, é difícil de depurar e pode oscilar. O modelo linear em faixas cabe em poucas linhas, roda em microssegundos por empresa e cada decisão pode ser explicada no inspetor com 3 números.
- Se a sensibilidade fixa da tabela ficar artificial, a F3 permite estimar `b` por empresa com regressão linear recursiva (3 floats a mais), limitada a `±50%` do valor da tabela.

### 8. Roadmap Incremental do Plano F
- [ ] **Fase F1 — Indústria e comércio com sensibilidade fixa (junto com C1/C2):** `src/sim/firmModel.ts` com `D̂(p)`, aprendizado de `a`, curva de custo em faixas, decisão importar × reduzir × exportar, pedido de reposição do comércio e preços. Os limiares do Plano C viram travas. Testes determinísticos: siderúrgica sem minério com aço caro importa e com aço barato reduz; com o mesmo choque de custo, `food` importa mais que `electronics`; saturação gera exportação; a mesma semente dá as mesmas decisões.
- [ ] **Fase F2 — Sinais de investimento e serviços:** `unmetProfit` guiando o `runMarket()` (inclusive o peso de `mine` e `mall`), modelo de escritórios/serviços, `d.*` derivados dos sinais e preços médios alimentando o `priceIndex`.
- [ ] **Fase F3 — Ajuste fino e transparência:** `b` por regressão linear recursiva (opcional), inspetor "Por que importou?", crônicas e um gate econômico de 40 dias.

---

## Sinergia entre os Planos A, B, C, D, E e F

Os seis planos formam um ecossistema urbano coeso no *Cidade Viva*:
- **Plano B + Plano A:** com lotes nivelados à altura da calçada (`padY ≈ streetY + 0,15 m`) e margem plana contínua de `1–2 m`, entradas de garagem, pátios de estacionamento e rampas de subsolo conectam no **mesmo nível da rua**, viabilizando estacionamento visual realista (Plano A1–A2) e futuras manobras suaves de carros e motos cruzando a calçada (Plano A4) sem degraus artificiais.
- **Plano C + Plano A:** o aumento real de vans/caminhões de abastecimento (`warehouse → comércio`, `indústria → terminal/rodovia`) cria demanda concreta por **docas de carga** separadas das vagas de clientes/funcionários nos lotes comerciais e industriais (Plano A3–A4), além de tornar o congestionamento viário um fator econômico tangível.
- **Plano D + Planos C e E:** vias mal conservadas (`REdge.wear`) aceleram `carWear`/`fleetWear`, encarecem o frete industrial (Plano C), aumentam gastos em oficinas e encurtam a vida útil da frota — elevando a demanda por renovação e desvalorizando o preço de revenda no mercado de usados (Plano E), enquanto dão retorno econômico direto ao recapeamento da Prefeitura.
- **Plano E + Planos A e C:** veículos mantêm a mesma identidade física ao passar da fábrica/importação → pátio da concessionária → 1º dono → revenda de seminovos → 2º dono → sucata, fechando de ponta a ponta a conservação física e econômica dos automóveis e motos da cidade.
- **Plano F + Planos C, D e E:** o Plano C dá os bens, estoques, frete e gateways; o Plano F decide o que fazer com eles (produzir, importar, reduzir, exportar, repor, expandir). O desgaste das vias (D) encarece o frete local e muda essas decisões; as concessionárias (E) repõem estoque pela mesma regra.
- **Ordem de dependência sugerida:**
  1. **Em paralelo, sem dependências:** D1 (só fatores sobre campos existentes, menor risco) e B1 (`baseHeights` + `PadRegistry`).
  2. **Veículos:** A1a (entidade de veículo) → E1 (preço único, revenda, venda entre moradores) e A1b (vagas, meio-fio, cívicos, vários veículos) → A2 → A3.
  3. **Economia:** C1 (bens, estoque, `P_CARGO` real, `Building.profile`, `mine`/`mall`) → F1 (decisão importar × reduzir × exportar) → C2 (frete e gateways) → F2 (sinais de investimento, serviços) → C3/F3.
  4. **Cruzamentos:** D1b (frota de carga) depois de C1; E2 (concessionárias) depois de A1b + C1 + F1; B2/B3 depois de B1 (B2 melhora as vagas da A1b, mas não as bloqueia).

---

## Revisão contra o código e soluções (2026-12-10)

Achados que mudam premissas dos planos e a solução adotada para cada um (detalhes e referências nas seções correspondentes):

| # | Achado no código | Solução proposta | Fase |
|---|---|---|---|
| 1 | **Tipos órfãos:** `mine`, `mall`, `port` e `airport` têm `KindDef` (`src/shared/catalog.ts`) e geometria, mas nenhum caminho da simulação os constrói (`runMarket()`, propostas da `CityHall`, `World.extraProjects` = `Rail.projects()` + `Happenings.projects()`, eventos e fundação). A cadeia `mine → steelMill`, os gateways e o "Shopping Center" não existem em jogo. | Caminhos de construção (Plano C, item 2a): jazidas geradas no mapa + `mine` no `runMarket()`; `mall` na Era 2+ por população e demanda; `port` pela Prefeitura em mapas `litoral`; `airport` na Era 3 por população/turismo/exportação de alto valor. O peso de cada tipo passa a vir do lucro não atendido (Plano F). | C1, C2, F2 |
| 2 | **Carga decorativa:** `P_CARGO` sai por timer sem olhar estoque e é ignorado na chegada (`World.vehicleArrived()` → `Services.arrived()`); `stockIn`, `stockOut` e `exportDemand` são campos mortos. | Novo ramo de `P_CARGO` em `vehicleArrived()` que transfere estoque e receita; as viagens passam a nascer dos pedidos do Plano F. A infraestrutura de spawn/rota (`cargoFlows`) é reaproveitada. | C1, F1 |
| 3 | **Render decide o ramo:** o arquétipo de `com` (loja, lanchonete, posto, magazine…) e de `ind` (uma `factory` da Era 0 pode virar `ind.workshop`, "Oficina mecânica") é sorteado no render pelo `seed`; o sim não conhece o ramo. | `Building.profile` decidido no sim e enviado no `BuildingView`; tabela única `src/shared/retail.ts` (estoque + arquétipos permitidos + nome); `resolve.ts` sorteia só dentro da lista do perfil, com `com.shop` de reserva. | C1 |
| 4 | **Margem de platô já existe** (`1,4 m` / `2,2 m` em `gradeBuilding()`); o problema é a cota (`padY` pela encosta + `footY` pelo máximo) e a composição destrutiva. | `padY` ancorado na testada da rua, recomposição a partir de `baseHeights` e margem contínua (Decisão 4). | B1 |
| 5 | **Grade fina só no render:** o patch de `1,25 m` de `setCuts()` é exclusivo do render; o sim só amostra `12,5 m`, e o diff manda o `heights` inteiro. | `surfaceY()` analítico em `src/shared/terrainPads.ts` (relevo grosso + platôs, vias e cruzamentos como primitivas), usado pelo sim e pelo render; tesselação urbana em `1,25 m`; diff por eventos de platô. | B2 |
| 6 | **Identidade de veículo parcial:** cor muda por slot de tráfego, motos são sorteadas por viagem (`8%`), não há id; demolição, pane, acidente e `switchToWalk` teleportam o carro para casa. | Entidade de veículo em `src/sim/vehicles.ts` (id, dono, tipo, modelo, cor, desgaste, vaga), cor no snapshot, motos como veículos próprios. Fim dos teleportes: meio-fio mais próximo, vaga livre a até 250 m após demolição, guincho até uma oficina real. | A1a, A2, A3 |
| 7 | **Garagem fechada inalcançável:** `house()` só desenha garagem com `L >= 3`, mas casas só recebem `res` N1–N2. | O `parkingSpec` do sim decide a garagem por largura útil, renda e era, sem depender do nível; `house()` desenha quando `enclosedCap > 0`. | A1b |
| 8 | **Velocidade por desgaste no lugar errado** (`speedLimit()` é o limite sinalizado); chuva já entra no risco global; caminhões não têm desgaste nem panes. | Fator em `freeSpeed()` e no `vmax` do `Traffic`, teto `-20%` ponderado por peso do veículo e velocidade da via (Decisão 11); só a interação buraco × chuva; `Building.fleetWear` por empresa e panes de caminhão. | D1, D1b, D2 |
| 9 | **Tetos de veículos inativos:** `Traffic.capacityLeft` e `Peds.capacityLeft` retornam `1e9`, então as guardas `< 400` (carga) e `> 60` (carros) nunca disparam; o único teto real é `World.lodAllowsVehicle()` (1.800–3.000). | Calcular `capacityLeft()` de verdade a partir do mesmo orçamento do `lodAllowsVehicle()`, para as guardas voltarem a valer antes de os Planos A (vários veículos) e C (carga real) aumentarem a frota. Carga acima do teto espera na fila; o prazo de entrega do Plano F absorve o atraso. | A1b, C1 |
| 10 | **Contagens:** 61 tipos no catálogo, 15 em `PROCGEN_KINDS`, 46 na geometria legada; um único gate de estabilidade de 40 dias. | Texto corrigido. Os 46 tipos legados ganham pátios simples (Decisão 3). Sugerido um segundo gate de 40 dias, econômico, depois do Plano C. | A1b, D2, F3 |

---

## Decisões (registradas em 2026-12-10)

As 13 perguntas que estavam em aberto foram respondidas; a tabela registra a resposta e onde ela mudou o plano.

| # | Pergunta | Decisão | Consequência no plano |
|---|---|---|---|
| 1 | Motos na família: um veículo por domicílio ou carro e moto? | Pode ter vários, conforme a capacidade de estacionar; a casa não precisa guardar todos, mas cada veículo precisa parar em algum lugar. | Entidade de veículo com `Household.vehicles[]`; quantidade limitada por renda e custo de estacionar a até 250 m; excedente no meio-fio ou em vaga próxima (Plano A, item 3; Fases A1a/A1b; Plano E, venda do veículo menos usado). |
| 2 | Meio-fio já na Fase 1? | Sim. | Vagas paralelas derivadas por aresta elegível num `ParkingIndex` (Plano A, item 6; Fase A1b). |
| 3 | Prédios cívicos na Fase 1? | Sim. | Pátios simples com âncoras `use: 'fleet'` nos 46 tipos de `buildingGeom.ts` (Plano A, item 5; Fase A1b). |
| 4 | Margem plana: proporcional ou fixa? | A escolha ficou com a revisão. | Recomendação: proporcional e contínua, `clamp(1,4 + (max(w, d) − 20) · 0,03, 1,4, 2,2)`, validada contra `1,5 m` fixo no workbench (Plano B, item 3B.2; Fase B1). |
| 5 | Ruas muito íngremes: recusar o lote ou degrau/muro? | Construir fundação para vencer o desnível, com custo crescente pelo peso suportado e pelo tamanho. | Fundação em 3 faixas (talude, arrimo, embasamento/pilotis), custo por desnível × área × carga, plinto paramétrico e termo de custo no `siting.ts` (Plano B, item 3B.3; Fase B3). |
| 6 | Após demolição: manter platô ou restaurar? | Restaurar suavemente. | Remove o platô, recompõe de `baseHeights` preservando vias e vizinhos, transição de 2–3 s no render (Plano B, item 3D; Fase B3). |
| 7 | Falta de matéria-prima: importar ou reduzir? | Decidir por um modelo linear barato de demanda esperada e sensibilidade ao preço, generalizado a comércio e escritórios. Modelo proposto aprovado. | Novo **Plano F** (demanda linear, custo em faixas, decisão importar × reduzir × exportar); os limiares fixos do Plano C viram travas. |
| 8 | O perfil da loja também define o nome? | Sim. | `Building.profile` no sim define estoque, arquétipos e nome, também para `ind` (Plano C, item 4; Fase C1). |
| 9 | Exportação rodoviária desde a Era 0? | Sim, mas o terminal ferroviário precisa ser construído. | Gateway rodoviário via `entryNode()` desde a Era 0; trilho só com `freightTerminal` físico, cuja proposta passa a contar a economia de frete (Plano C, item 5.B; Fase C2). |
| 10 | Tipos órfãos (`mine`, `port`, `airport`, `mall`)? | Incluir. | Caminhos de construção para os quatro (Plano C, item 2a; Fases C1, C2, F2). |
| 11 | Penalidade de velocidade: `-20%` ou mais forte? | Manter `-20%`, considerando velocidade e peso. | `1 − 0,20 · s · k`, com `k` por peso do veículo e velocidade da via; teto só no pior caso (caminhão na via expressa) (Plano D, item 3; Fase D1). |
| 12 | Concessionária: perfil comercial ou `KindDef` próprio? | Perfil comercial. | `dealer`/`usedDealer` como perfis de `com`, lote grande e arquétipo `com.dealer` (Plano E, item 2.A; Fase E2). |
| 13 | Venda direta entre moradores? | Sim. | `UsedVehiclePool` desde a Era 0, com o veículo parado na vaga do vendedor; revendas assumem a maior parte do volume a partir da Era 1 (Plano E, item 2.A2; Fase E1). |
