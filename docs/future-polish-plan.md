# Planejamento Futuro — Polimento de Vida nas Edificações & Platôs de Terreno

> **Status:** Apenas planejamento arquitetural (sem desenvolvimento iniciado).
> **Base analisada:** `master` (`89f7144`), após integração da Frente 5 (`procgen-buildings`, lotes rentes à calçada e desapropriação financiada em dívida).

Este documento consolida duas frentes futuras de polimento visual e de simulação urbana no *Cidade Viva*:
1. **[Plano A](#plano-a--vida-veicular-nas-edificações-garagens-subsolo--estacionamento-físico)** — conservação física de carros e motos, limite real de vagas por edifício, estacionamento subterrâneo em alta densidade, reuso dos modelos de `vehicleGeom.ts` e preparação para animação de estacionamento.
2. **[Plano B](#plano-b--terraplanagem-de-platôs-planos-12-m-nivelados-à-altura-da-rua)** — terreno aproximadamente plano sob e ao redor (`1–2 m`) de cada edificação, união de platôs entre construções próximas e alinhamento estrito à cota da rua.

---

## Plano A — Vida Veicular nas Edificações, Garagens, Subsolo & Estacionamento Físico

### 1. Objetivo e Regra de Ouro
- **Conservação física total:** nenhum carro ou moto desaparece sem motivo — todo veículo motorizado existe sempre em um lugar físico identificável (vaga de superfície, garagem fechada, subsolo, meio-fio, oficina ou em circulação).
- **Limite real de capacidade:** cada edificação comporta apenas o número de automóveis/motos compatível com sua tipologia, porte, era e infraestrutura.
- **Modelos unificados:** substituir os carros estáticos de caixinha do `procgen-buildings` pelos modelos 3D reais já estabelecidos em `src/render/vehicleGeom.ts` e `src/shared/vehiclePresets.ts`.
- **Estacionamento subterrâneo realista:** presente sobretudo em edifícios de alta densidade (torres, grandes escritórios, hotéis, shoppings, hospitais, estádios), ausente em casas/sobrados/comércio de rua/informais e restrito por água/alagamento.
- **Preparação para o futuro:** já registrar âncoras geométricas compatíveis com animação futura de carros e motos entrando/saindo da vaga ou da rampa subterrânea.

### 2. Lacunas Atuais Identificadas no Código
- **Carros estáticos baked na malha:** `car()` (`src/render/procgen/grammar/props.ts:82`) e `parking()` (`src/render/procgen/grammar/site.ts:30`) emitem caixas estáticas sem vínculo com os veículos reais nem com `vehicleGeom.ts`.
- **Desaparecimento visual ao estacionar:** `Citizens.arrive()` (`src/sim/citizens.ts:654-680`) já rastreia `h.carLoc = dest`, mas `traffic.despawn()` remove o veículo da cena sem instanciá-lo estacionado e sem respeitar teto de vagas do prédio.
- **Moto sem identidade persistente:** `Citizens.startTrip()` (`src/sim/citizens.ts:545`) sorteia `VType.Moto` (`r.chance(0.08)`) na saída da viagem, fazendo o veículo do domicílio alternar entre carro e moto.
- **Teletransporte em congestionamento:** `Citizens.switchToWalk()` (`src/sim/citizens.ts:640-646`) devolve o carro abandonado direto para `h.home` em vez de estacioná-lo nas proximidades.

### 3. Máquina de Estados Fechada de Veículos Privados

Cada veículo privado possui identidade persistente (`id`, `vtype: VType.Car | VType.Moto`, `variant`, `color`, `ownerHousehold`, `age`, `km`, `wear`) e permanece sempre em exatamente **1 de 5 estados físicos**:

| Estado | Onde está fisicamente | Renderizado em 3D? |
|---|---|---|
| `SURFACE_BAY` | Vaga descoberta no lote (recuo frontal, garagem aberta, pátio/estacionamento) | **Sim** (modelo real de `vehicleGeom.ts`, faróis apagados) |
| `ENCLOSED_GARAGE` / `UNDERGROUND` | Garagem térrea fechada (portão) ou subsolo de prédio denso | **Não** (oculto por motivo físico real, contabilizado na lotação do prédio) |
| `CURB_BAY` | Estacionado paralelo ao meio-fio em rua local/coletora | **Sim** (modelo real encostado na guia) |
| `IN_TRANSIT` | Circulando em `Traffic` (ou em manobra `MANEUVER_IN`/`OUT` na Fase 4) | **Sim** (`AgentsLayer`) |
| `WORKSHOP` | Em manutenção (`carRepairUntil > w.t`) em oficina/comércio | **Sim** (ou dentro da oficina) |

**Invariantes anti-sumiço:**
- Identidade visual 1:1 entre estacionado e em movimento (`pickVehiclePreset` + cor persistente por veículo).
- Sem teleporte em `switchToWalk()`: estacionar em vaga/meio-fio próximo antes de seguir a pé e registrar o local para o dono buscar na volta.
- Em demolição (`src/sim/citizens.ts:260`): redistribuir veículos estacionados para vagas livres vizinhas/meio-fio ou gerar retorno para casa.
- Em viagens virtuais sob alta população: priorizar orçamento de veículos físicos perto da câmera e manter a conservação 1:1 (sai da vaga na partida, ocupa vaga no destino na chegada).

### 4. Capacidade de Vagas e Regra de Estacionamento Subterrâneo

| Categoria / Densidade | Vagas de Superfície | Garagem Fechada / Subsolo | Restrições / Regras |
|---|---|---|---|
| **Informal (`informal`)** | 0–1 (moto / recuo mínimo) | **0** | Depende de meio-fio ou transporte coletivo |
| **Residencial baixo (`res` N1–N2)** | 1–2 no recuo (`driveway`) | N1–N2: **0** · N3: **1–2** garagem térrea fechada (`residential-low.ts:160`) | Limite rígido por porte do lote |
| **Residencial médio (`res` N3, `wallToWall`)** | 0–4 nos fundos (se houver pátio) | **0** na Era 0–1 · **2–6** em garagem térrea (`ground: 'garage'`) na Era 2+ | Sem subsolo na maioria dos lotes |
| **Alta densidade (`res` N4–N5, `off` N3+, `hotel`)** | 0–8 (embarque/visitantes) | **Subsolo real**: `1..3` pavimentos conforme `floors` e `era >= 2` (~1 vaga por `35–42 m²` por subsolo) | **Bloqueio geotécnico:** área `flood` ou cota muito próxima de `seaLevel` impede ou limita escavação de subsolo |
| **Comércio de rua (`com` N1–N2, `restaurant`, `souvenir`)** | 0–6 (conforme recuo/pátio) | **0** | Depende de meio-fio e fluxo de pedestres |
| **Grandes geradores (`mall`, `techPark`, `hospital`, `university`, `stadium`, `airport`)** | Amplo pátio (`parking()`) | Subsolo em `mall` N2+, `hospital`, `techPark` e `stadium` modernos | Separação entre clientes/funcionários e viaturas/docas |
| **Industrial (`factory`, `warehouse`, `foodPlant`, `steelMill`)** | Pátio de funcionários | **0** | Docas de caminhão separadas das vagas de passeio |
| **Motos** | 2–3 motos por vaga de carro ou mini-vagas (`1,1 × 2,4 m`) | Fração `0,35` de vaga no subsolo | Vantagem orgânica no centro saturado |

**Visual do subsolo:** nos arquétipos de alta densidade (`residential-high.ts`, `office.ts`, `commercial.ts`), adicionar boca de rampa descendente discreta com cancela/faixa zebrada e interior escuro embutido no embasamento de 12 m já existente em `src/render/buildingAdapter.ts`.

### 5. Contrato Técnico (`procgen-buildings`, Worker e Renderizador)
1. **Hook `skipCars?: boolean` no `procgen-buildings`** (`types.ts`, `resolve.ts`, `grammar/props.ts`, `grammar/site.ts`), espelhando `skipPeople`:
   - Suprime as caixas estáticas de `car()` sem alterar o stream de RNG (fachadas 100% preservadas), mantendo as faixas pintadas no asfalto.
   - Emite novas âncoras em `meta.anchors`:
     - `parkingBay`: `{ pos, rotY, vehicleClass: 'car' | 'moto', zone: 'driveway' | 'lot' }`
     - `garagePortal`: `{ pos, rotY, portalType: 'enclosed' | 'underground', capacityHint }`
     - `drivewayExit` *(preparação para animação futura)*: ponto na divisa frontal (`z = D/2`) ligando o acesso do lote ao meio-fio.
2. **Módulo compartilhado `src/shared/parkingSpec.ts`** (sem Three.js/DOM):
   - Calcula deterministicamente `(surfaceCarCap, surfaceMotoCap, enclosedCap, undergroundCap)` no Worker com a mesma fórmula de grade de `parking()` (`floor(w / 2.6) * rows` + driveways), garantindo paridade exata entre limite simulado e vagas desenhadas na malha.
   - Extensível aos 36 prédios cívicos/legados (`src/render/buildingGeom.ts`) para viaturas, ambulâncias e visitantes.
3. **Protocolo e Renderização de Alta Performance**:
   - **Zero overhead em 60 Hz:** veículos estacionados sincronizados via diffs discretos em `WorldDiff` (`parkedAdd` / `parkedRemove`), nunca no `Snapshot.veh`.
   - **Instancing + LOD agressivo:** camada dedicada (`ParkedVehiclesLayer` ou extensão de `src/render/agentsLayer.ts`) reutilizando as geometrias de `vehicleGeom.ts` com `glow = 0` (faróis apagados), atualização de matrizes apenas sob demanda e corte de distância agressivo (`high < 50 m`, `med < 130 m`, `low < 240 m`, culled `> 240 m`).
   - **Inspeção na UI:** painel do edifício exibindo lotação real (ex.: *`6/8 vagas de superfície · 34/40 subsolo`*) e clique no veículo estacionado apontando para a família proprietária.

### 6. Emergência na Simulação e Escolha Modal
1. **Ordem de estacionamento no destino:** vaga privativa (se casa) → vaga de superfície/subsolo do destino → meio-fio na mesma rua (`Local`/`Collector`, fora de pontes, faixas BRT, esquinas e guias rebaixadas) → transbordo em raio de até `250 m` + trecho final a pé (`ST_WALK`).
2. **Retroalimentação modal (`src/sim/citizens.ts:517-535`):** saturação `> 85%` no centro eleva `parkCost` e tempo de busca/caminhada, incentivando transição orgânica para moto, ônibus/BRT, metrô e caminhada — e abrindo espaço para edifícios-garagem emergentes no futuro.

### 7. Preparação para o Futuro (Fase 4 — Animação de Manobra)
Deixar os 3 pontos por âncora desde a Fase 1 evita qualquer retrabalho futuro:
```text
[Faixa da rua: curbPoint] ──(cruza calçada devagar, cede a pedestres)──► [Acesso/Corredor: apronPoint] ──► [Vaga / Rampa Subsolo: bayPose]
```
- **Entrada (`MANEUVER_IN`, ~2,5–4 s):** curva suave (Bézier / arco de Ackermann respeitando raio mínimo ~5 m para carro e ~2,2 m para moto), seta ligada, luz de ré se estacionar de ré, ou descida pela rampa de `-12°` até cruzar o portal escuro do subsolo.
- **Saída (`MANEUVER_OUT`):** acende faróis, verifica pedestres na calçada e brecha na faixa (`Traffic`), entra diretamente no fluxo.
- **Limitação por distância & anti-colisão:** ativo apenas perto da câmera (`< 160 m`); trava simples `apronLock` por portal/driveway (1 veículo manobrando por vez).

### 8. Roadmap Incremental do Plano A
- [ ] **Fase A1 — Identidade + Vagas nos Lotes + Modelos Reais:** `skipCars` + âncoras `parkingBay`/`garagePortal`, identidade persistente carro/moto/cor por domicílio, limites por edifício (superfície, garagem fechada, subsolo em alta densidade), render instanciado via diff incremental e exibição no painel do edifício.
- [ ] **Fase A2 — Meio-fio, Transbordo e Escolha Modal:** vagas paralelas no meio-fio (`Local`/`Collector`), estacionamento em quarteirão vizinho com trecho final a pé, eliminação do teleporte em `switchToWalk` e pressão de vagas na escolha modal.
- [ ] **Fase A3 — Motos Dedicadas, Oficinas e Estacionamentos Públicos:** mini-vagas de moto, carros em reparo visíveis na oficina, vagas em prédios cívicos e eventual emergência de edifícios-garagem em centros saturados.
- [ ] **Fase A4 (Futuro) — Animação de Estacionamento:** micro-trajetória `curbPoint ↔ apronPoint ↔ bayPose` / rampa subterrânea perto da câmera, setas/luz de ré e cedência a pedestres.

---

## Plano B — Terraplanagem de Platôs Planos (+1–2 m) Nivelados à Altura da Rua

### 1. Objetivo
- Cada edificação assenta sobre um **platô aproximadamente plano** que se estende **1 a 2 metros** além de suas bordas externas.
- Edificações próximas (coladas ou a poucos metros de distância) compartilham ou fundem suas margens planas de `1–2 m`, aparentando estar **sobre um mesmo plano contínuo**.
- Os platôs respeitam rigorosamente a **altura da rua/calçada** à sua frente, eliminando muros verticais frontais desnecessários sem jamais invadir ou deformar o leito viário.

### 2. Causas Raiz das Limitações Atuais
Mesmo com `Terraforming.gradeBuilding()` já existente (`src/sim/terraforming.ts:254-311`), três gargalos estruturais impedem esse resultado hoje:
1. **Resolução grossa do terreno (`Terrain.step = 12,5 m` em `src/sim/terrain.ts:25`):** uma casa típica (`14 × 16 m`) cobre apenas ~1 célula; não há vértices suficientes para sustentar uma borda plana precisa de `1–2 m` sem puxar a pista ou criar rampas diagonais no interior do lote.
2. **Cota `padY` desacoplada da rua + `footY` pelo máximo:** `gradeBuilding()` calcula `padY` pela média da encosta natural sem consultar `c.edge`/`c.t`; `gradeCell()` atenua o nivelamento pela presença do peso prévio da rua (`prior * 1.25`); e `Buildings.footY()` (`src/sim/buildings.ts:168-176`) eleva `b.y` ao **`MAX` dos 9 pontos** do lote — suspendendo a frente da casa acima da calçada quando o fundo é mais alto.
3. **Terraplanagem incremental destrutiva:** cada nova construção altera `T.heights` em cima das anteriores, puxando ruas e vizinhos já assentados e gerando degraus entre lotes contíguos.

### 3. Arquitetura Proposta

#### A. Resolução Fina Localizada (para 1–2 m existirem na geometria)
Duas opções viáveis — com forte preferência pela **Opção 2**:
- **Opção 1 — Terreno em chunks com `step ≈ 3,125–4,0 m` + dirty-rect:** em `2400 m`, `step = 4 m` gera `601 × 601` vértices (~1,4 MB); dividindo `TerrainView` em chunks (ex.: `150 × 150 m`), apenas o chunk modificado recalcula geometria/normais/cores (`< 1 ms`). Simples, porém menos nítido para `1 m` exato e gasta memória fora da cidade.
- **Opção 2 (Recomendada) — Malha Adaptativa em 2 Níveis (estendendo `cutPatch` de `src/render/terrainMesh.ts:129-244`):**
  - **Áreas rurais/montanhas:** permanecem em `12,5 m`.
  - **Células urbanizadas (tocadas por vias/lotes):** subdivididas em grade fina de **`1,56 m` (`sub = 8`)** ou **`2,08 m` (`sub = 6`)**, organizadas em chunks (`200 × 200 m`) com costura sem rachaduras na borda (`isOuterBorder`, mesmo padrão já validado em `terrainMesh.ts:191`).
  - **Fonte única de verdade (`src/shared/terrainPads.ts`):** simulação (`buildings`, `roads`, `peds`, `vehicles`) e renderização (`TerrainView`) amostram exatamente o mesmo campo de altura fino.

#### B. Cota do Platô (`padY`) Ancorada na Rua
1. **Lote lindeiro (`c.edge >= 0`):** amostrar a superfície da via/calçada em 3 pontos da testada (`t_esq`, `t_centro`, `t_dir` ao longo da largura `w`):
   - **Trecho plano ou aclive suave (`|y_dir - y_esq| <= 0,35 m`):** `padY = média(y_testada) + 0,15 m` (alinhado ao topo do meio-fio da calçada).
   - **Rua em ladeira (`|y_dir - y_esq| > 0,35 m`):** `padY = max(y_esq, y_centro, y_dir) + 0,10 m`, garantindo que a calçada nunca fique acima do piso de entrada nem vaze terreno sobre o passeio.
2. **Cut & Fill a partir da rua:** o platô (`w/2 + margin × d/2 + margin`, com `margin = 1..2 m`) corta a encosta nos fundos e aterra a parte baixa, assentando `b.y = padY` diretamente (substituindo o `MAX` de 9 cantos).
3. **Limite geotécnico no loteamento (`src/sim/siting.ts`):** validar `|cornerY - streetY| <= maxCutFill` (ex.: `5–6 m` para lotes formais) para evitar cortes desproporcionais em paredes de serra. Lotes `informal` podem manter margem reduzida (`0,5–1,0 m`) com plinto para preservar o caráter de encosta.

#### C. União de Platôs entre Construções Próximas ("Mesmo Plano")
1. **Herança de cota (`snapPadY`):** ao criar um lote `B`, consultar platôs ativos num raio de borda `<= 5 m` (vizinhos laterais na mesma rua e lotes de fundo no mesmo quarteirão):
   - Se existir vizinho `A` com `|A.padY - streetY(B)| <= 0,55 m` (e sem ficar mais de `0,10 m` abaixo da calçada de `B`), `B` adota exatamente **`padY = A.padY`**.
   - Como ambos estendem seu plano por **`1–2 m`**, vãos de até `2–4 m` entre lotes se fundem na mesma cota `padY`, formando visualmente **um único platô plano contínuo** pela quadra.
   - Em ladeiras íngremes (`> 0,55 m`), os lotes escalonam em patamares limpos acompanhando a via.
2. **Fundação (`World.found()`):** resolver os `padY` da vila inicial em lote por trecho de rua antes da primeira composição do terreno.

#### D. Composição Não-Destrutiva sobre `baseHeights` (`PadRegistry`)
Guardar o relevo virgem `baseHeights: Float32Array` separado do `heights` composto e manter um índice espacial `PadRegistry` (vias, cruzamentos, ferrovias e platôs de lotes `{ id, x, z, angle, hw, hd, margin, padY, blendW }`). Ao criar ou demolir um prédio, recomputar apenas o `dirty-rect` de forma funcional e independente de ordem com 3 prioridades fixas:
1. **Prioridade 1 (Hard-lock) — Corredor viário e calçadas (`edgeOuterWidth`):** nenhum platô de lote deforma a pista ou a calçada (preserva integralmente a invariante `<= 0,03 m` de intrusão sobre asfalto/calçadas testada em `tests/infraBacklog.test.ts`).
2. **Prioridade 2 — Interior dos platôs (`dist <= 0` dentro de `w/2 + margin × d/2 + margin`):** plano em `padY` com peso total (`u = 1`); transição controlada na divisa apenas quando vizinhos em ladeira têm cotas distintas.
3. **Prioridade 3 — Talude externo (`0 < dist < blendW`):** `smoothstep` via `geotechnicalBlendWidth()` de volta para `baseHeights`, preservando todas as travas de `water`, `riverDist`, `seaLevel + 0,35 m`, pontes, viadutos e trincheiras `c.under`.

### 4. Roadmap Incremental do Plano B
- [ ] **Fase B1 — `baseHeights` + `PadRegistry` + `padY` ancorado na rua:** substituir a terraplanagem destrutiva por recomposição funcional em `dirty-rect`, ancorar `padY` na testada da rua (`streetY + 0,15 m`), adotar `snapPadY` entre lotes próximos e trocar `footY` por `padY` nos lotes terraplanados.
- [ ] **Fase B2 — Subdivisão Fina Urbana por Chunks:** levar o padrão `cutPatch` de `TerrainView` para chunks urbanizados (`1,56–2,08 m`) sincronizados via `src/shared/terrainPads.ts`, dando nitidez real à margem de `1–2 m` entre lote, vizinho e calçada.
- [ ] **Fase B3 — Validação Geotécnica & Encostas:** regressões automáticas garantindo zero intrusão em vias/calçadas (`<= 0,03 m`), zero desnível abrupto entre lotes no mesmo patamar, limites de corte/aterro em `serra` e regeneração limpa após demolição/alargamento.

---

## Sinergia entre Plano A e Plano B

Implementar (ou coordenar) o **Plano B** junto ou antes do **Plano A** potencializa ambos:
- Com lotes nivelados à altura da calçada (`padY ≈ streetY + 0,15 m`) e margem plana contínua de `1–2 m`, entradas de garagem, pátios de estacionamento e rampas de subsolo conectam no **mesmo nível da rua**, viabilizando estacionamento visual realista (Plano A1–A2) e futuras manobras suaves de carros e motos cruzando a calçada (Plano A4) sem degraus artificiais.

---

## Decisões em Aberto (Alinhar Antes de Iniciar Desenvolvimento)

### Sobre o Plano A (Vida Veicular & Garagens)
1. **Motos na família:** cada domicílio possui um único veículo motorizado (carro **ou** moto) ou pode possuir **carro e moto separadamente**?
2. **Meio-fio na Fase 1:** começar só com vagas dentro dos lotes/garagens/subsolos ou já incluir vagas paralelas no meio-fio desde a primeira entrega?
3. **Prédios cívicos (`buildingGeom.ts`):** incluir vagas externas para viaturas/ambulâncias/visitantes na Fase 1 ou focar primeiro nos 15 tipos zoneados do `procgen-buildings`?

### Sobre o Plano B (Platôs Planos & Altura da Rua)
4. **Margem plana (`1–2 m`):** valor fixo uniforme (ex.: `1,5 m`) ou proporcional ao porte (`1,5 m` para lotes comuns e `2,0 m` para grandes complexos)?
5. **Ruas muito íngremes (`serra`):** quando o desnível ao longo da própria testada do lote ultrapassar ~1 m, recusar o lote no `siting.ts` ou permitir com pequeno degrau/muro lateral na extremidade baixa?
6. **Após demolição:** manter o terreno terraplanado (lote pronto para reconstrução) ou restaurar suavemente o relevo natural de `baseHeights`?
