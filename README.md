# Tap Dino v2 — Evolução Neural

Jogo estilo *dino runner* minimalista com **neuroevolução em tempo real** no navegador, feito em JavaScript puro (Canvas 2D), sem dependências externas. O projeto funciona tanto como jogo quanto como laboratório prático para entender redes neurais e algoritmos genéticos.

## Recursos da V2

- **Rede Neural (`10 → 10 → 2`):** 132 parâmetros em `Float32Array`, ativação `tanh` na camada oculta e `sigmoid` na saída (`Pular` e `Abaixar`, limiar `55%`), inicialização Xavier/Glorot e exportação/importação JSON com validação de versão (`version: 2`).
- **10 Sensores Normalizados:** distância, *Time-to-Collision* (`TTC 1`), largura, altura e vão do 1º obstáculo; distância e vão do **2º obstáculo**; velocidade do jogo; altura do dino; e **velocidade vertical (`Vel. Y`)**.
- **Dificuldade Progressiva em 4 Fases:** cactos, pássaros (incluindo `bird-swoop` em trajetória senoidal), `boulder` rolante mais rápido (`1.22×`), 3 padrões de combo e ciclo dia/noite minimalista.
- **PRNG Determinístico (`Mulberry32`):** opção de **semente fixa** para reproduzir exatamente a mesma sequência de obstáculos e comparar estratégias de forma justa.
- **Reward Shaping:** `fitness` baseada em sobrevivência + bônus por obstáculos superados e passagens abaixadas sob pássaros − penalidade por pulos inúteis.
- **Algoritmo Genético Configurável:** seleção por torneio, elitismo, **3 estratégias de reprodução** (`Híbrido`, `Só mutação`, `Crossover`), **mutação adaptativa por estagnação** e curva de **diversidade genética**.
- **Visualização e Debug:** linhas de visão duplas com `TTC`, toggle de hitboxes, indicadores de *bias*, inspeção interativa de neurônios por *hover*, gráfico de desempenho/diversidade e velocidade até `50×`.
- **Modo `Jogar (vs IA)`:** desafie o melhor cérebro na mesma pista (`Espaço`/`↑`/`W` para pular, `↓`/`S` para abaixar ou *fast-fall*) sem perder a geração em treinamento.

## Como rodar localmente

Você pode abrir `index.html` diretamente no navegador ou servir a pasta com um servidor HTTP local:

```bash
python3 -m http.server 8000
```

Depois acesse `http://localhost:8000`.

## Estrutura do projeto

```text
.
├── index.html          # Interface e controles da simulação
├── style.css           # Estilo minimalista em papel (teal, coral, âmbar)
├── js/
│   ├── nn.js           # Rede neural (10→10→2), distância RMS e diversidade
│   ├── game.js         # Física, Mulberry32, obstáculos, combos e renderização
│   ├── visualizer.js   # Diagrama interativo da rede e gráfico de métricas
│   └── main.js         # Algoritmo genético, modos (treino/solo/humano) e HUD
├── PAPER_V2.md         # Paper didático explicando todos os conceitos (V1 → V2)
├── LICENSE             # Licença Apache 2.0
└── README.md
```

## Material de estudo

Para entender cada conceito implementado no código — de soma ponderada, `tanh`/`sigmoid` e *feature engineering* até *reward hacking*, problema da permutação e overfitting — leia o [`PAPER_V2.md`](./PAPER_V2.md), que também traz um roteiro de 5 experimentos práticos para executar direto na simulação.

## Licença

Distribuído sob a licença **Apache 2.0**. Veja [`LICENSE`](./LICENSE) para mais detalhes.
