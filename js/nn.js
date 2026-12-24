(function (global) {
  "use strict";

  const EXPECTED_INPUT_SIZE = 10;
  const EXPECTED_HIDDEN_SIZE = 10;
  const EXPECTED_OUTPUT_SIZE = 2;

  function randn() {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  function tanh(x) {
    return Math.tanh(x);
  }

  function sigmoid(x) {
    if (x > 20) return 1;
    if (x < -20) return 0;
    return 1 / (1 + Math.exp(-x));
  }

  function randomMatrix(rows, cols, scale) {
    const data = new Float32Array(rows * cols);
    for (let i = 0; i < data.length; i++) {
      data[i] = randn() * scale;
    }
    return data;
  }

  function randomVector(len, scale) {
    const data = new Float32Array(len);
    for (let i = 0; i < data.length; i++) {
      data[i] = randn() * scale;
    }
    return data;
  }

  class NeuralNetwork {
    constructor(
      inputSize = EXPECTED_INPUT_SIZE,
      hiddenSize = EXPECTED_HIDDEN_SIZE,
      outputSize = EXPECTED_OUTPUT_SIZE
    ) {
      this.inputSize = inputSize;
      this.hiddenSize = hiddenSize;
      this.outputSize = outputSize;

      // Xavier/Glorot initialization scaled for tanh/sigmoid layers
      const s1 = Math.sqrt(2 / (inputSize + hiddenSize));
      const s2 = Math.sqrt(2 / (hiddenSize + outputSize));

      this.w1 = randomMatrix(hiddenSize, inputSize, s1);
      this.b1 = randomVector(hiddenSize, 0.25);
      this.w2 = randomMatrix(outputSize, hiddenSize, s2);
      this.b2 = randomVector(outputSize, 0.25);

      this.lastInputs = new Float32Array(inputSize);
      this.lastHidden = new Float32Array(hiddenSize);
      this.lastOutputs = new Float32Array(outputSize);
    }

    getParameterCount() {
      return this.w1.length + this.b1.length + this.w2.length + this.b2.length;
    }

    predict(inputs) {
      for (let i = 0; i < this.inputSize; i++) {
        this.lastInputs[i] = inputs[i] !== undefined ? inputs[i] : 0;
      }

      for (let h = 0; h < this.hiddenSize; h++) {
        let sum = this.b1[h];
        const offset = h * this.inputSize;
        for (let i = 0; i < this.inputSize; i++) {
          sum += this.w1[offset + i] * this.lastInputs[i];
        }
        this.lastHidden[h] = tanh(sum);
      }

      for (let o = 0; o < this.outputSize; o++) {
        let sum = this.b2[o];
        const offset = o * this.hiddenSize;
        for (let h = 0; h < this.hiddenSize; h++) {
          sum += this.w2[offset + h] * this.lastHidden[h];
        }
        this.lastOutputs[o] = sigmoid(sum);
      }

      return this.lastOutputs;
    }

    clone() {
      const copy = new NeuralNetwork(this.inputSize, this.hiddenSize, this.outputSize);
      copy.w1.set(this.w1);
      copy.b1.set(this.b1);
      copy.w2.set(this.w2);
      copy.b2.set(this.b2);
      return copy;
    }

    static crossover(parentA, parentB) {
      const child = new NeuralNetwork(parentA.inputSize, parentA.hiddenSize, parentA.outputSize);
      const blend = (dst, a, b) => {
        for (let i = 0; i < dst.length; i++) {
          const r = Math.random();
          if (r < 0.45) dst[i] = a[i];
          else if (r < 0.9) dst[i] = b[i];
          else dst[i] = (a[i] + b[i]) * 0.5;
        }
      };
      blend(child.w1, parentA.w1, parentB.w1);
      blend(child.b1, parentA.b1, parentB.b1);
      blend(child.w2, parentA.w2, parentB.w2);
      blend(child.b2, parentA.b2, parentB.b2);
      return child;
    }

    mutate(rate = 0.12, strength = 0.42) {
      const apply = (arr) => {
        for (let i = 0; i < arr.length; i++) {
          if (Math.random() < rate) {
            if (Math.random() < 0.08) {
              arr[i] = randn() * 0.9;
            } else {
              arr[i] += randn() * strength;
            }
            if (arr[i] > 4) arr[i] = 4;
            if (arr[i] < -4) arr[i] = -4;
          }
        }
      };
      apply(this.w1);
      apply(this.b1);
      apply(this.w2);
      apply(this.b2);
      return this;
    }

    static distance(netA, netB) {
      if (
        !netA ||
        !netB ||
        netA.inputSize !== netB.inputSize ||
        netA.hiddenSize !== netB.hiddenSize ||
        netA.outputSize !== netB.outputSize
      ) {
        return 0;
      }

      let sumSq = 0;
      let count = 0;
      const accumulate = (a, b) => {
        for (let i = 0; i < a.length; i++) {
          const d = a[i] - b[i];
          sumSq += d * d;
        }
        count += a.length;
      };

      accumulate(netA.w1, netB.w1);
      accumulate(netA.b1, netB.b1);
      accumulate(netA.w2, netB.w2);
      accumulate(netA.b2, netB.b2);

      return count > 0 ? Math.sqrt(sumSq / count) : 0;
    }

    static populationDiversity(brains) {
      if (!Array.isArray(brains) || brains.length < 2) return 0;

      const maxSample = 25;
      let sample;
      if (brains.length <= maxSample) {
        sample = brains;
      } else {
        sample = [];
        const step = brains.length / maxSample;
        for (let i = 0; i < maxSample; i++) {
          sample.push(brains[Math.floor(i * step)]);
        }
      }

      let totalDist = 0;
      let pairs = 0;
      for (let i = 0; i < sample.length; i++) {
        for (let j = i + 1; j < sample.length; j++) {
          totalDist += NeuralNetwork.distance(sample[i], sample[j]);
          pairs += 1;
        }
      }

      if (pairs === 0) return 0;
      const avgDist = totalDist / pairs;
      return Math.min(1, avgDist / 1.4);
    }

    toJSON() {
      return {
        version: 2,
        inputSize: this.inputSize,
        hiddenSize: this.hiddenSize,
        outputSize: this.outputSize,
        w1: Array.from(this.w1),
        b1: Array.from(this.b1),
        w2: Array.from(this.w2),
        b2: Array.from(this.b2),
      };
    }

    static fromJSON(data) {
      if (!data || typeof data !== "object") {
        throw new Error("Formato JSON inválido.");
      }

      if (data.inputSize !== EXPECTED_INPUT_SIZE) {
        throw new Error(
          `Arquitetura incompatível (esperado ${EXPECTED_INPUT_SIZE} entradas, recebido ${data.inputSize}).`
        );
      }

      if (
        !Number.isInteger(data.hiddenSize) ||
        data.hiddenSize < 1 ||
        data.hiddenSize > 64 ||
        data.outputSize !== EXPECTED_OUTPUT_SIZE
      ) {
        throw new Error(
          `Arquitetura incompatível (esperado ${EXPECTED_INPUT_SIZE}→${EXPECTED_HIDDEN_SIZE}→${EXPECTED_OUTPUT_SIZE}, recebido ${data.inputSize}→${data.hiddenSize}→${data.outputSize}).`
        );
      }

      const net = new NeuralNetwork(data.inputSize, data.hiddenSize, data.outputSize);
      if (
        !Array.isArray(data.w1) ||
        !Array.isArray(data.b1) ||
        !Array.isArray(data.w2) ||
        !Array.isArray(data.b2) ||
        data.w1.length !== net.w1.length ||
        data.b1.length !== net.b1.length ||
        data.w2.length !== net.w2.length ||
        data.b2.length !== net.b2.length
      ) {
        throw new Error("Formato de rede neural incompatível.");
      }

      net.w1.set(data.w1);
      net.b1.set(data.b1);
      net.w2.set(data.w2);
      net.b2.set(data.b2);
      return net;
    }
  }

  global.NeuralNetwork = NeuralNetwork;
})(window);
