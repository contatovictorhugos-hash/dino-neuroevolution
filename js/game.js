(function (global) {
  "use strict";

  const WORLD_WIDTH = 960;
  const WORLD_HEIGHT = 240;
  const GROUND_Y = 204;
  const GRAVITY = 0.62;
  const JUMP_VELOCITY = -11.4;
  const FAST_FALL_GRAVITY = 1.65;
  const BASE_SPEED = 6.2;
  const MAX_SPEED = 16.5;
  const SPEED_INC = 0.0016;
  const DINO_X = 96;

  function createMulberry32(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngRange(rng, min, max) {
    return min + rng() * (max - min);
  }

  function parseHex(hex) {
    const clean = hex.replace("#", "");
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function lerpColor(hexA, hexB, t) {
    const a = parseHex(hexA);
    const b = parseHex(hexB);
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  class Dino {
    constructor(brain, id, colorIndex, options = {}) {
      this.id = id;
      this.brain = brain;
      this.colorIndex = colorIndex;
      this.isHuman = Boolean(options.isHuman);
      this.isRival = Boolean(options.isRival);
      this.reset();
    }

    reset() {
      this.x = DINO_X;
      this.y = GROUND_Y;
      this.vy = 0;
      this.width = 34;
      this.height = 42;
      this.ducking = false;
      this.fastFalling = false;
      this.alive = true;
      this.score = 0;
      this.bonusFitness = 0;
      this.fitness = 0;
      this.jumps = 0;
      this.wastedJumps = 0;
      this.obstaclesCleared = 0;
      this.ducksRewarded = 0;
      this.clearedObsIds = new Set();
      this.duckedNearObsIds = new Set();
      this.deathX = null;
      this.deathY = null;
      this.justJumped = false;
      this.justLanded = false;
      this.legPhase = Math.random() * 10;
      this.lastAction = { jump: 0, duck: 0 };
      this.lastTarget = null;
      this.lastSecondTarget = null;
      this.lastInputs = [1, 1, 0, 0, 0, 1, 0, 0, 0, 0];
    }

    getHitbox() {
      const h = this.ducking ? 26 : 42;
      const w = this.ducking ? 46 : 32;
      return {
        x: this.x + 6,
        y: this.y - h + 4,
        w: w - 10,
        h: h - 6,
      };
    }

    jump() {
      if (this.y >= GROUND_Y - 0.5) {
        this.vy = JUMP_VELOCITY;
        this.ducking = false;
        this.jumps += 1;
        this.justJumped = true;
        return true;
      }
      return false;
    }

    update(inputs, speed, score, nearestObs, manualControl) {
      if (!this.alive) return;

      this.justJumped = false;
      this.justLanded = false;
      this.fastFalling = false;
      this.lastInputs = inputs;

      let wantsJump = false;
      let wantsDuck = false;

      if (this.isHuman) {
        wantsJump = Boolean(manualControl && manualControl.jump);
        wantsDuck = Boolean(manualControl && manualControl.duck);
        this.lastAction.jump = wantsJump ? 1 : 0;
        this.lastAction.duck = wantsDuck ? 1 : 0;
      } else {
        const out = this.brain.predict(inputs);
        const jumpVal = out[0];
        const duckVal = out[1];
        this.lastAction.jump = jumpVal;
        this.lastAction.duck = duckVal;

        wantsJump = jumpVal > 0.55 && jumpVal >= duckVal;
        wantsDuck = duckVal > 0.55 && duckVal > jumpVal;
      }

      const wasOnGround = this.y >= GROUND_Y - 0.5;

      if (wantsJump && wasOnGround) {
        const didJump = this.jump();
        if (didJump && (!nearestObs || nearestObs.x - this.x > 250)) {
          this.wastedJumps += 1;
        }
      }

      if (wantsDuck) {
        this.ducking = this.y >= GROUND_Y - 0.5;
        if (this.y < GROUND_Y - 0.5) {
          this.vy += FAST_FALL_GRAVITY;
          this.fastFalling = true;
        }
      } else {
        this.ducking = false;
      }

      this.vy += GRAVITY;
      this.y += this.vy;

      if (this.y >= GROUND_Y) {
        if (!wasOnGround && this.vy > 2.2) {
          this.justLanded = true;
        }
        this.y = GROUND_Y;
        this.vy = 0;
      }

      // Reward ducking cleanly beneath mid/swoop aerial obstacles
      if (nearestObs && this.ducking) {
        const clearance = GROUND_Y - (nearestObs.y + nearestObs.h);
        if (
          clearance >= 16 &&
          clearance <= 55 &&
          nearestObs.x - this.x < 70 &&
          nearestObs.x + nearestObs.w > this.x - 10
        ) {
          this.duckedNearObsIds.add(nearestObs.id);
        }
      }

      this.legPhase += speed * 0.045;
      this.score = score;
      this.fitness = Math.max(0, this.score + this.bonusFitness - this.wastedJumps * 1.5);
    }

    collidesWith(obstacle) {
      const a = this.getHitbox();
      const b = obstacle.getHitbox();
      return (
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y
      );
    }
  }

  class Obstacle {
    constructor(type, x, id, rng, options = {}) {
      this.id = id;
      this.type = type;
      this.x = x;
      this.wingPhase = rng() * Math.PI * 2;
      this.swoopPhase = rng() * Math.PI * 2;
      this.rotation = 0;
      this.speedMult = 1.0;
      this.baseY = 0;
      this.amp = 0;

      if (type === "cactus-small") {
        this.w = 18;
        this.h = 34;
        this.y = GROUND_Y - this.h;
        this.count = 1;
      } else if (type === "cactus-tall") {
        this.w = 24;
        this.h = 48;
        this.y = GROUND_Y - this.h;
        this.count = 1;
      } else if (type === "cactus-group") {
        this.count = rng() < 0.5 ? 2 : 3;
        this.w = this.count * 17 + (this.count - 1) * 2;
        this.h = 36;
        this.y = GROUND_Y - this.h;
      } else if (type === "bird") {
        this.w = 42;
        this.h = 26;
        this.speedMult = 1.06;
        if (typeof options.forcedY === "number") {
          this.y = options.forcedY;
        } else {
          const levels = [GROUND_Y - 30, GROUND_Y - 56, GROUND_Y - 82];
          this.y = levels[Math.floor(rng() * levels.length)];
        }
      } else if (type === "bird-swoop") {
        this.w = 42;
        this.h = 26;
        this.speedMult = 1.12;
        this.baseY = GROUND_Y - 54;
        this.amp = 14;
        this.y = this.baseY + Math.sin(this.swoopPhase) * this.amp;
      } else if (type === "boulder") {
        this.w = 22;
        this.h = 22;
        this.y = GROUND_Y - 22;
        this.speedMult = 1.22;
      } else {
        this.w = 18;
        this.h = 34;
        this.y = GROUND_Y - this.h;
        this.count = 1;
      }
    }

    getHitbox() {
      if (this.type === "boulder") {
        return {
          x: this.x + 3,
          y: this.y + 3,
          w: this.w - 6,
          h: this.h - 6,
        };
      }
      return {
        x: this.x + 3,
        y: this.y + 3,
        w: this.w - 6,
        h: this.h - 6,
      };
    }

    update(speed) {
      this.x -= speed * this.speedMult;
      if (this.type === "bird") {
        this.wingPhase += 0.16;
      } else if (this.type === "bird-swoop") {
        this.wingPhase += 0.2;
        this.swoopPhase += 0.09;
        this.y = this.baseY + Math.sin(this.swoopPhase) * this.amp;
      } else if (this.type === "boulder") {
        this.rotation -= 0.22;
      }
    }
  }

  class DinoGame {
    constructor() {
      this.width = WORLD_WIDTH;
      this.height = WORLD_HEIGHT;
      this.groundOffset = 0;
      this.mesaOffset = 0;
      this.clouds = [
        { x: 180, y: 48, s: 1.0 },
        { x: 460, y: 68, s: 0.8 },
        { x: 760, y: 40, s: 1.1 },
      ];
      this.mesas = [
        { x: 0, w: 120, h: 30 },
        { x: 200, w: 72, h: 20 },
        { x: 340, w: 150, h: 38 },
        { x: 560, w: 86, h: 24 },
        { x: 710, w: 130, h: 34 },
        { x: 910, w: 96, h: 22 },
      ];
      this.stars = [
        { x: 88, y: 30, r: 1.2 },
        { x: 165, y: 58, r: 0.9 },
        { x: 240, y: 24, r: 1.4 },
        { x: 332, y: 46, r: 1.0 },
        { x: 420, y: 28, r: 1.1 },
        { x: 525, y: 54, r: 0.9 },
        { x: 608, y: 22, r: 1.5 },
        { x: 695, y: 44, r: 1.0 },
        { x: 785, y: 62, r: 1.2 },
        { x: 878, y: 32, r: 1.1 },
      ];
      this.reset();
    }

    reset(seed) {
      if (typeof seed === "number" && Number.isFinite(seed)) {
        this.seed = seed >>> 0;
      } else {
        this.seed = Math.floor(Math.random() * 99999) + 1;
      }
      this.rng = createMulberry32(this.seed);
      this.nextObstacleId = 1;
      this.speed = BASE_SPEED;
      this.distance = 0;
      this.score = 0;
      this.obstacles = [];
      this.spawnCooldown = 58;
      this.groundOffset = 0;
      this.mesaOffset = 0;
      this.frame = 0;
      this.nightFactor = 0;
      this.particles = [];
      this.deathMarks = [];
      this.lastSpawnedCombo = null;
    }

    getPhase() {
      if (this.score < 90) {
        return { id: 1, name: "Fase 1 · Cactos" };
      }
      if (this.score < 220) {
        return { id: 2, name: "Fase 2 · Aéreos" };
      }
      if (this.score < 450) {
        return { id: 3, name: "Fase 3 · Combos" };
      }
      return { id: 4, name: "Fase 4 · Alta Vel." };
    }

    addObstacle(type, x, options) {
      const obs = new Obstacle(type, x, this.nextObstacleId++, this.rng, options);
      this.obstacles.push(obs);
      return obs;
    }

    canSpawnBoulder(spawnX) {
      if (this.obstacles.length === 0) return true;
      let rightmostEdge = -Infinity;
      for (let i = 0; i < this.obstacles.length; i++) {
        const edge = this.obstacles[i].x + this.obstacles[i].w;
        if (edge > rightmostEdge) rightmostEdge = edge;
      }
      return spawnX - rightmostEdge >= 220;
    }

    spawnObstacle() {
      const spawnX = this.width + 20;
      const r = this.rng();
      const canBoulder = this.canSpawnBoulder(spawnX);
      let extraCooldownFrames = 0;
      this.lastSpawnedCombo = null;

      if (this.score <= 90) {
        // Phase 1: cacti only
        if (r < 0.5) this.addObstacle("cactus-small", spawnX);
        else if (r < 0.78) this.addObstacle("cactus-tall", spawnX);
        else this.addObstacle("cactus-group", spawnX);
      } else if (this.score <= 220) {
        // Phase 2: introduce birds and rolling boulders earlier than V1
        if (r < 0.28) this.addObstacle("bird", spawnX);
        else if (r < 0.44 && canBoulder) this.addObstacle("boulder", spawnX);
        else if (r < 0.7) this.addObstacle("cactus-small", spawnX);
        else if (r < 0.86) this.addObstacle("cactus-tall", spawnX);
        else this.addObstacle("cactus-group", spawnX);
      } else {
        // Phase 3 & 4: combos + swooping birds + boulders
        const comboChance = this.score > 450 ? 0.32 : 0.24;
        if (r < comboChance) {
          const comboRoll = this.rng();
          if (comboRoll < 0.34) {
            // Combo A: small cactus -> mid bird
            const gapPx = Math.round(this.speed * rngRange(this.rng, 30, 38));
            this.addObstacle("cactus-small", spawnX);
            this.addObstacle("bird", spawnX + gapPx, { forcedY: GROUND_Y - 56 });
            extraCooldownFrames = gapPx / this.speed;
            this.lastSpawnedCombo = "A";
          } else if (comboRoll < 0.67) {
            // Combo B: mid bird -> small cactus
            const gapPx = Math.round(this.speed * rngRange(this.rng, 25, 33));
            this.addObstacle("bird", spawnX, { forcedY: GROUND_Y - 56 });
            this.addObstacle("cactus-small", spawnX + gapPx);
            extraCooldownFrames = gapPx / this.speed;
            this.lastSpawnedCombo = "B";
          } else {
            // Combo C: small cactus -> tall cactus
            const gapPx = Math.round(this.speed * rngRange(this.rng, 34, 42));
            this.addObstacle("cactus-small", spawnX);
            this.addObstacle("cactus-tall", spawnX + gapPx);
            extraCooldownFrames = gapPx / this.speed;
            this.lastSpawnedCombo = "C";
          }
        } else {
          const s = this.rng();
          if (s < 0.2) this.addObstacle("bird", spawnX);
          else if (s < 0.38) this.addObstacle("bird-swoop", spawnX);
          else if (s < 0.56 && canBoulder) this.addObstacle("boulder", spawnX);
          else if (s < 0.72) this.addObstacle("cactus-small", spawnX);
          else if (s < 0.86) this.addObstacle("cactus-tall", spawnX);
          else this.addObstacle("cactus-group", spawnX);
        }
      }

      const minGap = Math.max(44, 84 - this.speed * 2.35);
      const maxGap = Math.max(78, 134 - this.speed * 2.05);
      this.spawnCooldown = rngRange(this.rng, minGap, maxGap) + extraCooldownFrames;
    }

    getNextObstacles(fromX) {
      const upcoming = [];
      for (let i = 0; i < this.obstacles.length; i++) {
        const obs = this.obstacles[i];
        if (obs.x + obs.w >= fromX - 4) {
          upcoming.push(obs);
        }
      }
      if (upcoming.length > 1) {
        upcoming.sort((a, b) => a.x - b.x);
      }
      return upcoming.slice(0, 2);
    }

    buildInputs(dino, upcoming) {
      const obs1 = upcoming[0] || null;
      const obs2 = upcoming[1] || null;
      const speedNorm = Math.max(0, Math.min(1, (this.speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED)));
      const dinoHeightNorm = Math.max(0, Math.min(1, (GROUND_Y - dino.y) / 115));
      const dinoVyNorm = Math.max(-1, Math.min(1, dino.vy / 12));

      dino.lastTarget = obs1;
      dino.lastSecondTarget = obs2;

      if (!obs1) {
        return [1.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, speedNorm, dinoHeightNorm, dinoVyNorm];
      }

      const dist1 = Math.max(0, obs1.x - (dino.x + 18));
      const dist1Norm = Math.min(1, dist1 / 560);
      const obs1Speed = this.speed * obs1.speedMult;
      const ttc1Norm = Math.min(1, (dist1 / obs1Speed) / 65);
      const width1Norm = Math.min(1, obs1.w / 60);
      const height1Norm = Math.min(1, obs1.h / 55);
      const clear1Norm = Math.min(1, Math.max(0, GROUND_Y - (obs1.y + obs1.h)) / 90);

      let dist2Norm = 1.0;
      let clear2Norm = 0.0;
      if (obs2) {
        const dist2 = Math.max(0, obs2.x - (dino.x + 18));
        dist2Norm = Math.min(1, dist2 / 700);
        clear2Norm = Math.min(1, Math.max(0, GROUND_Y - (obs2.y + obs2.h)) / 90);
      }

      return [
        dist1Norm,
        ttc1Norm,
        width1Norm,
        height1Norm,
        clear1Norm,
        dist2Norm,
        clear2Norm,
        speedNorm,
        dinoHeightNorm,
        dinoVyNorm,
      ];
    }

    emitDust(x, y, count, boostY = 0) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          kind: "dust",
          x: x + (Math.random() - 0.5) * 14,
          y: y - Math.random() * 3,
          vx: -this.speed * (0.25 + Math.random() * 0.3),
          vy: -(0.6 + Math.random() * 1.4 + boostY),
          size: 2 + Math.random() * 2,
          life: 16 + Math.floor(Math.random() * 10),
          maxLife: 26,
        });
      }
      if (this.particles.length > 90) {
        this.particles.splice(0, this.particles.length - 90);
      }
    }

    emitFastFallStreak(x, y) {
      this.particles.push({
        kind: "streak",
        x: x + (Math.random() - 0.5) * 18,
        y: y - 16 - Math.random() * 18,
        vx: -this.speed * 0.15,
        vy: -3.5,
        size: 10,
        life: 8,
        maxLife: 8,
      });
    }

    step(dinos, manualControl) {
      this.frame += 1;
      this.speed = Math.min(MAX_SPEED, this.speed + SPEED_INC);
      this.distance += this.speed;
      this.score = this.distance * 0.045;
      this.groundOffset = (this.groundOffset + this.speed) % 48;
      this.mesaOffset = (this.mesaOffset + this.speed * 0.08) % 1020;

      // Subtle day/night transition after score ~480
      const nightTarget = this.score % 800 >= 480 ? 1 : 0;
      if (this.nightFactor < nightTarget) {
        this.nightFactor = Math.min(1, this.nightFactor + 0.025);
      } else if (this.nightFactor > nightTarget) {
        this.nightFactor = Math.max(0, this.nightFactor - 0.025);
      }

      for (const c of this.clouds) {
        c.x -= this.speed * 0.14 * c.s;
        if (c.x < -70) {
          c.x = this.width + 40 + Math.random() * 90;
          c.y = 28 + Math.random() * 58;
        }
      }

      this.spawnCooldown -= 1;
      if (this.spawnCooldown <= 0) {
        this.spawnObstacle();
      }

      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const obs = this.obstacles[i];
        obs.update(this.speed);
        if (obs.x + obs.w < -60) {
          this.obstacles.splice(i, 1);
        }
      }

      const upcoming = this.getNextObstacles(DINO_X);
      const nearestObs = upcoming[0] || null;
      let aliveCount = 0;
      let visualLeader = null;

      for (let i = 0; i < dinos.length; i++) {
        const dino = dinos[i];
        if (!dino.alive) continue;

        const inputs = this.buildInputs(dino, upcoming);
        dino.update(inputs, this.speed, this.score, nearestObs, manualControl);

        // Reward cleared obstacles
        for (let j = 0; j < this.obstacles.length; j++) {
          const obs = this.obstacles[j];
          if (obs.x + obs.w < dino.x && !dino.clearedObsIds.has(obs.id)) {
            dino.clearedObsIds.add(obs.id);
            dino.obstaclesCleared += 1;
            const isSpecial =
              obs.type === "bird" || obs.type === "bird-swoop" || obs.type === "boulder";
            dino.bonusFitness += isSpecial ? 14 : 8;
            if (dino.duckedNearObsIds.has(obs.id)) {
              dino.bonusFitness += 12;
              dino.ducksRewarded += 1;
            }
          }
        }
        dino.fitness = Math.max(0, this.score + dino.bonusFitness - dino.wastedJumps * 1.5);

        // Collision check
        for (let j = 0; j < this.obstacles.length; j++) {
          if (dino.collidesWith(this.obstacles[j])) {
            dino.alive = false;
            dino.deathX = dino.x + 18;
            dino.deathY = dino.y - 20;
            this.deathMarks.push({
              x: dino.deathX,
              y: dino.deathY,
              life: 24,
              maxLife: 24,
            });
            break;
          }
        }

        if (dino.alive) {
          aliveCount += 1;
          if (dino.isHuman) {
            if (dino.justJumped) this.emitDust(dino.x + 16, GROUND_Y, 5, 0.8);
            if (dino.justLanded) this.emitDust(dino.x + 16, GROUND_Y, 4, 0.2);
            if (dino.ducking && this.frame % 4 === 0) this.emitDust(dino.x + 10, GROUND_Y, 1, 0);
            if (dino.fastFalling && this.frame % 2 === 0) this.emitFastFallStreak(dino.x + 18, dino.y);
          } else if (!visualLeader || dino.fitness > visualLeader.fitness) {
            visualLeader = dino;
          }
        }
      }

      if (visualLeader && visualLeader.alive) {
        if (visualLeader.justJumped) this.emitDust(visualLeader.x + 16, GROUND_Y, 5, 0.8);
        if (visualLeader.justLanded) this.emitDust(visualLeader.x + 16, GROUND_Y, 4, 0.2);
        if (visualLeader.ducking && this.frame % 5 === 0) this.emitDust(visualLeader.x + 10, GROUND_Y, 1, 0);
        if (visualLeader.fastFalling && this.frame % 2 === 0) this.emitFastFallStreak(visualLeader.x + 18, visualLeader.y);
      }

      // Update cosmetic particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.kind === "dust") {
          p.vy += 0.08;
        }
        p.life -= 1;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.deathMarks.length - 1; i >= 0; i--) {
        this.deathMarks[i].life -= 1;
        if (this.deathMarks[i].life <= 0) this.deathMarks.splice(i, 1);
      }

      return aliveCount;
    }

    draw(ctx, width, height, dinos, leader, options) {
      const scaleX = width / this.width;
      const scaleY = height / this.height;
      const scale = Math.min(scaleX, scaleY);
      const offsetX = (width - this.width * scale) * 0.5;
      const offsetY = (height - this.height * scale) * 0.5;
      const nf = this.nightFactor;

      const palette = {
        bg: lerpColor("#ffffff", "#1e2226", nf),
        grid: lerpColor("#f0f1ed", "#272c31", nf),
        mesa: lerpColor("#eef0ea", "#24292e", nf),
        cloud: lerpColor("#e8eae4", "#31373d", nf),
        ground: lerpColor("#8a8f92", "#636b73", nf),
        pebble: lerpColor("#b4b8b5", "#4a5158", nf),
        cactus: lerpColor("#3f5a4a", "#6ca88a", nf),
        cactusHi: lerpColor("#587865", "#89bfa4", nf),
        creature: lerpColor("#53565a", "#adb5bd", nf),
        creatureDark: lerpColor("#2b2d2f", "#dee2e6", nf),
        ghost: lerpColor("#53565a", "#8d969e", nf),
        ghostBelly: lerpColor("#3a3d40", "#6c757d", nf),
        human: lerpColor("#242628", "#f1f3f5", nf),
        humanBelly: lerpColor("#0e1012", "#ced4da", nf),
        eye: lerpColor("#ffffff", "#1e2226", nf),
        teal: lerpColor("#0e7c7b", "#20a8a6", nf),
        tealDark: lerpColor("#0b5e5d", "#157a78", nf),
      };

      ctx.save();
      ctx.clearRect(0, 0, width, height);

      // Background
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, width, height);

      // Subtle paper grid
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1;
      const gridStep = 36;
      for (let gx = 0; gx < width; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 0; gy < height; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      // Night stars & crescent moon
      if (nf > 0.02) {
        ctx.save();
        ctx.globalAlpha = nf * 0.78;
        ctx.fillStyle = "#d7dce0";
        for (const s of this.stars) {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        // Crescent moon
        ctx.fillStyle = "#e6eaed";
        ctx.beginPath();
        ctx.arc(845, 42, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.bg;
        ctx.beginPath();
        ctx.arc(851, 38, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Clouds (fade gently at night)
      ctx.save();
      ctx.globalAlpha = Math.max(0.18, 1 - nf * 0.75);
      ctx.fillStyle = palette.cloud;
      for (const c of this.clouds) {
        ctx.beginPath();
        ctx.roundRect(c.x, c.y, 44 * c.s, 11 * c.s, 5);
        ctx.roundRect(c.x + 9 * c.s, c.y - 6 * c.s, 24 * c.s, 12 * c.s, 5);
        ctx.fill();
      }
      ctx.restore();

      // Parallax horizon mesas/dunes
      ctx.fillStyle = palette.mesa;
      for (let rep = 0; rep < 2; rep++) {
        const base = rep * 1020 - this.mesaOffset;
        for (const m of this.mesas) {
          const mx = base + m.x;
          ctx.beginPath();
          ctx.moveTo(mx, GROUND_Y);
          ctx.lineTo(mx + 14, GROUND_Y - m.h);
          ctx.lineTo(mx + m.w - 14, GROUND_Y - m.h);
          ctx.lineTo(mx + m.w, GROUND_Y);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Ground line and pebbles
      ctx.strokeStyle = palette.ground;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-120, GROUND_Y);
      ctx.lineTo(this.width + 120, GROUND_Y);
      ctx.stroke();

      ctx.fillStyle = palette.pebble;
      for (let gx = -48; gx < this.width + 48; gx += 48) {
        const px = gx - this.groundOffset;
        ctx.fillRect(px, GROUND_Y + 6, 8, 2);
        ctx.fillRect(px + 22, GROUND_Y + 11, 4, 2);
        ctx.fillRect(px + 36, GROUND_Y + 5, 3, 1.5);
      }

      // Particles behind/near ground
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const alpha = (p.life / p.maxLife) * 0.65;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.kind === "streak") {
          ctx.strokeStyle = palette.teal;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x, p.y + p.size);
          ctx.stroke();
        } else {
          ctx.fillStyle = palette.pebble;
          ctx.fillRect(p.x, p.y, p.size, p.size);
        }
        ctx.restore();
      }

      // Obstacles
      for (const obs of this.obstacles) {
        this.drawObstacle(ctx, obs, palette);
        if (options.showHitboxes) {
          const hb = obs.getHitbox();
          ctx.save();
          ctx.strokeStyle = "rgba(209, 73, 91, 0.8)";
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 2]);
          ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
          ctx.restore();
        }
      }

      // Subtle death marks (coral ×)
      for (const dm of this.deathMarks) {
        const alpha = (dm.life / dm.maxLife) * 0.5;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "#d1495b";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(dm.x - 4, dm.y - 4);
        ctx.lineTo(dm.x + 4, dm.y + 4);
        ctx.moveTo(dm.x + 4, dm.y - 4);
        ctx.lineTo(dm.x - 4, dm.y + 4);
        ctx.stroke();
        ctx.restore();
      }

      // Dual sightlines for leader / focus dino
      const focusDino = leader;
      if (options.showSensors && focusDino && focusDino.alive) {
        const startX = focusDino.x + 28;
        const startY = focusDino.y - (focusDino.ducking ? 16 : 26);

        // Second obstacle sightline (drawn underneath, subtle amber)
        if (focusDino.lastSecondTarget) {
          const t2 = focusDino.lastSecondTarget;
          const t2x = t2.x;
          const t2y = t2.y + t2.h * 0.5;
          ctx.save();
          ctx.strokeStyle = "rgba(201, 138, 28, 0.42)";
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 5]);
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.lineTo(t2x, t2y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "#c98a1c";
          ctx.beginPath();
          ctx.arc(t2x, t2y, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText("#2", t2x - 6, t2y - 7);
          ctx.restore();
        }

        // First obstacle sightline (teal dashed with distance + TTC)
        if (focusDino.lastTarget) {
          const t = focusDino.lastTarget;
          const tx = t.x;
          const ty = t.y + t.h * 0.5;
          ctx.save();
          ctx.strokeStyle = nf > 0.5 ? "rgba(32, 168, 166, 0.65)" : "rgba(14, 124, 123, 0.58)";
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = palette.teal;
          ctx.beginPath();
          ctx.arc(tx, ty, 3, 0, Math.PI * 2);
          ctx.fill();

          const distPx = Math.round(Math.max(0, t.x - (focusDino.x + 18)));
          const ttcFrames = Math.max(0, Math.round(distPx / (this.speed * t.speedMult)));
          ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = palette.teal;
          ctx.fillText(
            `${distPx}px · ${ttcFrames}f`,
            (startX + tx) * 0.5 - 24,
            Math.min(startY, ty) - 7
          );
          ctx.restore();
        }
      }

      // Draw ghost/rival dinos
      for (let i = 0; i < dinos.length; i++) {
        const d = dinos[i];
        if (!d.alive || d === leader || d.isHuman) continue;
        if (d.isRival) {
          this.drawDino(ctx, d, false, palette, "rival");
        } else if (options.showGhosts) {
          this.drawDino(ctx, d, false, palette, "ghost");
        }
      }

      // Leader or human on top
      if (leader && leader.alive) {
        if (leader.isHuman) {
          this.drawDino(ctx, leader, true, palette, "human");
        } else {
          this.drawDino(ctx, leader, true, palette, "leader");
        }
        if (options.showHitboxes) {
          const hb = leader.getHitbox();
          ctx.save();
          ctx.strokeStyle = palette.teal;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 2]);
          ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
          ctx.restore();
        }
      }

      // In human mode, if human died while rival is still alive, ensure human isn't drawn over nothing
      ctx.restore();
    }

    drawObstacle(ctx, obs, palette) {
      if (obs.type === "bird" || obs.type === "bird-swoop") {
        const x = obs.x;
        const y = obs.y;
        const isSwoop = obs.type === "bird-swoop";

        // Subtle sine wave trail dots behind swooping birds
        if (isSwoop) {
          ctx.save();
          ctx.fillStyle = palette.creature;
          for (let k = 1; k <= 3; k++) {
            const trailX = x + 44 + k * 10;
            const trailY = obs.baseY + Math.sin(obs.swoopPhase - k * 0.45) * obs.amp + 13;
            ctx.globalAlpha = 0.34 - k * 0.08;
            ctx.beginPath();
            ctx.arc(trailX, trailY, 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        const wingUp = Math.sin(obs.wingPhase) > 0;
        ctx.fillStyle = isSwoop ? palette.creatureDark : palette.creature;
        // Body
        ctx.fillRect(x + 8, y + 10, 24, 8);
        // Head & beak
        ctx.fillRect(x, y + 6, 10, 7);
        ctx.fillStyle = isSwoop ? "#d1495b" : palette.creatureDark;
        ctx.fillRect(x - 4, y + 9, 5, 3);
        ctx.fillStyle = palette.bg;
        ctx.fillRect(x + 4, y + 8, 2, 2);
        // Wings
        ctx.fillStyle = isSwoop ? palette.creatureDark : palette.creature;
        if (wingUp) {
          if (isSwoop) {
            ctx.beginPath();
            ctx.moveTo(x + 12, y + 10);
            ctx.lineTo(x + 22, y - 6);
            ctx.lineTo(x + 28, y + 10);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillRect(x + 14, y, 12, 10);
            ctx.fillRect(x + 18, y - 5, 8, 6);
          }
        } else {
          if (isSwoop) {
            ctx.beginPath();
            ctx.moveTo(x + 12, y + 18);
            ctx.lineTo(x + 22, y + 30);
            ctx.lineTo(x + 28, y + 18);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillRect(x + 14, y + 16, 12, 10);
          }
        }
        // Tail
        ctx.fillRect(x + 32, y + 11, 8, 4);
        return;
      }

      if (obs.type === "boulder") {
        const cx = obs.x + obs.w * 0.5;
        const cy = obs.y + obs.h * 0.5;
        const r = obs.w * 0.5;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(obs.rotation);
        ctx.fillStyle = palette.creature;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i * Math.PI) / 4;
          const rad = i % 2 === 0 ? r : r * 0.92;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        // Inner geometric facet
        ctx.fillStyle = palette.creatureDark;
        ctx.beginPath();
        ctx.moveTo(-r * 0.4, -r * 0.2);
        ctx.lineTo(r * 0.25, -r * 0.5);
        ctx.lineTo(r * 0.45, r * 0.15);
        ctx.lineTo(-r * 0.15, r * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        return;
      }

      const drawSingleCactus = (cx, bottomY, scaleH, scaleW) => {
        const trunkW = 8 * scaleW;
        const trunkH = 34 * scaleH;
        const x = cx;
        const y = bottomY - trunkH;
        ctx.fillStyle = palette.cactus;
        ctx.fillRect(x + 4 * scaleW, y, trunkW, trunkH);
        ctx.fillRect(x, y + 10 * scaleH, 4 * scaleW, 12 * scaleH);
        ctx.fillRect(x, y + 18 * scaleH, 6 * scaleW, 4 * scaleH);
        ctx.fillRect(x + 12 * scaleW, y + 6 * scaleH, 4 * scaleW, 14 * scaleH);
        ctx.fillRect(x + 10 * scaleW, y + 16 * scaleH, 6 * scaleW, 4 * scaleH);
        ctx.fillStyle = palette.cactusHi;
        ctx.fillRect(x + 5 * scaleW, y + 2, 2, trunkH - 4);
      };

      if (obs.type === "cactus-small") {
        drawSingleCactus(obs.x + 1, GROUND_Y, 1.0, 1.0);
      } else if (obs.type === "cactus-tall") {
        drawSingleCactus(obs.x + 1, GROUND_Y, 1.4, 1.3);
      } else {
        for (let i = 0; i < obs.count; i++) {
          const sh = i % 2 === 0 ? 1.05 : 0.88;
          drawSingleCactus(obs.x + i * 18, GROUND_Y, sh, 0.95);
        }
      }
    }

    drawDino(ctx, dino, isLeader, palette, role = "ghost") {
      ctx.save();
      const x = dino.x;
      const y = dino.y;

      let mainColor = palette.ghost;
      let bellyColor = palette.ghostBelly;

      if (role === "leader") {
        ctx.globalAlpha = 1.0;
        mainColor = palette.teal;
        bellyColor = palette.tealDark;
      } else if (role === "human") {
        ctx.globalAlpha = 1.0;
        mainColor = palette.human;
        bellyColor = palette.humanBelly;
      } else if (role === "rival") {
        ctx.globalAlpha = 0.56;
        mainColor = palette.teal;
        bellyColor = palette.tealDark;
      } else {
        ctx.globalAlpha = 0.22;
      }

      ctx.fillStyle = mainColor;

      if (dino.ducking) {
        ctx.fillRect(x, y - 20, 28, 12);
        ctx.fillRect(x + 22, y - 24, 20, 11);
        ctx.fillRect(x - 6, y - 18, 7, 5);
        ctx.fillStyle = palette.eye;
        ctx.fillRect(x + 34, y - 22, 3, 3);
        ctx.fillStyle = bellyColor;
        const step = Math.floor(dino.legPhase) % 2 === 0;
        ctx.fillRect(x + 6, y - 8, 5, step ? 8 : 5);
        ctx.fillRect(x + 16, y - 8, 5, step ? 5 : 8);
      } else {
        ctx.fillRect(x + 12, y - 42, 20, 14);
        ctx.fillRect(x + 20, y - 31, 10, 4);
        ctx.fillRect(x + 6, y - 28, 18, 17);
        ctx.fillRect(x + 24, y - 24, 5, 4);
        ctx.fillRect(x, y - 24, 7, 6);
        ctx.fillRect(x - 4, y - 27, 5, 5);
        ctx.fillStyle = palette.eye;
        ctx.fillRect(x + 23, y - 38, 3, 3);
        ctx.fillStyle = bellyColor;
        if (y < GROUND_Y - 1) {
          ctx.fillRect(x + 8, y - 11, 5, 8);
          ctx.fillRect(x + 17, y - 11, 5, 8);
        } else {
          const step = Math.floor(dino.legPhase) % 2 === 0;
          ctx.fillRect(x + 8, y - 11, 5, step ? 11 : 7);
          ctx.fillRect(x + 17, y - 11, 5, step ? 7 : 11);
        }
      }

      if (role === "leader") {
        ctx.fillStyle = palette.teal;
        ctx.beginPath();
        ctx.arc(x + (dino.ducking ? 32 : 22), y - (dino.ducking ? 30 : 49), 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (role === "human" || role === "rival") {
        ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = "center";
        ctx.fillStyle = role === "human" ? palette.human : palette.teal;
        ctx.fillText(
          role === "human" ? "VOCÊ" : "IA",
          x + (dino.ducking ? 26 : 18),
          y - (dino.ducking ? 31 : 49)
        );
      }

      ctx.restore();
    }
  }

  global.DinoGame = DinoGame;
  global.Dino = Dino;
  global.createMulberry32 = createMulberry32;
})(window);
