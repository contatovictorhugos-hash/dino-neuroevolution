# Tap Dino v2 — Fundamentos de Neuroevolução na Prática

> **Nota pedagógica:** este documento foi escrito como uma aula direta de professor para um programador experiente que está dando os primeiros passos em Inteligência Artificial e Neuroevolução. Todos os conceitos aqui aparecem literalmente rodando no código de [nn.js](file:///Users/marciohugo/Documents/dino-neuroevolution/js/nn.js), [game.js](file:///Users/marciohugo/Documents/dino-neuroevolution/js/game.js), [visualizer.js](file:///Users/marciohugo/Documents/dino-neuroevolution/js/visualizer.js) e [main.js](file:///Users/marciohugo/Documents/dino-neuroevolution/js/main.js).

---

## 1. Resumo Executivo e Visão Geral da Arquitetura

No **Tap Dino**, nenhum dinossauro recebeu uma única regra `if (obstaculoPerto) pular()`. Em vez disso, cada indivíduo carrega uma pequena **rede neural** inicializada com números aleatórios. A cada geração, dezenas de indivíduos correm juntos na mesma pista; os que se saem melhor sobrevivem, se reproduzem com pequenas alterações aleatórias e geram a próxima geração. Esse ciclo se chama **neuroevolução**: a junção de *redes neurais* (como o agente decide) com *algoritmos genéticos* (como o agente melhora ao longo do tempo).

```mermaid
flowchart LR
    A["Ambiente (game.js)"] -->|"10 sensores normalizados"| B["Rede Neural 10→10→2 (nn.js)"]
    B -->|"Pular / Abaixar (> 55%)"| A
    A -->|"score + bônus - penalidades"| C["Fitness (Reward Shaping)"]
    C -->|"Elitismo + Torneio + Mutação/Crossover"| D["Algoritmo Genético (main.js)"]
    D -->|"Nova geração (50 cérebros)"| A
    B -.->|"Pesos, biases, ativações"| E["Visualizador e Inspeção (visualizer.js)"]
    D -.->|"Histórico e diversidade"| E
```

Na passagem da **V1** para a **V2**, o objetivo foi duplo: tornar o jogo mais rico e desafiador (mantendo a estética minimalista em papel) e transformar o próprio aplicativo em um laboratório didático onde cada decisão de engenharia de IA pode ser vista, inspecionada e testada.

---

## 2. O Que Mudou da V1 para a V2

| Dimensão | Tap Dino V1 | Tap Dino V2 | Por que isso importa |
| :--- | :--- | :--- | :--- |
| **Rede neural** | `6 → 8 → 2` (66 parâmetros) | `10 → 10 → 2` (132 parâmetros) | Mais capacidade para combinar 2 obstáculos e velocidade vertical |
| **Sensores** | Apenas 1 obstáculo; sem `vy` nem `TTC` | 2 obstáculos + `TTC` + `vy` | Elimina "cegueira" em combos e facilita julgar tempo de impacto |
| **Obstáculos** | 3 cactos + pássaro (após 160 pts) | 3 cactos + pássaro + `bird-swoop` (senoidal) + `boulder` (rolante rápido) + 3 combos | Força o cérebro a aprender *timing*, abaixar e *fast-fall* |
| **Currículo** | Pássaros surgiam tarde (160 pts) | 4 fases progressivas (aéreos já em 90 pts) | Reduz o "abismo evolutivo" e cria curva mais rica |
| **Aleatoriedade** | `Math.random()` livre | PRNG determinístico (`Mulberry32`) + opção de semente fixa | Permite testes reproduzíveis e comparação justa |
| **Fitness** | Apenas `score` | `score + bônus - 1.5 × pulos inúteis` | Guia a evolução (*reward shaping*) sem depender só de sorte |
| **Reprodução** | Só crossover + 6% aleatório | `Híbrido`, `Só mutação` e `Crossover` + mutação adaptativa | Permite observar o problema da permutação e fuga de estagnação |
| **Observabilidade** | 1 linha de visão, sem hitboxes nem inspeção | 2 linhas de visão + `TTC`, hitboxes, biases, hover no neurônio, gráfico de diversidade | Funciona como um *debugger* e *profiler* da rede |
| **Modos de uso** | Treino e Solo (perdia a geração ao sair) | Treino, Solo e **Humano vs IA** (preservando a geração!) | Permite sentir a física e desafiar o próprio agente |

---

## 3. Como um "Cérebro" Pensa: A Rede Neural (`js/nn.js`)

Se você já domina programação tradicional, pense na classe `NeuralNetwork` como **uma função pura parametrizada**:

- Em código comum: `function decidir(entradas)` usa `if`, `else` e constantes escolhidas por você.
- Em uma rede neural: `predict(entradas)` faz sempre a mesma conta matricial; o que muda o comportamento são apenas os **132 números em ponto flutuante** (`Float32Array`) chamados de **pesos** (*weights*) e **viéses** (*biases*).

### 3.1 Arquitetura `10 → 10 → 2`

Na V2, o cérebro tem três camadas:
- **Entrada (`10`):** os 10 sensores lidos do jogo.
- **Oculta (`10`):** 10 neurônios intermediários que combinam os sensores para detectar padrões (ex.: *"obstáculo perto + baixo + vindo rápido"*).
- **Saída (`2`):** probabilidade de `Pular` (índice `0`) e `Abaixar` (índice `1`).

Quantos parâmetros existem para evoluir? Exatamente:

\[
\underbrace{10 \times 10}_{w_1} + \underbrace{10}_{b_1} + \underbrace{10 \times 2}_{w_2} + \underbrace{2}_{b_2} = 132 \text{ parâmetros}
\]

### 3.2 A conta de cada neurônio (Soma Ponderada + Bias + Ativação)

Cada neurônio faz uma média ponderada das entradas e soma um `bias` (que funciona como um *offset* ou "tendência natural" a ativar mesmo sem estímulo):

\[
z_j = b_j + \sum_{i} w_{ji} \cdot x_i
\]

Depois disso, o resultado passa por uma **função de ativação** não linear. Sem não linearidade, empilhar camadas de multiplicações e somas equivaleria a uma única equação linear simples.

- Na **camada oculta**, usamos `tanh(z)`: comprime qualquer número para o intervalo \([-1, +1]\). Como é centrada em zero, valores negativos podem inibir neurônios seguintes e positivos podem excitá-los.
- Na **camada de saída**, usamos `sigmoid(z)`: comprime o resultado para \([0, 1]\), fácil de interpretar como "confiança" na ação:

\[
\sigma(z) = \frac{1}{1 + e^{-z}}
\]

No jogo ([game.js](file:///Users/marciohugo/Documents/dino-neuroevolution/js/game.js)), uma ação dispara quando a saída ultrapassa o **limiar `0.55`** (`55%`) e vence a outra saída. Se ambas ficarem abaixo de `0.55`, o dino simplesmente continua correndo (ou caindo normalmente).

### 3.3 Inicialização Xavier e por que a Diversidade começa perto de `~33%`

Quando criamos um cérebro aleatório, não sorteamos pesos gigantes entre `-100` e `+100`. Se fizéssemos isso, `tanh` e `sigmoid` saturariam imediatamente em `-1` ou `+1` (onde quase não respondem mais às entradas). Por isso usamos **inicialização Xavier/Glorot**:

\[
\sigma_w = \sqrt{\frac{2}{n_{\text{in}} + n_{\text{out}}}}
\]

Um efeito colateral curioso que você pode ver na V2 logo na Geração 1: mesmo com 50 cérebros 100% aleatórios, o indicador **Diversidade** começa perto de **`33%`**, não `100%`. Isso não é bug! Nossa métrica mede a distância RMS média entre pares de redes dividida pela escala de saturação `1.4`. Como Xavier mantém os pesos compactos perto de zero, a distância típica inicial fica em torno de `0.46`, logo \(0.46 / 1.4 \approx 33\%\). À medida que a população converge para um bom cérebro, esse número cai (por exemplo, para `15%–25%`), sinalizando perda de variedade genética.

### 3.4 Versionamento de Modelo

Em `toJSON()` adicionamos `version: 2`, e `fromJSON()` agora valida se o arquivo importado tem exatamente **10 entradas**. Isso é o equivalente em ML ao *schema validation* de uma API: um cérebro salvo da V1 (6 entradas) não pode ser carregado silenciosamente na V2 sem quebrar a semântica dos sensores.

---

## 4. Engenharia de Features: Dar Olhos Melhores Vale Mais que Aumentar a Rede

Um dos segredos mais práticos de Machine Learning é: **antes de aumentar o tamanho da rede, melhore as entradas (*features*)**. Na V1, `getNextObstacles()` já encontrava dois obstáculos futuros, mas o loop do jogo entregava **apenas o primeiro** para a rede. Em alta velocidade ou em combos, o dino literalmente só enxergava o próximo perigo depois de já estar caindo no ar em cima dele.

Os **10 sensores da V2** (em `buildInputs` de [game.js](file:///Users/marciohugo/Documents/dino-neuroevolution/js/game.js)):

| # | Rótulo | Fórmula / Escala | O que ensina à rede |
| :-: | :--- | :--- | :--- |
| 1 | `Dist. 1` | `min(1, dist1 / 560)` | Distância em pixels até o obstáculo mais próximo |
| 2 | `TTC 1` | `min(1, (dist1 / (speed × speedMult)) / 65)` | **Time-to-Collision**: em quantos frames vai bater! |
| 3 | `Larg. 1` | `min(1, obs1.w / 60)` | Se é cacto fino, grupo largo ou pássaro |
| 4 | `Alt. 1` | `min(1, obs1.h / 55)` | Altura do obstáculo |
| 5 | `Vão 1` | `min(1, (GROUND_Y - bottom1) / 90)` | Altura livre sob o obstáculo (chão = `0`, aéreo > `0`) |
| 6 | `Dist. 2` | `min(1, dist2 / 700)` | Distância até o **2º obstáculo** (prepara combos!) |
| 7 | `Vão 2` | `min(1, (GROUND_Y - bottom2) / 90)` | Se o 2º obstáculo é terrestre ou aéreo |
| 8 | `Vel. jogo` | `(speed - 6.2) / (16.5 - 6.2)` | Velocidade global atual da pista |
| 9 | `Alt. dino` | `min(1, (GROUND_Y - dino.y) / 115)` | Altura atual do dino em relação ao chão |
| 10 | `Vel. Y` | `clamp(dino.vy / 12, -1, 1)` | Se o dino está subindo (`< 0`) ou descendo (`> 0`) |

### Por que `TTC 1` é tão poderoso?

Sem o `TTC` (*Time-to-Collision*), a rede precisa aprender sozinha a fazer uma divisão não linear (`distância ÷ velocidade`) usando apenas somas e `tanh`. Pior ainda: na V2, o `boulder` se move **`1.22×` mais rápido** que um cacto, e o `bird-swoop` **`1.12×`**. Ao entregar o `TTC 1` já calculado em frames, você poupa a rede de reaprender física básica e deixa os 10 neurônios ocultos livres para aprender **decisão**.

---

## 5. Ambiente, Currículo e Determinismo (`js/game.js`)

### 5.1 Progressão em 4 Fases (Currículo)

Em vez de jogar todos os obstáculos difíceis logo no segundo 0 — o que faria 99% dos cérebros aleatórios morrerem antes de aprender o básico — a V2 organiza o desafio em 4 fases:

1. **Fase 1 · Cactos (`0–90`):** só cactos. A rede aprende a base: *pular na hora certa*.
2. **Fase 2 · Aéreos (`90–220`):** entram pássaros (antecipados de `160` para `90`!) e `boulder` rolante (`1.22×`). Isso força o uso de `Vão 1` e da ação `Abaixar` mais cedo.
3. **Fase 3 · Combos (`220–450`):** entram `bird-swoop` (trajetória senoidal `baseY + sin(phase) × 14`) e três pares combinados (`cacto → pássaro médio`, `pássaro médio → cacto`, `cacto baixo → cacto alto`). Aqui *fast-fall* (apertar `Abaixar` no ar para cair mais rápido) deixa de ser luxo e vira necessidade.
4. **Fase 4 · Alta Vel. (`450+`):** combos mais frequentes (`32%`), velocidade máxima de até `16.5` (contra `14.0` na V1) e ciclo dia/noite minimalista.

Note também um cuidado de **design de nível**: um `boulder` é mais rápido que um cacto. Se ele nascesse logo atrás de um cacto, ultrapassaria o cacto no meio do caminho criando uma parede impossível. A função `canSpawnBoulder()` evita isso checando a margem mínima de `220px`.

### 5.2 PRNG Determinístico (Mulberry32)

Em programação, você jamais confiaria em um benchmark que roda em cenários diferentes a cada execução. Em IA, acontece a mesma coisa: se a geração 8 der sorte de pegar só cactos fáceis e a geração 9 pegar 3 combos seguidos, parece que a população "desaprendeu", quando foi apenas **ruído de avaliação**.

Por isso a V2 substitui `Math.random()` no gameplay pelo gerador pseudoaleatório **Mulberry32** com semente (`seed`):

- Tudo o que afeta a pista (tipo, altura, combo, espaçamento) usa exclusivamente `this.rng()`.
- Efeitos cosméticos (poeira, fase da perna) continuam usando `Math.random()`.
- Resultado comprovado nos testes: com a mesma semente, uma pista com **1 dinossauro** e uma pista com **50 dinossauros** são **idênticas frame a frame**.

> **Atenção ao lado oposto (*overfitting*):** se você deixar a **Semente fixa** ligada durante todo o treino, a IA pode "decorar" a sequência daquela única pista e morrer rapidamente quando você trocar a semente. Use semente fixa para *comparar estratégias de forma justa*, e semente aleatória para *treinar um jogador generalista*.

---

## 6. Função de Fitness e *Reward Shaping*

Na V1, a nota de cada dino era apenas o tempo de sobrevivência (`fitness = score`). Isso cria dois problemas clássicos:
1. Um dino que pula freneticamente no vazio recebe a mesma nota de um dino preciso.
2. Superar um pássaro abaixando vale o mesmo que ter sorte de não aparecer nenhum pássaro.

Na V2, aplicamos **Reward Shaping** (modelagem de recompensa):

\[
\text{fitness} = \max\Big(0,\; \text{score} + \underbrace{8\,N_{\text{cactos}} + 14\,N_{\text{especiais}} + 12\,N_{\text{abaixadas}}}_{\text{bônus}} - \underbrace{1.5\,N_{\text{pulos\_inúteis}}}_{\text{penalidade}}\Big)
\]

- Passar de cacto: `+8`.
- Passar de obstáculo especial (`bird`, `bird-swoop`, `boulder`): `+14`.
- Passar **abaixado** por baixo de um pássaro médio/senoidal: `+12` extras (incentivo direto ao comportamento desejado).
- Pular sem nenhum obstáculo em menos de `250px`: `-1.5` (desestimula pulos compulsivos).

**Alerta de professor (*Reward Hacking*):** em IA, agentes são ótimos em encontrar brechas no que você *mede*, não no que você *quer*. Se déssemos `+50` toda vez que o dino abaixasse em qualquer lugar, ele aprenderia a andar agachado até morrer no primeiro cacto. Por isso o bônus de abaixar só é contabilizado *depois* que o obstáculo aéreo fica para trás!

---

## 7. Algoritmo Genético: Aprender sem Backpropagation (`js/main.js`)

Se você já ouviu falar de Deep Learning, talvez tenha ouvido sobre **backpropagation** e **gradiente descendente**. Eles funcionam quando você sabe calcular "qual seria o erro" em cada passo (por exemplo, comparar a foto de um gato com o rótulo `"gato"`).

No Tap Dino, em um frame específico em que o dino está no ar, ninguém diz a ele se a saída certa era `Pular = 0.23` ou `0.41`. Só sabemos, ao final da corrida, *quem sobreviveu mais e pontuou melhor*. É aí que entra o **algoritmo genético**:

1. **Avaliação:** todos os `N` dinossauros correm na mesma pista e recebem uma `fitness`.
2. **Elitismo:** os `3` melhores clones passam intactos para a próxima geração (+ `1` clone do melhor cérebro histórico `bestEverBrain`). Garante que o conhecimento nunca se perca.
3. **Seleção por Torneio:** sorteamos `4` indivíduos entre os `40%` melhores e escolhemos o de maior `fitness`. Dá vantagem aos fortes sem zerar a chance de soluções diferentes.
4. **Reprodução (3 estratégias selecionáveis na V2):**
   - **Só mutação (`asexual`):** clona um vencedor e aplica ruído gaussiano.
   - **Crossover:** mistura pesos de dois pais (`45%` pai A, `45%` pai B, `10%` média) + mutação.
   - **Híbrido (padrão):** reserva `20%` da população para **clones dos elites com micro-mutação** (`rate: 18%, strength: 14%`) para refinar o pico atual, e cria o restante por crossover + mutação + imigrantes aleatórios.
5. **Mutação Adaptativa (Exploração vs Explotação):** se a melhor `fitness` não melhorar pelo menos `1%` por várias gerações seguidas (`stagnationCount > 2`), a V2 automaticamente **aumenta a taxa de mutação** (até `2.2×`), a força da perturbação (até `0.85`) e a fração de imigrantes aleatórios (de `6%` para até `16%`). Quando a população volta a evoluir, a mutação relaxa de volta ao valor do slider.

### O Problema da Permutação (por que Crossover nem sempre vence)

Imagine dois cérebros ótimos para jogar Tap Dino:
- No **Pai A**, o neurônio oculto `H1` detecta "cacto perto" e `H2` detecta "pássaro médio".
- No **Pai B**, é exatamente o contrário: `H1` detecta "pássaro médio" e `H2` detecta "cacto perto".

Ambos funcionam igualmente bem — porque a ordem dos neurônios ocultos é arbitrária. Mas se você fizer crossover ingênuo misturando o `H1` de A com o `H1` de B, pode nascer um filho confuso! É por isso que na V2 você pode alternar entre **Híbrido**, **Só mutação** e **Crossover** e observar na prática qual se comporta melhor no gráfico. (Em nosso teste *headless* de 12 gerações com 50 indivíduos e semente `777`, os três evoluíram rápido e sem `NaN` — mas vale você rodar várias sementes para tirar conclusões!)

---

## 8. Observabilidade e Debug em IA (`js/visualizer.js`)

Em projetos de IA, é muito fácil ficar olhando uma barra de progresso sem entender *por que* o modelo faz algo estranho. A V2 trata visualização como ferramenta de depuração:

- **Hitboxes tracejadas:** revelam exatamente a caixa de colisão (um pouco menor que o sprite, para ser justa).
- **Linhas de visão duplas:** mostram em tempo real o `Obs #1` (teal, com distância e `TTC` em frames) e o `Obs #2` (âmbar, `#2`).
- **Biases visíveis e cores consistentes:** o ponto acima de cada neurônio oculto/saída mostra o sinal (teal = positivo, coral = negativo) e a magnitude do `bias`. Na saída, `Pular` agora é sempre teal e `Abaixar` sempre coral.
- **Inspeção por hover:** passar o mouse em qualquer neurônio isola suas conexões e exibe sua ativação, bias e a entrada/neurônio oculto de **maior peso absoluto**.
- **Curva de Diversidade no gráfico:** permite enxergar imediatamente quando a população "clonou" demais (estagnação iminente).

---

## 9. Bugs e Inconsistências da V1 Corrigidos na V2

Durante a leitura completa da V1, encontramos e corrigimos cinco pontos reais que atrapalhavam tanto o jogo quanto o aprendizado:

1. **Perda do treino ao entrar no modo Solo:** na V1, sair de `Assistir melhor` chamava `createRandomPopulation()` e jogava fora os outros 49 cérebros da geração atual. Na V2, `snapshotTrainingIfNeeded()` salva e restaura a população intacta (inclusive no modo `Humano vs IA`).
2. **`bestEverScore` contaminado:** na V1, o recorde global era sobrescrito dentro do loop de frame mesmo durante corridas solo. Na V2, o recorde só é atualizado ao encerrar uma geração de treino.
3. **2º obstáculo ignorado:** `getNextObstacles()` já coletava 2 obstáculos, mas `step()` usava só `[0]`. Agora ambos entram na rede (e na visualização), e a lista é ordenada por `x` para lidar com `boulder`/`bird` mais rápidos.
4. **Comentário enganoso sobre micro-mutação:** em `main.js` da V1 havia o comentário *"Slightly mutated copy of best to exploit current peak"*, mas a estratégia não existia no código. Na V2 ela é implementada explicitamente (`20%` dos elites no modo `Híbrido` e `Só mutação`).
5. **Cor inconsistente na saída `Abaixar`:** no canvas da V1, tanto `Pular` quanto `Abaixar` acendiam em teal, enquanto no rodapé `Abaixar` era coral. Agora canvas e rodapé usam a mesma linguagem visual.

---

## 10. Roteiro de 5 Experimentos Práticos para Você Fazer

Use a própria V2 como caderno de laboratório:

1. **Experimento do Determinismo:** ligue `Semente fixa`, escolha velocidade `20×` e deixe rodar 10 gerações com `Híbrido`. Anote o recorde da G10. Depois clique em `Reiniciar`, mude para `Só mutação` (mantendo a **mesma semente**) e compare!
2. **Experimento do Overfitting:** depois que a IA passar de `400` pts em uma semente fixa, **desligue** `Semente fixa` ou clique em `↻` (nova semente). Observe quanto a pontuação cai na primeira geração em pista desconhecida.
3. **Experimento da Estagnação:** desligue `Adaptativa`, baixe `Mutação` para `2%` e observe a linha cinza de **Diversidade** despencar no gráfico enquanto a curva de desempenho achata. Depois religue `Adaptativa` e veja o texto da mutação subir automaticamente (`2% → ...`).
4. **Experimento de Diagnóstico:** ative `Hitboxes` e `Linhas de visão`, passe o mouse no nó de saída `Abaixar` e veja qual neurônio oculto (`H*`) e quais sensores (`Vão 1`, `Alt. 1`, `TTC 1`) têm os maiores pesos quando um pássaro médio se aproxima.
5. **Experimento Humano vs IA:** clique em `Jogar (vs IA)` após algumas gerações de treino e tente vencer a IA em uma pista de `Fase 3` com combos. Preste atenção no momento em que *você* usa *fast-fall* (`↓` no ar) — é o mesmo truque que a IA precisa descobrir!

---

## 11. Próximos Passos (Se Você Quiser uma V3)

- **Avaliação multi-semente:** avaliar cada cérebro em 3 sementes diferentes e tirar a média da `fitness` para eliminar definitivamente a "sorte".
- **Web Worker / modo *headless*:** mover a simulação em `50×`/`200×` para fora da thread de UI.
- **NEAT (evolução de topologia):** em vez de fixar `10 → 10 → 2`, deixar o próprio algoritmo genético criar e remover conexões e neurônios.
- **Reinforcement Learning (DQN / PPO):** comparar neuroevolução com aprendizado por reforço usando gradientes e *replay buffer*.

---

## 12. Glossário Rápido (IA ↔ Engenharia de Software)

| Termo de IA | Equivalente em Engenharia de Software |
| :--- | :--- |
| **Peso / Bias (`w`, `b`)** | Parâmetros numéricos / constantes de configuração aprendidas automaticamente |
| **Forward pass (`predict`)** | Execução pura de uma função determinística de decisão |
| **Feature Engineering** | Projetar boas estruturas de entrada (ex.: entregar `TTC` em vez de só `dist`) |
| **Fitness / Reward Shaping** | Função de *score* / métrica de benchmark que define o que é "bom" |
| **Reward Hacking** | Explorar uma falha na métrica (burlar o KPI sem cumprir o objetivo real) |
| **Overfitting** | Código/configuração que só passa no teste fixo e falha em produção |
| **Seeded PRNG** | *Fixture* determinística para testes reproduzíveis |
| **Elitismo** | Manter em produção a melhor versão anterior (*rollback-safe*) |
| **Exploração vs Explotação** | Tentar uma arquitetura nova vs. otimizar um ajuste fino na atual |
| **Problema da permutação** | Fazer *merge* linha a linha de dois arquivos com funções na ordem trocada |
