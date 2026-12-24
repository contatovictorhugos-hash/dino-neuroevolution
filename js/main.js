(function () {
  "use strict";

  const STORAGE_KEY = "tap_dino_best_brain_v2";
  const INPUT_SIZE = 10;
  const HIDDEN_SIZE = 10;
  const OUTPUT_SIZE = 2;

  const gameCanvas = document.getElementById("game-canvas");
  const nnCanvas = document.getElementById("nn-canvas");
  const chartCanvas = document.getElementById("chart-canvas");

  const gameCtx = gameCanvas.getContext("2d");
  const nnCtx = nnCanvas.getContext("2d");
  const chartCtx = chartCanvas.getContext("2d");

  const btnToggle = document.getElementById("btn-toggle");
  const btnNextGen = document.getElementById("btn-next-gen");
  const btnBestSolo = document.getElementById("btn-best-solo");
  const btnPlayHuman = document.getElementById("btn-play-human");
  const btnReset = document.getElementById("btn-reset");
  const btnExport = document.getElementById("btn-export");
  const btnImport = document.getElementById("btn-import");
  const fileImport = document.getElementById("file-import");

  const speedButtons = Array.from(document.querySelectorAll("#speed-buttons button"));
  const popSelect = document.getElementById("pop-size");
  const mutationInput = document.getElementById("mutation-rate");
  const mutationValue = document.getElementById("mutation-value");
  const reproSelect = document.getElementById("repro-mode");
  const adaptiveCheckbox = document.getElementById("adaptive-mutation");
  const fixedSeedCheckbox = document.getElementById("fixed-seed");
  const seedDisplay = document.getElementById("seed-display");
  const btnNewSeed = document.getElementById("btn-new-seed");
  const showSensors = document.getElementById("show-sensors");
  const showHitboxes = document.getElementById("show-hitboxes");
  const showGhosts = document.getElementById("show-ghosts");

  const statGen = document.getElementById("stat-gen");
  const statAlive = document.getElementById("stat-alive");
  const statScore = document.getElementById("stat-score");
  const statBest = document.getElementById("stat-best");
  const statDiversity = document.getElementById("stat-diversity");
  const statGameSpeed = document.getElementById("stat-game-speed");
  const modeBadge = document.getElementById("mode-badge");
  const phaseBadge = document.getElementById("phase-badge");

  const humanOverlay = document.getElementById("human-overlay");
  const ovHumanScore = document.getElementById("ov-human-score");
  const ovIaScore = document.getElementById("ov-ia-score");

  const nnInspector = document.getElementById("nn-inspector");
  const pillJump = document.getElementById("pill-jump");
  const pillDuck = document.getElementById("pill-duck");
  const valJump = document.getElementById("val-jump");
  const valDuck = document.getElementById("val-duck");
  const valFitness = document.getElementById("val-fitness");
  const genTbody = document.getElementById("gen-tbody");

  const game = new DinoGame();

  let running = true;
  let mode = "train"; // "train" | "solo" | "play"
  let simSpeed = 1;
  let popSize = parseInt(popSelect.value, 10);
  let mutationRate = parseInt(mutationInput.value, 10) / 100;

  let generation = 1;
  let bestEverScore = 0;
  let bestEverFitness = 0;
  let bestEverBrain = null;
  let currentDiversity = 1;
  let stagnationCount = 0;
  let bestRollingFitness = 0;
  let currentSeed = Math.floor(Math.random() * 99999) + 1;

  let dinos = [];
  let savedTrainBrains = null;
  let history = [];

  // Human vs AI state
  let humanDino = null;
  let rivalDino = null;
  let humanGameOver = false;
  const manualControl = { jump: false, duck: false };

  // NN hover inspection state
  let lastNetworkNodes = [];
  let hoveredNode = null;

  function formatSeed(seed) {
    return `#${String(seed).padStart(4, "0")}`;
  }

  function updateSeedChip() {
    seedDisplay.textContent = formatSeed(currentSeed);
  }

  function resetGameWithSeed() {
    if (fixedSeedCheckbox.checked) {
      game.reset(currentSeed);
    } else {
      game.reset();
      currentSeed = game.seed;
    }
    updateSeedChip();
  }

  function getAdaptiveParams() {
    if (!adaptiveCheckbox.checked) {
      return {
        rate: mutationRate,
        strength: 0.42,
        immigrantRate: 0.06,
      };
    }

    const boost = Math.min(2.2, 1 + Math.max(0, stagnationCount - 2) * 0.22);
    const rate = Math.min(0.55, mutationRate * boost);
    const strength = Math.min(0.85, 0.42 * (1 + Math.max(0, stagnationCount - 2) * 0.14));
    const immigrantRate =
      stagnationCount >= 5
        ? Math.min(0.16, 0.06 + (stagnationCount - 4) * 0.02)
        : 0.06;

    return { rate, strength, immigrantRate };
  }

  function updateMutationLabel() {
    const basePct = Math.round(mutationRate * 100);
    const { rate } = getAdaptiveParams();
    const effPct = Math.round(rate * 100);
    if (adaptiveCheckbox.checked && effPct !== basePct) {
      mutationValue.textContent = `${basePct}% → ${effPct}%`;
    } else {
      mutationValue.textContent = `${basePct}%`;
    }
  }

  function loadSavedBrain() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.brain) {
        bestEverBrain = NeuralNetwork.fromJSON(parsed.brain);
        bestEverScore = Number(parsed.score) || 0;
        bestEverFitness = Number(parsed.fitness) || bestEverScore;
      }
    } catch (_err) {
      // Ignore invalid or incompatible V1 localStorage payloads
    }
  }

  function saveBestBrain() {
    if (!bestEverBrain) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 2,
          score: bestEverScore,
          fitness: bestEverFitness,
          brain: bestEverBrain.toJSON(),
        })
      );
    } catch (_err) {
      // Ignore quota errors
    }
  }

  function createRandomPopulation() {
    dinos = [];
    for (let i = 0; i < popSize; i++) {
      dinos.push(
        new Dino(new NeuralNetwork(INPUT_SIZE, HIDDEN_SIZE, OUTPUT_SIZE), i + 1, i)
      );
    }
    currentDiversity = NeuralNetwork.populationDiversity(dinos.map((d) => d.brain));
    resetGameWithSeed();
  }

  function selectParent(sorted) {
    const poolSize = Math.max(2, Math.floor(sorted.length * 0.4));
    let best = sorted[Math.floor(Math.random() * poolSize)];
    for (let i = 0; i < 3; i++) {
      const candidate = sorted[Math.floor(Math.random() * poolSize)];
      if (candidate.fitness > best.fitness) {
        best = candidate;
      }
    }
    return best;
  }

  function evolveNextGeneration() {
    const sorted = [...dinos].sort((a, b) => b.fitness - a.fitness);
    const genBestDino = sorted[0] || null;
    const genBestFitness = genBestDino ? genBestDino.fitness : 0;
    const genBestScore = sorted.reduce((max, d) => Math.max(max, d.score), 0);
    const genAvgScore = sorted.length
      ? sorted.reduce((acc, d) => acc + d.score, 0) / sorted.length
      : 0;
    const divNow = NeuralNetwork.populationDiversity(sorted.map((d) => d.brain));
    const { rate: effRate, strength: effStrength, immigrantRate } = getAdaptiveParams();

    // Update stagnation tracker before building the next generation
    if (genBestFitness > bestRollingFitness * 1.01) {
      bestRollingFitness = genBestFitness;
      stagnationCount = 0;
    } else {
      stagnationCount += 1;
    }

    // Update best-ever brain & record score consistently (only in training)
    if (genBestDino && (!bestEverBrain || genBestFitness >= bestEverFitness || genBestScore > bestEverScore)) {
      if (!bestEverBrain || genBestFitness >= bestEverFitness) {
        bestEverFitness = genBestFitness;
        bestEverBrain = genBestDino.brain.clone();
      }
      if (genBestScore > bestEverScore) {
        bestEverScore = genBestScore;
      }
      saveBestBrain();
    }

    history.push({
      gen: generation,
      best: Math.round(genBestScore),
      avg: Math.round(genAvgScore),
      fitness: Math.round(genBestFitness),
      diversity: Math.round(divNow * 100),
      mutation: Math.round(effRate * 100),
    });
    if (history.length > 60) {
      history.shift();
    }
    renderHistoryTable();

    generation += 1;
    const nextPop = [];
    const targetPop = parseInt(popSelect.value, 10);
    popSize = targetPop;
    const reproMode = reproSelect.value;

    // Elitism: top 3 clones unchanged
    const eliteCount = Math.min(3, sorted.length, targetPop);
    for (let i = 0; i < eliteCount; i++) {
      nextPop.push(new Dino(sorted[i].brain.clone(), i + 1, i));
    }

    // 1 clone of best-ever brain
    if (bestEverBrain && nextPop.length < targetPop) {
      nextPop.push(new Dino(bestEverBrain.clone(), nextPop.length + 1, nextPop.length));
    }

    // ~20% micro-mutated asexual copies of elites (for hybrid and asexual strategies)
    if (reproMode === "hybrid" || reproMode === "asexual") {
      const microCount = Math.floor(targetPop * 0.2);
      const sourcePool = Math.max(1, Math.min(3, sorted.length));
      for (let m = 0; m < microCount && nextPop.length < targetPop; m++) {
        const eliteBrain = sorted[m % sourcePool].brain.clone();
        eliteBrain.mutate(0.18, 0.14);
        nextPop.push(new Dino(eliteBrain, nextPop.length + 1, nextPop.length));
      }
    }

    // Remaining offspring
    while (nextPop.length < targetPop) {
      let childBrain;
      const r = Math.random();
      if (r < immigrantRate) {
        childBrain = new NeuralNetwork(INPUT_SIZE, HIDDEN_SIZE, OUTPUT_SIZE);
      } else if (reproMode === "asexual") {
        const parent = selectParent(sorted);
        childBrain = parent.brain.clone();
        childBrain.mutate(effRate, effStrength);
      } else {
        const pA = selectParent(sorted);
        const pB = selectParent(sorted);
        childBrain = NeuralNetwork.crossover(pA.brain, pB.brain);
        childBrain.mutate(effRate, effStrength);
      }
      nextPop.push(new Dino(childBrain, nextPop.length + 1, nextPop.length));
    }

    dinos = nextPop;
    currentDiversity = NeuralNetwork.populationDiversity(dinos.map((d) => d.brain));
    resetGameWithSeed();
    updateMutationLabel();
  }

  function snapshotTrainingIfNeeded() {
    if (mode === "train" && dinos.length > 0) {
      savedTrainBrains = dinos.map((d) => d.brain.clone());
    }
  }

  function updateModeButtons() {
    btnBestSolo.textContent = mode === "solo" ? "Voltar ao treino" : "Assistir melhor";
    btnBestSolo.classList.toggle("btn-active-mode", mode === "solo");

    btnPlayHuman.textContent = mode === "play" ? "Voltar ao treino" : "Jogar (vs IA)";
    btnPlayHuman.classList.toggle("btn-active-mode", mode === "play");

    if (mode === "solo") {
      modeBadge.textContent = "Assistindo melhor cérebro salvo";
      modeBadge.classList.remove("hidden");
    } else if (mode === "play") {
      modeBadge.textContent = "Modo Jogador · Espaço/↑ pular · ↓ abaixar";
      modeBadge.classList.remove("hidden");
    } else {
      modeBadge.classList.add("hidden");
    }

    if (mode !== "play") {
      humanOverlay.classList.add("hidden");
    }
  }

  function restoreTrainingMode() {
    mode = "train";
    humanDino = null;
    rivalDino = null;
    humanGameOver = false;
    manualControl.jump = false;
    manualControl.duck = false;

    if (savedTrainBrains && savedTrainBrains.length > 0) {
      dinos = savedTrainBrains.map((b, idx) => new Dino(b.clone(), idx + 1, idx));
      savedTrainBrains = null;
    } else {
      createRandomPopulation();
      if (bestEverBrain && dinos.length > 0) {
        dinos[0] = new Dino(bestEverBrain.clone(), 1, 0);
      }
    }
    currentDiversity = NeuralNetwork.populationDiversity(dinos.map((d) => d.brain));
    resetGameWithSeed();
    updateModeButtons();
  }

  function startSoloMode() {
    const currentLeader = getLeader();
    if (!bestEverBrain) {
      if (currentLeader && currentLeader.brain) {
        bestEverBrain = currentLeader.brain.clone();
      } else {
        return;
      }
    }
    snapshotTrainingIfNeeded();
    mode = "solo";
    humanDino = null;
    rivalDino = null;
    humanGameOver = false;
    dinos = [new Dino(bestEverBrain.clone(), 1, 0)];
    resetGameWithSeed();
    updateModeButtons();
  }

  function startHumanRound() {
    const leader = getLeader();
    const rivalBrain = bestEverBrain
      ? bestEverBrain.clone()
      : leader && leader.brain
      ? leader.brain.clone()
      : new NeuralNetwork(INPUT_SIZE, HIDDEN_SIZE, OUTPUT_SIZE);

    humanDino = new Dino(null, 1, 0, { isHuman: true });
    rivalDino = new Dino(rivalBrain, 2, 1, { isRival: true });
    dinos = [humanDino, rivalDino];
    humanGameOver = false;
    manualControl.jump = false;
    manualControl.duck = false;
    humanOverlay.classList.add("hidden");
    resetGameWithSeed();
  }

  function startPlayMode() {
    snapshotTrainingIfNeeded();
    mode = "play";
    running = true;
    btnToggle.textContent = "Pausar";
    btnToggle.classList.add("btn-primary");
    startHumanRound();
    updateModeButtons();
  }

  function getLeader() {
    if (mode === "play") {
      return rivalDino || humanDino;
    }
    let bestAlive = null;
    let bestAny = null;
    for (let i = 0; i < dinos.length; i++) {
      const d = dinos[i];
      if (!bestAny || d.fitness > bestAny.fitness) bestAny = d;
      if (d.alive && (!bestAlive || d.fitness > bestAlive.fitness)) {
        bestAlive = d;
      }
    }
    return bestAlive || bestAny;
  }

  function resizeCanvas(canvas, ctx) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width: rect.width, height: rect.height };
  }

  function renderHistoryTable() {
    if (history.length === 0) {
      genTbody.innerHTML =
        '<tr><td colspan="6" class="empty-cell">Aguardando o fim da primeira geração...</td></tr>';
      return;
    }

    const rows = history
      .slice(-12)
      .reverse()
      .map(
        (row) => `
        <tr>
          <td class="mono">#${row.gen}</td>
          <td class="mono accent">${row.best}</td>
          <td class="mono">${row.avg}</td>
          <td class="mono">${row.fitness}</td>
          <td class="mono">${row.diversity}%</td>
          <td class="mono">${row.mutation}%</td>
        </tr>`
      )
      .join("");

    genTbody.innerHTML = rows;
  }

  function updateHUD(aliveCount, focusDino) {
    if (mode === "train") {
      statGen.textContent = String(generation);
      statAlive.textContent = `${aliveCount}/${dinos.length}`;
    } else if (mode === "solo") {
      statGen.textContent = "Solo";
      statAlive.textContent = `${aliveCount}/1`;
    } else {
      statGen.textContent = "vs IA";
      statAlive.textContent = humanDino && humanDino.alive ? "Vivo" : "Fim";
    }

    statScore.textContent = String(Math.floor(game.score));
    statBest.textContent = String(Math.floor(bestEverScore));
    statDiversity.textContent = `${Math.round(currentDiversity * 100)}%`;
    statGameSpeed.textContent = game.speed.toFixed(1);

    const phase = game.getPhase();
    phaseBadge.textContent = phase.name;

    if (focusDino && focusDino.brain) {
      const jumpOut = focusDino.brain.lastOutputs[0] || 0;
      const duckOut = focusDino.brain.lastOutputs[1] || 0;
      valJump.textContent = jumpOut.toFixed(2);
      valDuck.textContent = duckOut.toFixed(2);
      valFitness.textContent = `Fitness: ${Math.round(focusDino.fitness)}`;

      pillJump.classList.toggle("active-jump", jumpOut > 0.55 && jumpOut >= duckOut);
      pillDuck.classList.toggle("active-duck", duckOut > 0.55 && duckOut > jumpOut);
      nnInspector.textContent = Visualizer.describeNode(focusDino.brain, hoveredNode);
    } else {
      nnInspector.textContent = Visualizer.describeNode(null, null);
    }
  }

  function frame() {
    if (running) {
      if (mode === "play") {
        if (!humanGameOver) {
          game.step(dinos, manualControl);
          if (humanDino && !humanDino.alive) {
            humanGameOver = true;
            ovHumanScore.textContent = String(Math.floor(humanDino.score));
            ovIaScore.textContent = String(Math.floor(rivalDino ? rivalDino.score : 0));
            humanOverlay.classList.remove("hidden");
          }
        }
      } else {
        const ticks = mode === "solo" ? Math.min(simSpeed, 3) : simSpeed;
        for (let t = 0; t < ticks; t++) {
          const aliveCount = game.step(dinos, null);
          if (aliveCount === 0) {
            if (mode === "solo") {
              dinos = [new Dino(bestEverBrain.clone(), 1, 0)];
              resetGameWithSeed();
            } else {
              evolveNextGeneration();
            }
            break;
          }
        }
      }
    }

    const aliveCount = dinos.reduce((acc, d) => acc + (d.alive ? 1 : 0), 0);
    const nnFocus = getLeader();
    const canvasFocus = mode === "play" ? humanDino : nnFocus;

    const gSize = resizeCanvas(gameCanvas, gameCtx);
    game.draw(gameCtx, gSize.width, gSize.height, dinos, canvasFocus, {
      showSensors: showSensors.checked,
      showHitboxes: showHitboxes.checked,
      showGhosts: showGhosts.checked,
    });

    const nSize = resizeCanvas(nnCanvas, nnCtx);
    lastNetworkNodes = Visualizer.drawNetwork(
      nnCtx,
      nSize.width,
      nSize.height,
      nnFocus ? nnFocus.brain : null,
      hoveredNode
    );

    const cSize = resizeCanvas(chartCanvas, chartCtx);
    Visualizer.drawChart(chartCtx, cSize.width, cSize.height, history);

    updateHUD(aliveCount, nnFocus);
    requestAnimationFrame(frame);
  }

  // Neural network hover inspection
  nnCanvas.addEventListener("mousemove", (e) => {
    const rect = nnCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let found = null;
    for (let i = 0; i < lastNetworkNodes.length; i++) {
      const n = lastNetworkNodes[i];
      const dx = mx - n.x;
      const dy = my - n.y;
      if (dx * dx + dy * dy <= (n.radius + 7) * (n.radius + 7)) {
        found = { layer: n.layer, index: n.index };
        break;
      }
    }
    hoveredNode = found;
    nnCanvas.style.cursor = found ? "pointer" : "default";
  });

  nnCanvas.addEventListener("mouseleave", () => {
    hoveredNode = null;
    nnCanvas.style.cursor = "default";
  });

  // Keyboard controls for Human vs AI mode
  function isJumpKey(code) {
    return code === "Space" || code === "ArrowUp" || code === "KeyW";
  }

  function isDuckKey(code) {
    return code === "ArrowDown" || code === "KeyS";
  }

  window.addEventListener("keydown", (e) => {
    if (mode !== "play") return;
    if (isJumpKey(e.code) || isDuckKey(e.code)) {
      e.preventDefault();
    }
    if (humanGameOver && e.code === "Space") {
      startHumanRound();
      return;
    }
    if (isJumpKey(e.code)) manualControl.jump = true;
    if (isDuckKey(e.code)) manualControl.duck = true;
  });

  window.addEventListener("keyup", (e) => {
    if (isJumpKey(e.code)) manualControl.jump = false;
    if (isDuckKey(e.code)) manualControl.duck = false;
  });

  gameCanvas.addEventListener("pointerdown", () => {
    if (mode !== "play") return;
    if (humanGameOver) {
      startHumanRound();
      return;
    }
    manualControl.jump = true;
  });

  window.addEventListener("pointerup", () => {
    if (mode === "play") manualControl.jump = false;
  });

  // Control bindings
  btnToggle.addEventListener("click", () => {
    running = !running;
    btnToggle.textContent = running ? "Pausar" : "Continuar";
    btnToggle.classList.toggle("btn-primary", running);
  });

  btnNextGen.addEventListener("click", () => {
    if (mode !== "train") restoreTrainingMode();
    else evolveNextGeneration();
  });

  btnBestSolo.addEventListener("click", () => {
    if (mode === "solo") restoreTrainingMode();
    else startSoloMode();
  });

  btnPlayHuman.addEventListener("click", () => {
    if (mode === "play") restoreTrainingMode();
    else startPlayMode();
  });

  btnReset.addEventListener("click", () => {
    mode = "train";
    savedTrainBrains = null;
    humanDino = null;
    rivalDino = null;
    humanGameOver = false;
    generation = 1;
    bestEverScore = 0;
    bestEverFitness = 0;
    bestEverBrain = null;
    stagnationCount = 0;
    bestRollingFitness = 0;
    history = [];
    localStorage.removeItem(STORAGE_KEY);
    popSize = parseInt(popSelect.value, 10);
    createRandomPopulation();
    renderHistoryTable();
    updateModeButtons();
    updateMutationLabel();
  });

  speedButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      simSpeed = parseInt(btn.dataset.speed, 10);
      speedButtons.forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  popSelect.addEventListener("change", () => {
    popSize = parseInt(popSelect.value, 10);
    if (mode === "train") {
      evolveNextGeneration();
    }
  });

  mutationInput.addEventListener("input", () => {
    const val = parseInt(mutationInput.value, 10);
    mutationRate = val / 100;
    updateMutationLabel();
  });

  adaptiveCheckbox.addEventListener("change", updateMutationLabel);

  btnNewSeed.addEventListener("click", () => {
    currentSeed = Math.floor(Math.random() * 99999) + 1;
    updateSeedChip();
    if (mode === "play") {
      startHumanRound();
    } else if (fixedSeedCheckbox.checked) {
      game.reset(currentSeed);
    }
  });

  btnExport.addEventListener("click", () => {
    const leader = getLeader();
    const brain = bestEverBrain || (leader ? leader.brain : null);
    if (!brain) return;
    const payload = {
      app: "Tap Dino v2 — Evolução Neural",
      version: 2,
      generation,
      score: Math.round(bestEverScore),
      fitness: Math.round(bestEverFitness),
      brain: brain.toJSON(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dino-v2-brain-g${generation}-pts${Math.round(bestEverScore)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  btnImport.addEventListener("click", () => fileImport.click());

  fileImport.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const brainData = parsed.brain || parsed;
      const imported = NeuralNetwork.fromJSON(brainData);
      bestEverBrain = imported;
      if (parsed.score) bestEverScore = Number(parsed.score) || bestEverScore;
      if (parsed.fitness) bestEverFitness = Number(parsed.fitness) || bestEverFitness;
      saveBestBrain();
      startSoloMode();
    } catch (err) {
      alert(`Não foi possível importar este arquivo: ${err.message}`);
    } finally {
      fileImport.value = "";
    }
  });

  // Boot
  loadSavedBrain();
  createRandomPopulation();
  if (bestEverBrain && dinos.length > 0) {
    dinos[0] = new Dino(bestEverBrain.clone(), 1, 0);
  }
  updateMutationLabel();
  updateModeButtons();
  renderHistoryTable();
  requestAnimationFrame(frame);
})();
