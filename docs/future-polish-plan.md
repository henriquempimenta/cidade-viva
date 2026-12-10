# Planejamento Futuro — Vida nas Edificações, Platôs, Cadeias Produtivas, Vias & Mercado de Veículos

> **Status:** Apenas planejamento arquitetural (sem desenvolvimento iniciado).
> **Base analisada:** `master` (`134c81a`; código idêntico a `89f7144` — os commits seguintes só tocam este documento), após integração da Frente 5 (`procgen-buildings`, lotes rentes à calçada e desapropriação financiada em dívida).
> **Revisão contra o código (2026-12-10):** todas as referências `arquivo:linha`, fórmulas e afirmações de "estado atual" foram conferidas e corrigidas no corpo do texto; os achados que mudam premissas estão consolidados em [Revisão contra o código](#revisão-contra-o-código-2026-12-10), antes das Decisões em Aberto.

Este documento consolida cinco frentes futuras de polimento visual e de simulação urbana no *Cidade Viva*:
1. **[Plano A](#plano-a--vida-veicular-nas-edificações-garagens-subsolo--estacionamento-físico)** — conservação física de carros e motos, limite real de vagas por edifício, estacionamento subterrâneo em alta densidade, reuso dos modelos de `vehicleGeom.ts` e preparação para animação de estacionamento.
2. **[Plano B](#plano-b--terraplanagem-de-platôs-planos-12-m-nivelados-à-altura-da-rua)** — terreno aproximadamente plano sob e ao redor (`1–2 m`) de cada edificação, união de platôs entre construções próximas e alinhamento estrito à cota da rua.
3. **[Plano C](#plano-c--economia-real-comércio--indústria-estoques-tipificados-frete--exportação)** — acoplamento real entre comércio local e indústrias, estoques distintos por tipo de mercadoria e perfil de loja, vantagem econômica de frete no mercado local, transbordo automático para exportação na saturação e importação como válvula de segurança.
4. **[Plano D](#plano-d--acoplamento-qualidade-das-estradas--manutenção-velocidade-e-risco-veicular)** — fechar o ciclo entre desgaste real do pavimento (`REdge.wear`), desgaste/manutenção de carros, ônibus e frotas de carga, velocidade/roteamento, risco de panes/colisões e priorização inteligente do recapeamento municipal.
5. **[Plano E](#plano-e--mercado-de-veículos-concessionárias-seminovos-venda-e-cadeia-automotiva)** — compra e venda reais de carros e motos novos e usados, concessionárias com estoque/pátio físico, revenda em aperto financeiro ou na troca por carro novo e acoplamento à cadeia industrial/importação.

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
- Em demolição (`Citizens.onBuildingDemolished()`, `src/sim/citizens.ts:261-268`, hoje teleporta para `h.home` ou deixa `carLoc = -1`): redistribuir veículos estacionados para vagas livres vizinhas/meio-fio ou gerar retorno físico para casa.
- Em viagens virtuais sob alta população (`World.lodAllowsVehicle()`, `src/sim/world.ts:619-625`: todas físicas abaixo de 1.800 veículos, nenhuma acima de 3.000): priorizar orçamento de veículos físicos perto da câmera e manter a conservação 1:1 (sai da vaga na partida, ocupa vaga no destino na chegada). Observação: `Traffic.capacityLeft` retorna fixo `1e9` (`src/sim/traffic.ts:122`), então hoje o único teto efetivo de veículos físicos é `lodAllowsVehicle`.

### 4. Capacidade de Vagas e Regra de Estacionamento Subterrâneo

| Categoria / Densidade | Vagas de Superfície | Garagem Fechada / Subsolo | Restrições / Regras |
|---|---|---|---|
| **Informal (`informal`)** | 0–1 (moto / recuo mínimo) | **0** | Depende de meio-fio ou transporte coletivo |
| **Residencial baixo (`res` N1–N2)** | 1–2 no recuo (`driveway`) | **0** hoje (ver nota) · proposta: **1–2** garagem térrea fechada em lotes largos | Limite rígido por porte do lote |
| **Residencial médio (`res` N3, `wallToWall`)** | 0–4 nos fundos (se houver pátio) | **0** na Era 0–1 · **2–6** em garagem térrea (`ground: 'garage'`) na Era 2+ | Sem subsolo na maioria dos lotes |
| **Alta densidade (`res` N4–N5, `off` N3+, `hotel`)** | 0–8 (embarque/visitantes) | **Subsolo real**: `1..3` pavimentos conforme `floors` e `era >= 2` (~1 vaga por `35–42 m²` por subsolo) | **Bloqueio geotécnico:** área `flood` (`Terrain.isFlood()`, `src/sim/terrain.ts:226-230`; várzea `h < 2,4 m` a menos de 320 m do rio) ou cota muito próxima de `seaLevel` impede ou limita escavação de subsolo |
| **Comércio de rua (`com` N1–N2, `restaurant`, `souvenir`)** | 0–6 (conforme recuo/pátio) | **0** | Depende de meio-fio e fluxo de pedestres |
| **Grandes geradores (`mall`, `techPark`, `hospital`, `university`, `stadium`, `airport`)** | Amplo pátio (`parking()` em `mall`/`techPark`; **novo** pátio em `buildingGeom.ts` para os demais) | Subsolo em `mall` N2+, `hospital`, `techPark` e `stadium` modernos | Separação entre clientes/funcionários e viaturas/docas. Só `mall` e `techPark` passam pelo procgen; `hospital`, `university`, `stadium` e `airport` usam a geometria legada, que hoje **não desenha estacionamento nem carros**. `mall` e `airport` existem no catálogo mas nunca são construídos pela simulação (ver Revisão) |
| **Industrial (`factory`, `warehouse`, `foodPlant`, `steelMill`)** | Pátio de funcionários | **0** | Docas de caminhão separadas das vagas de passeio |
| **Motos** | 2–3 motos por vaga de carro ou mini-vagas (`1,1 × 2,4 m`) | Fração `0,35` de vaga no subsolo | Vantagem orgânica no centro saturado |

> **Nota (estado atual):** a garagem fechada de `house()` (`residential-low.ts:160`, `garageW = 6,2 / 3,4 m` conforme a largura útil; construída nas linhas 252-262 só quando `L >= 3`) **nunca aparece no jogo**: o adaptador manda `res` N1–N2 para densidade `low` e `res` N3+ para `high` (`buildingAdapter.ts:192-198`), então casas só recebem `L <= 2` (carport com carro antigo). Ela só é exercitada no workbench/testes. Já `ground: 'garage'` existe como `GroundFloor` (`grammar/facade.ts:14`) e é usado apenas por `narrow-res.ts:143` (lotes profundos `korean`/`modern`), não como opção do conjugado `wallToWall`. O termo `driveway` não existe no código procgen — é proposta nova.

**Visual do subsolo:** nos arquétipos de alta densidade (`residential-high.ts`, `office.ts`, `commercial.ts`), adicionar boca de rampa descendente discreta com cancela/faixa zebrada e interior escuro. Atenção: o "embasamento de 12 m" de `src/render/buildingAdapter.ts` (`buildPlinthArrays()`, linhas 364-377) é um **plinto de contenção em 3 degraus que desce até 12 m abaixo de `y = 0`** em todo prédio procgen (para lotes em encosta não flutuarem), não um pódio visível acima do solo; a boca da rampa precisa recortar a frente desse plinto e o platô do Plano B.

### 5. Contrato Técnico (`procgen-buildings`, Worker e Renderizador)
1. **Hook `skipCars?: boolean` no `procgen-buildings`** (`types.ts`, `resolve.ts`, `grammar/props.ts`, `grammar/site.ts`), espelhando `skipPeople` (`types.ts:107,146`, `resolve.ts:157`):
   - Suprime as caixas estáticas de `car()` sem alterar o stream de RNG (fachadas 100% preservadas), mantendo as faixas pintadas no asfalto. Viável porque todas as chamadas usam `rng` local/forkado (`parking()` usa `ctx.rng.fork('parking…')`; as demais usam `r.fork('car')`, `rc`, `ri`); ainda assim `car()` deve continuar consumindo `rng.pick(CAR_COLORS)` quando `skipCars` estiver ativo, para não mudar quais vagas de `parking()` saem ocupadas no mesmo fork.
   - Emite novas âncoras em `meta.anchors` (hoje `AnchorKind` em `types.ts:38-40` só tem efeitos: `smoke`, `steam`, `flare`, `rotor`, `pumpjack`, `beacon`, `flag`, `conveyor`, `crane`, `fountain`, `sign` — os três tipos abaixo são novos):
     - `parkingBay`: `{ pos, rotY, vehicleClass: 'car' | 'moto', zone: 'driveway' | 'lot' }`
     - `garagePortal`: `{ pos, rotY, portalType: 'enclosed' | 'underground', capacityHint }`
     - `drivewayExit` *(preparação para animação futura)*: ponto na divisa frontal (`z = D/2`) ligando o acesso do lote ao meio-fio.
2. **Módulo compartilhado `src/shared/parkingSpec.ts`** (sem Three.js/DOM):
   - Calcula deterministicamente `(surfaceCarCap, surfaceMotoCap, enclosedCap, undergroundCap)` no Worker com a mesma fórmula de grade de `parking()` (`slots = floor(w / 2.6)`, `rows = d >= 11 ? 2 : 1`, capacidade `slots * rows`; o termo de *driveways* é novo), garantindo paridade exata entre limite simulado e vagas desenhadas na malha. Cuidado: hoje os retângulos passados a `parking()` são calculados **dentro de cada arquétipo** (recuos, `backD`, `pz0/pz1`), e o arquétipo é escolhido no render a partir do `seed`; para o Worker reproduzir a capacidade, `parkingSpec.ts` precisa reaproveitar a mesma resolução de arquétipo/layout (ou o render precisa devolver a capacidade ao sim), não só a fórmula da grade.
   - Extensível aos 46 tipos não procedurais (61 tipos do catálogo − 15 de `PROCGEN_KINDS`; cívicos, utilidades, transporte, marcos e `informal`, desenhados por `src/render/buildingGeom.ts`) para viaturas, ambulâncias e visitantes.
3. **Protocolo e Renderização de Alta Performance**:
   - **Zero overhead em 60 Hz:** veículos estacionados sincronizados via diffs discretos em `WorldDiff` (`src/shared/protocol.ts:172`; campos novos `parkedAdd` / `parkedRemove`), nunca no `Snapshot.veh` (`protocol.ts:159-163`).
   - **Instancing + LOD agressivo:** camada dedicada (`ParkedVehiclesLayer` ou extensão de `src/render/agentsLayer.ts`) reutilizando as geometrias de `vehicleGeom.ts` **sem a malha de brilho** (faróis apagados — `vehicleGeom.ts` não tem parâmetro `glow`; o brilho é uma geometria separada `built.glow`, consumida em `agentsLayer.ts:256-259`, que basta não instanciar), atualização de matrizes apenas sob demanda e corte de distância agressivo (`high < 50 m`, `med < 130 m`, `low < 240 m`, culled `> 240 m` — limiares novos; hoje `agentsLayer.ts` usa 42/115 m para pedestres e 90/220 m para trens).
   - **Inspeção na UI:** painel do edifício exibindo lotação real (ex.: *`6/8 vagas de superfície · 34/40 subsolo`*) e clique no veículo estacionado apontando para a família proprietária.

### 6. Emergência na Simulação e Escolha Modal
1. **Ordem de estacionamento no destino:** vaga privativa (se casa) → vaga de superfície/subsolo do destino → meio-fio na mesma rua (`Local`/`Collector`, fora de pontes, faixas BRT, esquinas e guias rebaixadas) → transbordo em raio de até `250 m` + trecho final a pé (`ST_WALK`).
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

#### B. Cota do Platô (`padY`) Ancorada na Rua
1. **Lote lindeiro (`c.edge >= 0`; `Candidate { edge, t, side }` em `src/sim/buildings.ts:9-11`, persistido em `Building.edge/edgeT/side`, `buildings.ts:42`):** amostrar a superfície da via/calçada em 3 pontos da testada (`t_esq`, `t_centro`, `t_dir` ao longo da largura `w`):
   - **Trecho plano ou aclive suave (`|y_dir - y_esq| <= 0,35 m`):** `padY = média(y_testada) + 0,15 m` (alinhado ao topo do meio-fio da calçada).
   - **Rua em ladeira (`|y_dir - y_esq| > 0,35 m`):** `padY = max(y_esq, y_centro, y_dir) + 0,10 m`, garantindo que a calçada nunca fique acima do piso de entrada nem vaze terreno sobre o passeio.
2. **Cut & Fill a partir da rua:** o platô (`w/2 + margin × d/2 + margin`, com `margin = 1..2 m`) corta a encosta nos fundos e aterra a parte baixa, assentando `b.y = padY` diretamente (substituindo o `MAX` de 9 cantos).
3. **Limite geotécnico no loteamento (`src/sim/siting.ts`):** validar `|cornerY - streetY| <= maxCutFill` (ex.: `5–6 m` para lotes formais) para evitar cortes desproporcionais em encostas íngremes (`serra` é um **tipo de terreno do mapa inteiro** — `params.ts:1`, amplitude 110 m em `terrain.ts:43` —, não um bairro). Hoje `valid()` (`siting.ts:125-159`) já recusa lotes com desnível `> 10,5 m` entre cantos ou declividade `>= 0,16` (formais), e `informal` relaxa para `0,45` sem checar desnível; o novo limite deve ser expresso relativo à rua e conviver com essas regras. Lotes `informal` (desenhados pela geometria legada, fora do procgen) podem manter margem reduzida (`0,5–1,0 m`) com plinto para preservar o caráter de encosta — comportamento que ainda não existe.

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

### 4. Roadmap Incremental do Plano B
- [ ] **Fase B1 — `baseHeights` + `PadRegistry` + `padY` ancorado na rua:** substituir a terraplanagem destrutiva por recomposição funcional em `dirty-rect`, ancorar `padY` na testada da rua (`streetY + 0,15 m`), adotar `snapPadY` entre lotes próximos e trocar `footY` por `padY` nos lotes terraplanados.
- [ ] **Fase B2 — Subdivisão Fina Urbana por Chunks:** levar o padrão `cutPatch` de `TerrainView` para chunks urbanizados (`1,56–2,08 m`) sincronizados via `src/shared/terrainPads.ts`, dando nitidez real à margem de `1–2 m` entre lote, vizinho e calçada.
- [ ] **Fase B3 — Validação Geotécnica & Encostas:** regressões automáticas garantindo zero intrusão em vias/calçadas (`<= 0,03 m`), zero desnível abrupto entre lotes no mesmo patamar, limites de corte/aterro em `serra` e regeneração limpa após demolição/alargamento.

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
> - **`ore` sem produtor em jogo:** `mine` nunca é construída (ver lacunas); ativar a cadeia exige incluir `mine` no `runMarket()` (o perfil de localização já existe em `siting.ts:184`) ou tratar `ore` como sempre importado.
> - **`mall` sem construção:** idem — o perfil "Shopping Center" depende de um caminho de criação novo.

### 4. Perfis de Comércio (`RetailProfile` — Especialização de Estoque)

Sem precisar multiplicar tipos no catálogo base, cada lote comercial recebe um `retailProfile` coerente com `kind`, `level`, `era` e renda do bairro (guiando também nome da loja e arquétipo visual no `procgen-buildings`). Como hoje o arquétipo é sorteado **no render** a partir do `seed` (`buildingAdapter.ts:199-204` só repassa zona/densidade/nível e às vezes `wallToWall`), o perfil precisa ser decidido no Worker, viajar no `BuildingView` (`buildings.ts:283-288`) e filtrar os arquétipos candidatos em `resolve.ts` — caso contrário uma "Loja de Eletrônicos" simulada pode ser desenhada como posto de combustível. Os nomes já variam por `kind` em `Buildings.nameFor()` (`buildings.ts:195-205`: `Hotel`, `Restaurante`, `Shopping`, `Comércio` + empresa), não por ramo:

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
   - **Rodovia Regional (bordas do mapa):** disponível desde o Dia 0 (a rodovia é traçada em `World.found()`, `world.ts:207-225`, e `entryNode()` já existe), porém com **frete externo alto** e sensível ao congestionamento urbano até a saída da rodovia.
   - **Terminal de Cargas Ferroviário (`freightTerminal`):** reduz drasticamente o frete externo (ex.: `-45%`) e escoa grandes volumes nos trens de carga, premiando distritos industriais junto aos trilhos. Já é proposto pela ferrovia quando há `> 30` de benefício em indústrias a até 900 m (`rail.ts:712-724`).
   - **Porto de Cargas (`port`):** menor frete externo (ex.: `-60%`) e maior vazão para economia exportadora de grande porte. **Pré-requisito:** hoje nenhum caminho da simulação constrói `port`.
   - **Aeroporto (`airport`):** escoamento expresso com menor penalidade para alto valor agregado (`electronics`). **Pré-requisito:** hoje `airport` só é lido pelo turismo (`tourism.ts:62`) e nunca é construído.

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
- **Estrutura compacta em `Building`:** substituir os escalares `stockIn`/`stockOut` por vetores fixos de 6 floats (`Float32Array(6)` para `stockIn`, `stockInCap`, `stockOut`, `stockOutCap`) + `retailProfile`.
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
- [ ] **Fase C1 — Taxonomia de Bens, Perfis Comerciais & Estoque Real:** definir os 6 `GoodId`, atribuir `retailProfile` aos comércios (nome + coerência visual), ativar `stockIn`/`stockOut` tipificados, fazer `P_CARGO` transferir estoque/receita de verdade (novo ramo em `World.vehicleArrived()`) e conectar `Economy.spend()` e o gasto turístico ao consumo de estoque.
- [ ] **Fase C2 — Frete, Preço Local vs. Exportação/Importação & Gateways:** implementar custo de transporte por distância/congestionamento, prioridade local automática, transbordo de excedente para exportação (`freightTerminal` / bordas da rodovia regional; `port` / `airport` só depois de existir um caminho de construção para eles) e importação como válvula de segurança.
- [ ] **Fase C3 — Retroalimentação de Demanda, `warehouse` Hub & UI:** demanda industrial dirigida por importação cara/`stockout` de cada bem, demanda comercial estimulada por oferta barata, papel real de última milha do `warehouse` (`Truck → Van`), painel de inspeção detalhado e crônicas econômicas.

---

## Plano D — Acoplamento Qualidade das Estradas ↔ Manutenção, Velocidade e Risco Veicular

### 1. Objetivo
Fechar o ciclo econômico e físico entre o sistema já existente de desgaste de vias (`REdge.wear` acumulado em `RoadNetwork.dayTick()`, `src/sim/roads.ts:765-778`: `dw = clamp(0,004 + volNorm·0,010 + heavyNorm·0,005 + chuva·0,006, 0,004, 0,025)` por dia, só em vias pavimentadas concluídas e fora de obra; recapeamento em `src/sim/cityhall.ts:61-95`) e o ciclo de vida dos veículos (`carWear` em `src/sim/citizens.ts`, `fleetWear` em `src/sim/transit.ts` e incidentes em `src/sim/incidents.ts`). Hoje o único termo de desgaste veicular que depende da via é `tripDirt` (fração de terra na rota); asfalto esburacado (`e.wear = 0,90`) não impacta carros, ônibus, caminhões nem velocidade — os únicos consumidores de `REdge.wear` são o recapeamento (`cityhall.ts:71-79`), o reset ao concluir alargamento (`World.finishUpgrade()`, `world.ts:1138`), a cópia em `splitEdge` (`roads.ts:496`) e o visual de `RoadsLayer`.

### 2. Arquitetura do Acoplamento (5 Pontos Cirúrgicos)

1. **Carros e motos particulares (`tripDirt` → `tripRoughness`; cálculo em `src/sim/citizens.ts:546-552`, gravado em `:561`/`:576`, consumido em `arrive()` `:670-676`):**
   - Ao traçar a rota em `startTrip()`, acumular a rugosidade ponderada pelo comprimento (`tripRoughness` em `0..1`):
     - `RoadClass.Dirt` → peso `1,0`;
     - Via pavimentada → `Math.max(0, e.wear - 0.15) * 0.85` (pavimento novo `<= 0,15` impõe desgaste mínimo; pavimento crítico `0,90–1,0` desgasta suspensão e pneus quase como terra).
   - Em `arrive()`: `h.carWear = Math.min(1, h.carWear + km * (0.0032 + this.tripRoughness[i] * 0.0075))`. **Linha de base atual** (`citizens.ts:673`): `km * (0.0038 + tripDirt * 0.006)`, além de `+0,007/dia` fixo de envelhecimento (`citizens.ts:749`) e `+0,018/dia` quando a manutenção é adiada (`:765`). A proposta reduz a base por km (`0,0038 → 0,0032`) e aumenta o peso da rugosidade (`0,006 → 0,0075`) — recalibração que precisa ser checada contra os limiares existentes de serviço (`>= 0,52`, ou `>= 0,36` no ciclo de 12 dias, `:751`), renovação (`>= 0,80`, `:770`) e aposentadoria (`>= 0,96`, `:783`).
   - **Resultado esperado:** asfalto bem recapeado reduz idas à oficina (`carMaintenances`, `citizens.ts:106,757`) e poupa o orçamento familiar; vias abandonadas encarecem a oficina e aceleram a troca/aposentadoria do carro. ("Dobrar o gasto" é uma meta de calibração, não algo modelado hoje.)
2. **Frotas de ônibus (`Transit.daily()`, `src/sim/transit.ts:758`; bloco de frota em `:773-788`):**
   - Calcular `avgRouteWear` ponderado pelo comprimento das arestas de `l.edges` (um `Set<number>` de ids de aresta, `transit.ts:43`; `Dirt = 1,0`, pavimentada = `e.wear`).
   - Adicionar `+ avgRouteWear * 0.032/dia` ao `fleetWear` da linha — hoje `+0,022/dia + min(0,035, ridersYday / (fleet·1800))` (`transit.ts:775`), com manutenção em `>= 0,36` (`busMaintCostToday += fleet * 4`) e renovação em `fleetAge >= 28` ou `fleetWear >= 0,78` —, elevando `busMaintCostToday` e antecipando renovação quando a Prefeitura negligencia corredores de ônibus/BRT.
3. **Velocidade operacional, roteamento e risco de incidentes (`src/sim/roads.ts:694-704`, `src/sim/incidents.ts:227-330`):**
   - **Velocidade & desvio natural:** para vias pavimentadas com `e.wear > 0,45`, aplicar penalidade gradual até `-20%` em `wear = 1,0` (`1 - Math.max(0, e.wear - 0.45) * 0.36`). Recomendação: aplicar o fator em `freeSpeed()` (`roads.ts:699`, usado por `travelTime()` em `:700-704` e pelo grafo de rotas em `:828`) e no `vmax` físico do `Traffic` (`traffic.ts:713`, hoje `R.speedLimit(e) * rainF`), **não** dentro de `speedLimit()` — este é o limite sinalizado exibido no inspetor (`hostApi.ts:143`) e em `traffic.inspect` (`traffic.ts:1281`). Outros usuários de `freeSpeed()` (`roadUpgrades.ts:39`, `trips.ts:116`, `incidents.ts:801`) também passam a enxergar a penalidade. Propagação: o grafo de custos é reconstruído a cada 20 s de simulação (`routeGraph()`, `roads.ts:812`) e as árvores de rota em até 3 h (`roads.ts:874`), folga irrelevante para um desgaste que muda uma vez por dia.
   - **Panes e colisões (`incidents.ts`):** multiplicar o score em `pickBreakdownCandidate()` (`incidents.ts:288-312`, hoje `(wear − 0,32)² · (0,5 + rnd)` só para carros de cidadãos e ônibus com `wear >= 0,36`) por `1 + e.wear * 0.85`, e aplicar `1 + e.wear * 0,35` na escolha de `pickCrashCandidate()` (`:314-330`, hoje volume/frenagem/velocidade). A chuva **já** entra na probabilidade global de colisão (`weatherRisk = 1 + rain·2,4 + fog·1,4`, `incidents.ts:229`) e na gravidade (`+ rain·0,14`, `:248`); o termo `rain * 0,65` proposto deve ser só a **interação** buraco × chuva, para não contar a chuva duas vezes.
4. **Frotas de carga (`P_CARGO`) e priorização do recapeamento (`src/sim/cityhall.ts:68-72`):**
   - Em sinergia com o Plano C, vias degradadas encarecem o frete rodoviário por km (`1 + avgRouteWear * 0.40`) e aumentam risco de pane em caminhões. Pré-requisito: caminhões/vans `P_CARGO` não têm desgaste algum hoje e `pickBreakdownCandidate()` os ignora (desgaste `0`); é preciso um `wear` por frota/empresa ou por veículo de carga.
   - Em `CityHall.daily()`, ordenar vias candidatas ao recapeamento por impacto real `e.wear * (1 + volNorm + (hasBusRoute ? 0.8 : 0))`. Hoje o filtro é `wear >= 0,45` e a ordem é `wear` desc → classe desc → id (`cityhall.ts:70-72`), com teto de 6 trechos/dia e orçamento `min(25% do caixa livre, 950)` (`:69,73-77`); a nova ordem só reordena esse conjunto. `volNorm` é calculado dentro de `dayTick()` e não fica salvo na aresta (persistir ou recalcular a partir de `e.volume`/`capacity()`), e `hasBusRoute` exige um índice aresta → linhas (hoje só existe o inverso, `l.edges`).
5. **Transparência na UI e Crônica:**
   - Inspetor de rua exibindo condição do pavimento (`Bom / Regular / Crítico`, `% desgaste` e impacto na velocidade/manutenção). O inspetor de aresta (`src/sim/hostApi.ts:128-150`) hoje expõe limite, V/C, volume, histórico, ruído e OD, **mas não `wear`**; o desgaste só chega ao cliente pelo `edgeView` do render (`roads.ts:1036`). O inspetor de UI mostra desgaste apenas do carro da família (`src/ui/inspector.ts`).
   - Crônica alertando quando a média de desgaste pavimentado ultrapassar `0,55` (aumento de panes e gasto em oficinas). Hoje o único evento ligado a pavimento é `road_maintenance`, emitido no recapeamento (`cityhall.ts:93-95`, no máximo 1 a cada 7 dias).

### 3. Roadmap Incremental do Plano D
- [ ] **Fase D1 — Acoplamento de Desgaste & Velocidade:** substituir `tripDirt` por `tripRoughness` em `citizens.ts`, acoplar `avgRouteWear` ao `fleetWear` em `transit.ts` e aplicar penalidade de velocidade acima de `wear > 0,45` em `roads.ts`.
- [ ] **Fase D2 — Risco de Incidentes, Recapeamento Inteligente & UI:** integrar `e.wear` em panes/colisões (`incidents.ts`), atualizar a fila de prioridade de recapeamento (`cityhall.ts`), expor condição na UI e validar por testes determinísticos (`wear = 0,05` vs. `wear = 0,90`) mantendo verdes os gates de `tests/stabilityGates.test.ts` (hoje há **um** gate de 40 dias — "saúde de fluxo", `stabilityGates.test.ts:50-53` — e os demais rodam até o dia 20).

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

#### A. Concessionárias e Revendedoras (`retailProfile: 'dealer'` / `usedDealer`)
- Novo perfil comercial especializado (Era 1+ em avenidas/coletoras de média ou alta acessibilidade, com pátio frontal visível aproveitando `parkingBay` do Plano A para exibir carros à venda!).
- **Concessionária de novos:** compra veículos novos (`GoodId: 'vehicles'` no Plano C — produzidos por `factory` de alto porte/montadora local ou importados via rodovia/ferrovia/porto) e vende para famílias de renda média/alta e para a Prefeitura (renovação de ônibus/viaturas).
- **Revenda de seminovos / mercado secundário:** recebe veículos vendidos ou dados na troca por famílias, realiza revisão básica (reduzindo um pouco `carWear` se viável) e revende com desconto proporcional a idade/desgaste.

#### B. Precificação Real de Compra, Troca e Revenda
- **Valor de mercado do veículo (`resaleValue`):** função contínua de categoria (`moto`, `hatch`, `sedan`, `suv`, `pickup`, `vintage`), `age`, `km`, `wear` e `priceIndex`. As categorias já existem como presets visuais (`VehicleId` em `src/shared/vehiclePresets.ts:3-22`) e são deriváveis do `carVariant` atual (`0 → vintage`; `1..11 → MODERN_CAR_POOL` = 4 `sedan`, 3 `hatch`, 2 `suv`, 2 `pickup`, `vehiclePresets.ts:50-55`); `moto` só existe como `VType.Moto` sorteado por viagem e não tem preço base nem dono:
  - `resaleValue = baseNewPrice * Math.max(0.12, (1 - wear * 0.65) * Math.exp(-age / 45))`
  - **Clássicos/Colecionáveis (detalhe charmoso):** um `vintage` bem conservado (`wear < 0,35` na Era 2+) mantém piso de valor maior em vez de zerar!
- **Fluxo na troca (upgrade/renovação):**
  - Quando uma família de renda alta/média troca um carro ainda utilizável (`wear < 0,82`, ex.: aos 18–30 dias de uso), **ela vende/entrega o usado na troca** abatendo `~75–85%` de `resaleValue` do preço do novo; o carro antigo entra no estoque de seminovos (mantendo seu `variant`, `color`, `age`, `km`, `wear`!). Alinhar com os gatilhos atuais: hoje a troca por idade só ocorre aos `42` dias (ou `18` para vintage na Era 1+) e por desgaste em `>= 0,80` — os limiares `0,82`/`0,88` propostos não existem no código e devem substituir explicitamente `0,80`/`0,96`.
  - Se o carro estiver no fim da vida (`wear >= 0,88` ou perda total em colisão grave), vai para **sucata/desmanche** (pequeno valor residual de aço/sucata `~5–8%`, encerrando a vida útil física do veículo).
  - **Preço do novo:** unificar a 1ª compra (`800` fixo) com a renovação (`[420, 680, 1100] × priceIndex`); hoje, para a renda baixa, renovar é mais barato que comprar o primeiro carro e nenhum dos dois acompanha a inflação de forma consistente.
- **Fluxo de venda por aperto financeiro:**
  - Se uma família fica com saldo negativo persistente (`h.money < -200` por vários dias ou após desemprego), pode **vender seu carro** (recebendo `resaleValue * 0,80` imediatamente para quitar despesas) e migrar para ônibus, bicicleta, caminhada ou comprar uma **moto usada barata**! Hoje não existe gatilho de aperto financeiro para o carro: `h.money` só bloqueia compra, renovação, manutenção (adiada, `+0,018/dia`) e o custo operacional da viagem.
- **Acesso à mobilidade para renda baixa/média:**
  - Famílias de renda baixa (`wealth = 0`) raramente compram carro zero km — compram **motos** ou **carros usados** das faixas mais altas no mercado de seminovos, criando uma pirâmide realista de frota por bairro (bairros nobres com SUVs/sedans novos; bairros populares com hatches/usados mais antigos e motos).

#### C. Integração com a Cadeia Produtiva (Plano C) e Vida Física (Plano A)
- **Pátio físico de concessionária (Plano A):** os carros em estoque de uma concessionária/revenda ficam **estacionados fisicamente** nas vagas `parkingBay` do pátio da loja com seus modelos reais (`vehicleGeom.ts`) e saem de lá quando comprados!
- **Abastecimento (Plano C):** concessionárias compram veículos novos de fábricas locais (se houver indústria avançada/montadora) ou importam pela rodovia/ferrovia/porto (pagando frete externo).
- **Frota pública:** compra de novos ônibus em `transit.ts` e viaturas de emergência passa a refletir custo real corrigido por `priceIndex` e pode beneficiar o comércio/indústria local. Hoje cada ônibus renovado custa `40` fixos (`busRenewalCostAcc`, `transit.ts:635`, aplicado só quando o ônibus volta à garagem) e viaturas de polícia/bombeiros/ambulância **não têm custo de aquisição** — só os prédios (`police`, `fire`, `hospital`/`clinic`) têm custo no catálogo.
- **Oficinas reais:** o procgen já desenha uma "Oficina mecânica" (`ind.workshop`, `industrial/generic.ts:242,683`) com elevador e pátio de carros; o mercado pode reaproveitar esse arquétipo como destino real de manutenção/revisão de seminovos, desde que o sim passe a saber qual lote é oficina (ver Plano A).

### 3. Roadmap Incremental do Plano E
- [ ] **Fase E1 — Valor de Revenda, Venda em Aperto & Pool de Seminovos:** introduzir `resaleValue`, venda de veículo por necessidade financeira, troca com abatimento do usado e pool de usados da cidade preservando identidade (`vtype`, `variant`, `color`, `age`, `km`, `wear`) entre donos (incluindo motos). **Depende** da identidade persistente de veículo da Fase A1 (hoje `vtype` e `color` não são guardados no domicílio).
- [ ] **Fase E2 — Concessionárias, Pátios Visíveis & Cadeia Automotiva:** criar perfil comercial `dealer` / revenda com estoque físico no pátio (`Plano A`), receita real de compra/venda entrando no caixa das empresas/impostos e acoplamento com `factory`/importação (`Plano C`).

---

## Sinergia entre os Planos A, B, C, D e E

Os cinco planos formam um ecossistema urbano coeso no *Cidade Viva*:
- **Plano B + Plano A:** com lotes nivelados à altura da calçada (`padY ≈ streetY + 0,15 m`) e margem plana contínua de `1–2 m`, entradas de garagem, pátios de estacionamento e rampas de subsolo conectam no **mesmo nível da rua**, viabilizando estacionamento visual realista (Plano A1–A2) e futuras manobras suaves de carros e motos cruzando a calçada (Plano A4) sem degraus artificiais.
- **Plano C + Plano A:** o aumento real de vans/caminhões de abastecimento (`warehouse → comércio`, `indústria → terminal/rodovia`) cria demanda concreta por **docas de carga** separadas das vagas de clientes/funcionários nos lotes comerciais e industriais (Plano A3–A4), além de tornar o congestionamento viário um fator econômico tangível.
- **Plano D + Planos C e E:** vias mal conservadas (`REdge.wear`) aceleram `carWear`/`fleetWear`, encarecem o frete industrial (Plano C), aumentam gastos em oficinas e encurtam a vida útil da frota — elevando a demanda por renovação e desvalorizando o preço de revenda no mercado de usados (Plano E), enquanto dão retorno econômico direto ao recapeamento da Prefeitura.
- **Plano E + Planos A e C:** veículos mantêm a mesma identidade física ao passar da fábrica/importação → pátio da concessionária → 1º dono → revenda de seminovos → 2º dono → sucata, fechando de ponta a ponta a conservação física e econômica dos automóveis e motos da cidade.
- **Ordem de dependência sugerida (derivada da revisão):** A1 (entidade de veículo com id/cor/tipo) é pré-requisito de E1; C1 (ramo `P_CARGO` em `vehicleArrived` + `retailProfile` coerente com o arquétipo do render) é pré-requisito de E2 e do frete de D; B1 é independente e pode correr em paralelo; D1 é o de menor risco (só fatores sobre campos existentes).

---

## Revisão contra o código (2026-12-10)

Achados que mudam premissas dos planos (detalhes e referências estão nas seções correspondentes):

1. **Tipos órfãos no catálogo:** `mine`, `mall`, `port` e `airport` têm `KindDef` (`src/shared/catalog.ts`) e arquétipo/geometria, mas **nenhum caminho da simulação os constrói** (`runMarket()`, propostas da `CityHall`, `World.extraProjects` = `Rail.projects()` + `Happenings.projects()`, eventos e fundação). Consequências: a cadeia `mine → steelMill` do Plano C nunca opera; os gateways `port`/`airport` e o perfil "Shopping Center" não existem em jogo; as linhas `mall`/`airport` da tabela de vagas do Plano A são hipotéticas.
2. **Carga é decorativa:** `P_CARGO` é gerado por timer sem olhar estoque e ignorado na chegada (`World.vehicleArrived()` → `Services.arrived()` sem ramo de carga). `stockIn`, `stockOut` e `exportDemand` são campos mortos. O Plano C parte do zero nessa camada, mas a infraestrutura de spawn/rota/fluxo (`cargoFlows`) já existe.
3. **Render decide o ramo comercial:** o arquétipo de `com` (loja, lanchonete, posto, magazine, mercado orgânico…) é sorteado no render pelo `seed`; a simulação não conhece o ramo. `retailProfile` (Plano C) e `dealer` (Plano E) exigem um campo novo no `BuildingView` que filtre os arquétipos em `resolve.ts`.
4. **Margem de platô já existe:** `gradeBuilding()` já usa `1,4 m` / `2,2 m` (lotes `> 35 m`). O problema do Plano B é a cota (`padY` pela encosta + `footY` pelo máximo) e a composição destrutiva, não a largura da margem — a decisão 4 abaixo já tem resposta de fato no código.
5. **Grade fina só no render:** o patch de `1,25 m` de `TerrainView.setCuts()` é exclusivo do render e de trincheiras; o sim amostra só a grade de `12,5 m`. A "fonte única de verdade" do Plano B é trabalho novo dos dois lados, inclusive o canal de dirty-rect (hoje o diff envia o `heights` inteiro).
6. **Identidade de veículo parcial:** `carVariant` persiste o modelo do carro entre viagens, mas a cor muda por slot de tráfego, motos são sorteadas por viagem (`8%`) e não há id de veículo. Demolição, pane, acidente e `switchToWalk` teleportam o carro para casa.
7. **Garagem fechada inalcançável:** a garagem de `house()` só nasce com `L >= 3`, mas casas só recebem `res` N1–N2 no jogo (N3+ vira densidade alta).
8. **Velocidade por desgaste:** aplicar o fator em `freeSpeed()` + `vmax` do `Traffic`, não em `speedLimit()` (limite sinalizado mostrado no inspetor). Chuva já entra no risco global de colisão; o termo proposto deve ser só a interação buraco × chuva. Caminhões não têm desgaste nem entram em `pickBreakdownCandidate()`.
9. **Tetos de veículos:** `Traffic.capacityLeft` e `Peds.capacityLeft` retornam `1e9`; guardas como `capacityLeft < 400` (carga) e `> 60` (carros) nunca disparam. O único teto real de veículos físicos é `World.lodAllowsVehicle()` (1.800–3.000).
10. **Contagens corrigidas:** são 61 tipos no catálogo, 15 em `PROCGEN_KINDS` e 46 na geometria legada (o texto anterior citava "36 prédios cívicos"); há um único gate de estabilidade de 40 dias.

---

## Decisões em Aberto (Alinhar Antes de Iniciar Desenvolvimento)

### Sobre o Plano A (Vida Veicular & Garagens)
1. **Motos na família:** cada domicílio possui um único veículo motorizado (carro **ou** moto) ou pode possuir **carro e moto separadamente**?
2. **Meio-fio na Fase 1:** começar só com vagas dentro dos lotes/garagens/subsolos ou já incluir vagas paralelas no meio-fio desde a primeira entrega?
3. **Prédios cívicos (`buildingGeom.ts`):** incluir vagas externas para viaturas/ambulâncias/visitantes na Fase 1 ou focar primeiro nos 15 tipos zoneados do `procgen-buildings`? (Os 46 tipos legados não desenham nenhum estacionamento hoje, então incluí-los na Fase 1 significa também modelar pátios novos.)

### Sobre o Plano B (Platôs Planos & Altura da Rua)
4. **Margem plana (`1–2 m`):** o código já usa margem proporcional ao porte — `1,4 m` em lotes comuns e `2,2 m` quando `max(w, d) > 35 m` (`terraforming.ts:272-275`). Manter esses valores no novo `PadRegistry` ou trocar por um valor fixo uniforme (ex.: `1,5 m`)?
5. **Ruas muito íngremes (`serra`):** quando o desnível ao longo da própria testada do lote ultrapassar ~1 m, recusar o lote no `siting.ts` ou permitir com pequeno degrau/muro lateral na extremidade baixa?
6. **Após demolição:** manter o terreno terraplanado (lote pronto para reconstrução) ou restaurar suavemente o relevo natural de `baseHeights`?

### Sobre o Plano C (Cadeias Comércio ↔ Indústria & Exportação)
7. **Falta de matéria-prima na indústria:** se faltar `ore` na siderúrgica ou `agri` na fábrica de alimentos, ela **importa automaticamente pagando frete mais caro** (margem menor, produção continua) ou **reduz a produção** até chegar carga local/importada?
8. **Identidade visual e nomes do varejo:** o `retailProfile` (`grocery`, `general`, `electronics`, `mixed`) deve também especializar o **nome da loja** (ex.: *Mercado Aurora*, *Eletro Continental*, *Magazine Primavera*)? Guiar o arquétipo do `procgen-buildings` deixa de ser opcional: sem isso, o ramo simulado e o desenhado (hoje sorteado pelo `seed`) divergem.
9. **Exportação rodoviária desde a Era 0:** ativar nós de entrada/saída de caminhões de carga nas bordas da rodovia regional (reaproveitando `World.entryNode()`, além do terminal ferroviário — o porto não é construído hoje) para exportação e importação rodoviária?
10. **Tipos órfãos (`mine`, `port`, `airport`, `mall`):** criar caminhos de construção para eles (ex.: `mine` no pool industrial do `runMarket()` em mapas com minério; `port` pela Prefeitura em mapas `litoral`; `airport`/`mall` por demanda na Era 2–3) como parte do Plano C, ou tratar `ore` como sempre importado e deixar `port`/`airport`/`mall` fora do escopo?

### Sobre o Plano D (Desgaste de Vias ↔ Veículos)
11. **Intensidade do impacto na velocidade:** penalidade máxima de `-20%` em `wear = 1,0` (começando em `wear > 0,45`) parece equilibrada, ou prefere penalidade mais forte (ex.: até `-35%`) para tornar o recapeamento ainda mais visível no tráfego?

### Sobre o Plano E (Mercado de Veículos & Seminovos)
12. **Concessionária como lote próprio ou perfil comercial:** modelar concessionária/revenda como mais um `retailProfile` de `com` (com pátio amplo de carros) ou como um `KindDef` dedicado (ex.: `carDealer`) no catálogo?
13. **Venda entre moradores vs. intermediário:** permitir também negociação direta entre moradores via pool da cidade (útil na Era 0 antes de existirem concessionárias) e concessionárias/revendas assumindo a maior parte do volume a partir da Era 1?
