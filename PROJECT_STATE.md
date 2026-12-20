# Tiny Transit & Tea — Estado do Projeto & Handoff

> **Propósito deste arquivo:** Manter o contexto completo do projeto (conceito, arquitetura, o que já foi implementado e próximos passos) para que qualquer sessão em outro dispositivo possa continuar o desenvolvimento sem perda de contexto.
> **Última atualização:** 2026-12-20 (Estação 2 tiles, Árvores, Postes, Túneis & Viadutos modulares)

---

## 1. Ideia & Conceito do Jogo
- **Título provisório:** *Tiny Transit & Tea*
- **Gênero:** Cozy Sandbox Top-Down Isométrico (estilo maquete/diorama)
- **Engine:** Three.js + TypeScript + Vite
- **Filosofia Cozy:**
  - Sem falência, sem cronômetros punitivos, sem colisões destrutivas de trens.
  - O jogador molda um vale em miniatura, traça trilhos curvos entre estações temáticas (*Estufa de Chá*, *Padaria de Outono*, *Sebo*, *Observatório*) e decora o cenário ao redor.
  - Quanto mais aconchegante e variado o trajeto (cerejeiras, riachos, pontes, lanternas), maior o **Encanto da Viagem**, gerando **Cartões-Postais** dos passageiros e desbloqueando novas peças.

---

## 2. Stack & Estrutura Atual de Arquivos

```text
Cozy-Game/
├── index.html                   # Entrada HTML + HUD mínima (horário, ferramentas, dicas)
├── package.json                 # Vite + TypeScript + Three.js
├── tsconfig.json                # Config TS estrita (ES2022 + bundler)
├── vite.config.ts               # Base './' para deploy estático fácil
├── PROJECT_STATE.md             # Este arquivo de continuidade
└── src/
    ├── main.ts                  # WebGLRenderer, loop principal, raycasting, bindings da HUD
    ├── style.css                # Estilo cozy em tons creme/terracota
    ├── core/
    │   └── IsoCamera.ts         # Câmera ortográfica isométrica (pitch ~35.264°, yaw 45° + Q/E 90°)
    ├── systems/
    │   ├── Atmosphere.ts        # Iluminação + neblina + chuva leve + presets (Manhã/Outono/Crepúsculo)
    │   ├── AudioSystem.ts       # Web Audio API procedural (SFX táteis, apito do trem, chuva)
    │   ├── CozyScore.ts         # Pontuação de Encanto do Vale + álbum de 6 Cartões-Postais
    │   └── SaveSystem.ts        # Auto-save em localStorage + exportar/importar maquete .json
    └── world/
        ├── BakeryModel.ts       # Padaria Cozy (toldo listrado, vitrine, cestas de pão, pretzel) otimizada
        ├── CottageModel.ts      # Casa Cozy detalhada (enxaimel, varanda, chaminé, lenha) otimizada via mergeGeometries
        ├── DioramaScene.ts      # Tabuleiro 16x16, terreno moldável (6 níveis), rampas, previews, Undo/Redo, props
        ├── GreenhouseModel.ts   # Estufa com mureta de tijolos, vidro translúcido e plantas internas
        ├── LampAssets.ts        # 3 postes de rua otimizados (Clássico, Jardim, Duplo) + thumbnails 3D
        ├── MariaFumacaModel.ts  # Modelo 3D detalhado da Maria Fumaça, tender de carvão e vagão
        ├── ObservatoryModel.ts  # Observatório com torre, cúpula terracota e telescópio
        ├── StationAssets.ts     # Factory das estruturas temáticas e estações + passageiros
        ├── TeaShopModel.ts      # Casa de Chá com cúpula octogonal, toldo sálvia e fumaça
        ├── TrackNetwork.ts      # Grafo multicamada (gx,gz,level), curvas, T/+, túneis em arco, pontes e viadutos
        ├── TrainStationModel.ts # Estação de Trem de 2 tiles (telhado azul-ardósia, relógio, plataforma, fumaça)
        ├── TrainSystem.ts       # Maria Fumaça + tender + vagão (breadcrumbs, paradas em estações, vapor)
        └── TreeAssets.ts        # 5 árvores low-poly otimizadas (cache + mergeGeometries) + thumbnails 3D
```

---

## 3. O que já foi feito (Checklist)

### Fase 1 — Maquete Base & Câmera Isométrica (Concluída)
- [x] Setup inicial do projeto com **Vite + TypeScript + Three.js** (`npm install` e `npm run build` validados).
- [x] `IsoCamera.ts`:
  - `OrthographicCamera` com ângulo isométrico real (`~35.264°` pitch, `45°` yaw).
  - Pan suave com `WASD` / Setas ou arrastando o mouse.
  - Zoom suave com scroll do mouse (`0.55x` a `2.6x`).
  - Rotação discreta de `90°` com `Q` e `E` usando interpolação exponencial.
- [x] `Atmosphere.ts`:
  - `HemisphereLight` + `DirectionalLight` com sombras macias (`PCFSoftShadowMap`, 2048x2048).
  - `FogExp2` e `ACESFilmicToneMapping`.
  - 3 presets com transição suave: **Manhã**, **Outono** e **Crepúsculo** (no crepúsculo as lanternas brilham mais forte).
- [x] `DioramaScene.ts`:
  - Base física de maquete (corte de terra em camadas).
  - Grid `16x16` com riacho sinuoso, água translúcida animada e colinas suaves.
  - Indicador visual de *hover* na célula sob o cursor.
  - Ferramentas iniciais na HUD: **Inspecionar**, **Árvore** (pinheiro ou cerejeira), **Lanterna** (com `PointLight` e oscilação suave) e **Remover**, com animação *pop-in* (`easeOutBack`) e balanço leve ao vento.

---

## 4. Como rodar em outro dispositivo

Localização atual do projeto neste computador: `C:\Users\duloc\Documents\Cozy-Game` (disco local NTFS). *(Backup sincronizado em `h:\Meu Drive\AntigravityIDE\Cozy-Game` sem `node_modules/` nem `dist/`.)*

```bash
npm install
npm run dev
```

Para validar tipos e gerar build de produção:
```bash
npm run build
```

> **Nota sobre sincronização:** O projeto conta com `.gitignore` ignorando `node_modules/` e `dist/`. Evite rodar `npm install` diretamente dentro de unidades virtuais do Google Drive (`H:\`), pois o driver virtual falha com `TAR_ENTRY_ERROR EBADF`. Prefira sincronizar via Git ou copiar apenas o código-fonte (sem `node_modules`).

---

## 5. Próximos Passos (Roadmap)

### Fase 2 — Sistema de Trilhos & Primeiro Trem (Concluída)
- [x] `TrackNetwork.ts`:
  - Ferramenta **Trilho** no grid com suporte a clique e arraste (iniciando em células vazias e interpolando passos ortogonais).
  - Renderização modular por célula (retas, curvas de 90° suaves, **entroncamentos em T**, **cruzamentos `+`** e **Buffer Stops** automáticos em fins de linha).
  - **Switch interativo em bifurcações (T):** ao passar o mouse sobre uma bifurcação em T, uma seta 3D aparece indicando a direção ativa; clicar alterna entre seguir reto ou entrar no desvio (cruzamentos `+` não têm switch e sempre seguem reto).
  - Pontes de madeira com pilares automáticos quando o trilho cruza células de água (`kind === 'water'`).
- [x] `DioramaScene.ts` (Rampas automáticas & mapa limpo):
  - Mapa inicia sem lanternas pré-posicionadas; árvores iniciais nascem em escala normal (`1.0`) e sem ocupações invisíveis no grid.
  - Quando um trilho liga uma célula de grama (`0.36`) a uma colina adjacente (`0.72`) com trilho, a célula de grama se transforma automaticamente em uma **rampa 3D inclinada** e os trilhos acompanham exatamente a inclinação da superfície.
  - **Bloqueio de curvas/desvios em rampas:** rampas conectam apenas no eixo da inclinação (`getConnectedNeighbor`), permitindo curvas e trilhos do mesmo nível passarem normalmente ao lado de uma rampa sem interferência.
- [x] `TrainSystem.ts`:
  - Locomotiva low-poly + 2 vagões coloridos navegando diretamente pelo grafo de células (`curGx, curGz`) com rastro de breadcrumbs para manter os vagões sempre espaçados sem esmagar.
  - Suporta múltiplos loops, cruzamentos `+` (segue reto) e entroncamentos em `T` sem nunca reiniciar ou teleportar ao adicionar/remover trilhos.
  - Em caminhos abertos, o trem **para suavemente antes do Buffer Stop** e retoma o percurso automaticamente se o jogador estender a linha ou fechar um loop; se o trilho sob a locomotiva for apagado, ela recua para o bloco anterior com trilho e continua caso haja saída (ou aguarda no Buffer Stop).
  - Pool de partículas de vapor + botão **Trem: Ligado/Pausado** na HUD.
- [x] Circuito oval inicial já montado na maquete para visualização imediata.

### Fase 3 — Estações, Terreno & Undo/Redo (Concluída)
- [x] `StationAssets.ts`:
  - 4 estruturas low-poly: **Casa** (residência aconchegante) e 3 estações temáticas (**Estufa de Chá**, **Padaria de Outono** e **Observatório**), com janelas que brilham no entardecer/crepúsculo e pequenos passageiros estilizados na plataforma das estações.
  - O trem só para diante da **frente da plataforma** das estações (não para mais ao passar atrás ou nas laterais); estruturas têm pré-visualização translúcida e rotação via **Scroll do mouse** (ou `R`), igual à Rampa.
- [x] `TrainSystem.ts`:
  - Parada automática de `2.0s` quando o trem passa ao lado de uma estação.
- [x] `DioramaScene.ts` & HUD (`index.html`, `main.ts`):
  - Menu inferior organizado por categorias (**Inspecionar**, **Trilho**, **Objetos** `[Árvore, Lanterna]`, **Estruturas** `[Casa, Estufa, Padaria, Observatório]`, **Terreno** `[Elevar, Rebaixar]`, **Remover**).
  - Sistema completo de **Undo / Redo** (`Ctrl+Z` / `Ctrl+Y` e botões na HUD) agrupado por traço/clique, preservando terreno, trilhos, switches e construções.

### Fase 4 — Áudio, Cartões-Postais & Save/Load (Concluída)
- [x] `AudioSystem.ts`:
  - Efeitos sonoros 100% procedurais via Web Audio API (clique de trilho, colocação de objetos/estruturas, remoção, switch de bifurcação e apito suave ao parar em estações).
  - Botão **Chuva** na HUD combinando chuva visual em `Atmosphere.ts` + som ambiente suave.
- [x] `CozyScore.ts`:
  - Cálculo de **Encanto do Vale** e álbum interativo com **6 Cartões-Postais** desbloqueáveis com notificações toast.
- [x] `SaveSystem.ts`:
  - Auto-save contínuo no `localStorage`, além de botões **Exportar**, **Importar (.json)** e **Resetar**.

### Fase 5 — Modo Foto & Polimento (Concluída)
- [x] **Modo Foto (`F` / botão câmera na barra lateral):**
  - Oculta toda a HUD e o indicador de hover, liberando câmera livre para enquadramento.
  - Botão **Tirar Foto (.png)** baixa uma captura limpa (`tiny-transit-and-tea.png`) diretamente do canvas WebGL.
- [x] **Polimento & Build:**
  - Disposição automática de geometrias ao remover objetos em `DioramaScene.ts`.
  - Code-splitting de `three` em chunk dedicado no `vite.config.ts`.

- [x] **6 Níveis de Terreno, Picos Nevados & Túneis Multicamada (Pós-MVP):**
  - **Alturas ajustadas:** `Água (0.14)` · `Grama / 0 (0.36)` · `Colina / +1 (0.92)` · `Montanha / +2 (1.48)` · `Encosta / +3 (2.04)` · `Pico Nevado 1 / +4 (2.60)` · `Pico Nevado 2 / +5 (3.16)` — passo de `0.56` por nível, com camada de neve branca no topo dos últimos 2 níveis (`alpine` e `peak`). É possível elevar/rebaixar o terreno acima de túneis mantendo os trilhos subterrâneos intactos.
  - **Rede de trilhos multicamada (`gx,gz,level`):** permite construir trilhos de superfície **por cima de túneis** e também túneis nos níveis intermediários (`0` até `+4`) dentro de montanhas e picos.
  - **Visualização Raio-X por Nível (`0` a `+5`) & Remoção Seletiva:** botão **Raio-X** (`X`) e seletor de nível (`0` a `+5`) permitem enxergar qualquer camada, construir túneis bloco a bloco (incluindo curvas, bifurcações e encruzilhadas internas) e usar **Remover** apenas no nível selecionado. Colocar **Trilho** comum ao lado de uma parede fechada de túnel nunca abre portal nem conecta automaticamente; portais só abrem quando criados com a ferramenta **Túnel**.
  - **Conexão livre no mesmo nível junto a desníveis:** trilhos e curvas no topo de colinas ou na grama conectam livremente no mesmo nível sem serem bloqueados por curvas ou rampas vizinhas.
  - **Rampa Manual na Terraformação:** nova ferramenta **Rampa** em **Terreno** com pré-visualização translúcida e rotação via **Scroll do mouse** (ou tecla `R`).
  - **Otimizações Three.js (`threejs-skills`):**
    - `TrackNetwork.ts`: dormentes unificados em 1 `InstancedMesh` e trilhos/pontes/portais mesclados com `mergeGeometries` (reduzindo centenas de draw calls para ~6 draw calls).
    - `TrainSystem.ts` & `MariaFumacaModel.ts`: 28 pedaços de carvão mesclados por material (`mergeGeometries`), fumaça sem `castShadow` com 2 materiais compartilhados.
    - `Atmosphere.ts` & `DioramaScene.ts`: shadow map `1024x1024`, `PointLight` das lanternas desativada de dia (`Manhã`), materiais compartilhados em árvores/lanternas, `pixelRatio <= 1.5` e `renderer.setAnimationLoop`.
- [x] **Upgrade Visual do Trem ("Maria Fumaça"):**
  - `MariaFumacaModel.ts`: locomotiva a vapor alongada em verde-floresta, bordô e latão (limpa-trilhos gradeado, anel da caldeira, corrimãos, passadiços, cilindros, bielas e floreiras na cabine), seguida por um **Tender de Carvão** com 28 pedaços facetados (`flatShading`) e **Vagão de Passageiros** com janelas iluminadas, além de fumaça low-poly facetada (`Icosahedron`/`Dodecahedron`) saindo da chaminé.
- [x] **Upgrade Visual da Casa & Padaria ("Cozy Cottage" & "Cozy Bakery"):**
  - `CottageModel.ts` & `BakeryModel.ts`: arquitetura enxaimel, telhado terracota com água-furtada e musgo, chaminé com fumaça animada leve (sem `castShadow`), materiais compartilhados e `mergeGeometries`. A **Padaria** apoia direto no terreno (sem deck amplo/passageiros), com paleta creme/caramelo, forno a lenha exterior, toldo listrado vermelho/creme, vitrine iluminada, cestas com baguetes, lousa e placa de pretzel.
- [x] **Novos Modelos de Estruturas Otimizados (`TeaShopModel.ts`, `GreenhouseModel.ts`, `ObservatoryModel.ts`):**
  - **Casa de Chá (`tea_house`):** cúpula octogonal iluminada, mansarda, varanda compacta com toldo verde-sálvia, balcão com banquetas/bule, placa suspensa de bule e fumaça leve (rótulo corrigido de "Estufa" para "Casa de Chá" em `index.html` e `CozyScore.ts`).
  - **Estufa (`greenhouse`):** nova estrutura com mureta de tijolos, vidro translúcido, 2 janelas basculantes no telhado, prateleiras internas com plantas/flores, bancada externa, barril e carrinho de mão.
  - **Observatório (`observatory`):** torre de pedra e enxaimel (~1.5x mais alta em 1 tile), varanda octogonal com escada externa alinhada ao vão, escrivaninha com globo celeste, esfera armilar e cúpula terracota com telescópio de latão.
- [x] **Nova Seção "Pontes", Rampas de Esquina, Cume Nevado & Polimentos:**
  - **Categoria `Pontes` (`index.html`, `DioramaScene.ts`, `TrackNetwork.ts`):** 3 ferramentas com ícones (**Ponte Plana**, **Viaduto +1 nível**, **Rampa Ponte** com rotação), pilares adaptativos à altura e remoção da auto-rampa indevida em pontes.
  - **Terraformação em trilhos e Cume (`summit`):** rebaixar grama com trilho vira ponte; elevar/rebaixar trilho move o nível mantendo o trem sincronizado; nível extra decorativo `summit` no topo `peak` com pirâmide inclinada de neve.
  - **Rampa triangular de esquina:** ao aplicar `Rampa` em uma esquina entre duas rampas perpendiculares, o tile se adapta em triângulo ligando ambas.
  - **Raio-X limpo & Persistência:** desativação de sombras em blocos acima do nível do Raio-X; `captureSnapshot`/`restoreSnapshot` salvam `isBridge`, `rampDir` de viadutos e `isCorner`.
  - **Chave seletora (`switchIndicator`):** setas `ExtrudeGeometry` simétricas que rastreiam de qual braço o trem se aproxima (`getApproachEntryDir`), apontando exatamente para a saída real (incluindo saídas de túneis).
- [x] **Cume Contínuo em Neve, UI Mobile & Clima de Neve:**
  - **Cordilheira contínua (`DioramaScene.ts`):** cumes `summit` usam malha 3×3 contínua com 4 alturas alternáveis ao clicar **Elevar** (`0.62`, `0.48`, `0.74`, `0.86`, salvas em `summitVariants`), faixa lateral sólida de neve (`0.996`) e cobertura inclinada de neve nas rampas `alpine`.
  - **Experiência Mobile & Touch (`IsoCamera.ts`, `index.html`, `style.css`, `main.ts`):** pinça de zoom e pan com 2 dedos, ajuste de frustum em modo retrato, ícones SVG em todas as ferramentas principais (modo só-ícones no dock principal mobile, mantendo texto no submenu), botões de rotação de câmera (`⟲`/`⟳`), botão flutuante **Girar Peça** e gaveta retrátil no canto superior direito para Clima/Som/Raio-X.
  - **Clima de Neve (`Atmosphere.ts`):** sistema leve de partículas (`THREE.Points`, 220 flocos suaves) com botão **Neve** ao lado de **Chuva**.
- [x] **Publicação no GitHub & GitHub Pages:**
  - Repositório publicado em `https://github.com/duloco/tiny-transit-and-tea` (branch `main`).
  - Workflow automático em `.github/workflows/deploy.yml` para build e deploy no GitHub Pages (`https://duloco.github.io/tiny-transit-and-tea/`).
  - `README.md` com botão **Jogar Agora** e `LICENSE` com **PolyForm Noncommercial 1.0.0** (permite baixar e modificar sem fins comerciais, proibindo venda por terceiros).
- [x] **Expansão 2026-12-20 — Estação 2 Tiles, Árvores, Postes, Túneis & Viadutos:**
  - **Estação de Trem de 2 tiles (`TrainStationModel.ts`, `DioramaScene.ts`, `TrainSystem.ts`, `CozyScore.ts`):** telhado azul-ardósia (`#4c6b7a`) diferenciado das casas terracota, água-furtada com relógio, chaminé com fumaça alinhada via `puff.userData.baseX/Y/Z`, toldo alinhado ao telhado principal, plataforma de madeira, porta dupla, guichê, banco, barril, floreira lateral, caixotes e carrinho de bagagem. Ocupação vinculada de 2 tiles (`isPartner`), remoção conjunta, +12 pontos no Encanto do Vale e **parada única do trem apenas no 2º tile** no sentido da viagem.
  - **5 Árvores Low-Poly Otimizadas (`TreeAssets.ts`):** **Cerejeira**, **Pinheiro**, **Carvalho**, **Salgueiro** (sem barril) e **Cipreste** (base mais cheia) com `mergeGeometries`, cache por variante (`userData.sharedGeo = true`), materiais compartilhados, rotação livre (`Scroll`/`R`) e **miniaturas/prints 3D reais** geradas via renderer offscreen temporário no menu **Objetos**.
  - **3 Postes de Rua Otimizados (`LampAssets.ts`):** **Clássico** (`0.58x`), **Jardim** (`0.58x`, fino e sem vinhas) e **Duplo** (`0.62x`), com prints 3D reais no menu, **rotação em 8 passos de 45°**, **snap 3×3 por cursor** (centro, 4 bordas e 4 cantos), **múltiplos postes por tile** (`extraLamps` compatível com o formato de save) e **remoção seletiva** do poste mais próximo do mouse.
  - **Previsualizações translúcidas no *hover* para todas as ferramentas:** trilhos (com auto-alinhamento ao eixo vizinho), túnel (somente perto de borda válida `dot >= 0.16`), pontes/viadutos, rampas, estruturas, árvores e postes.
  - **Túneis em arco e UX de clique/remoção (`TrackNetwork.ts`, `DioramaScene.ts`):** novo portal em arco de tijolo terracota com estrutura de madeira, pedra clara, lanterna emissiva e abertura `0.46 × 0.51` (folga confortável para a Maria Fumaça). Clique em esquina abre **1 portal** no lado clicado (e 2º clique abre outra saída); arrastar ao longo da montanha cria apenas trilho subterrâneo sem portais acidentais; **Remover** perto de uma boca aberta apaga **só aquela boca** preservando o trilho dentro da montanha. Normalização indexed/non-indexed em `addMergedGroup`.
  - **Pontes, Viadutos e Rampas Modulares (`TrackNetwork.ts`, `TrainSystem.ts`):** guarda-corpos automáticos nos lados livres + lanterna de canto na Ponte Plana (corrigido check `!== null`); **Viaduto automático** (pedra sólida sem trilho embaixo / arco de tijolo vazado quando há trilho embaixo, sem *Z-fighting*); priorização de subida na rampa para o viaduto (`level + 1` + `blockedByRampHighEnd`); **fumaça do trem pausada** também ao passar sob viadutos.
  - **Otimização do Raio-X (`DioramaScene.ts`, `TrackNetwork.ts`):** early-return em `setTunnelXRay`, `mat.needsUpdate` apenas ao mudar `transparent`, *fade* suave (`0.20–0.26`) em viadutos/trilhos superiores e ocultação de blocos/neve estritamente acima de `xrayLevel + 1` para reduzir *overdraw* na GPU.

---

## 6. Ideias de Expansão Futura (Pós-MVP)
- **Moinhos e peças animadas:** moinhos de vento nas colinas e rodas d'água girando no riacho para aumentar o Encanto.
- **Mais vagões e novos trens:** vagões temáticos (correio, carga de flores/chá, vagão-restaurante iluminado) e opção de colocar um 2º trem colorido em linhas separadas ou com sinalização simples.
- **Mais decoração:** cercas conectáveis, bancos de praça, campos de lavanda e pequenas pontes de pedestres.
