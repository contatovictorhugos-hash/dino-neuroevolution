(function (global) {
  "use strict";

  const INPUT_LABELS = [
    "Dist. 1",
    "TTC 1",
    "Larg. 1",
    "Alt. 1",
    "Vão 1",
    "Dist. 2",
    "Vão 2",
    "Vel. jogo",
    "Alt. dino",
    "Vel. Y",
  ];

  const OUTPUT_LABELS = ["Pular", "Abaixar"];

  function isEdgeConnected(hovered, layerA, idxA, layerB, idxB) {
    if (!hovered) return false;
    return (
      (hovered.layer === layerA && hovered.index === idxA) ||
      (hovered.layer === layerB && hovered.index === idxB)
    );
  }

  function formatSigned(val, digits = 2) {
    const n = Number(val) || 0;
    const sign = n >= 0 ? "+" : "";
    return `${sign}${n.toFixed(digits)}`;
  }

  function describeNode(brain, hoveredNode) {
    if (!brain) return "Sem indivíduo ativo para inspeção.";
    if (!hoveredNode) {
      const params =
        typeof brain.getParameterCount === "function"
          ? brain.getParameterCount()
          : brain.w1.length + brain.b1.length + brain.w2.length + brain.b2.length;
      return `Passe o cursor sobre um neurônio para inspecionar pesos e bias · ${brain.inputSize}→${brain.hiddenSize}→${brain.outputSize} (${params} parâmetros)`;
    }

    const { layer, index } = hoveredNode;

    if (layer === "in") {
      const label = INPUT_LABELS[index] || `E${index + 1}`;
      const val = brain.lastInputs[index] || 0;
      let strongestH = 0;
      let strongestW = 0;
      for (let h = 0; h < brain.hiddenSize; h++) {
        const w = brain.w1[h * brain.inputSize + index];
        if (Math.abs(w) > Math.abs(strongestW)) {
          strongestW = w;
          strongestH = h;
        }
      }
      return `Entrada ${label} · valor ${val.toFixed(2)} · maior peso: H${strongestH + 1} (${formatSigned(strongestW)})`;
    }

    if (layer === "hid") {
      const act = brain.lastHidden[index] || 0;
      const bias = brain.b1[index] || 0;
      const offset = index * brain.inputSize;
      let strongestIn = 0;
      let strongestW = 0;
      for (let i = 0; i < brain.inputSize; i++) {
        const w = brain.w1[offset + i];
        if (Math.abs(w) > Math.abs(strongestW)) {
          strongestW = w;
          strongestIn = i;
        }
      }
      const inLabel = INPUT_LABELS[strongestIn] || `E${strongestIn + 1}`;
      return `Oculto H${index + 1} · ativação ${formatSigned(act)} (tanh) · bias ${formatSigned(bias)} · maior influência: ${inLabel} (${formatSigned(strongestW)})`;
    }

    const label = OUTPUT_LABELS[index] || `S${index + 1}`;
    const val = brain.lastOutputs[index] || 0;
    const bias = brain.b2[index] || 0;
    const offset = index * brain.hiddenSize;
    let strongestH = 0;
    let strongestW = 0;
    for (let h = 0; h < brain.hiddenSize; h++) {
      const w = brain.w2[offset + h];
      if (Math.abs(w) > Math.abs(strongestW)) {
        strongestW = w;
        strongestH = h;
      }
    }
    const state = val > 0.55 ? "ATIVO" : "inativo";
    return `Saída ${label} · ${Math.round(val * 100)}% (${state}, limiar 55%) · bias ${formatSigned(bias)} · maior influência: H${strongestH + 1} (${formatSigned(strongestW)})`;
  }

  function drawNetwork(ctx, width, height, brain, hoveredNode = null) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    if (!brain) {
      ctx.fillStyle = "#8c9194";
      ctx.font = "13px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Sem indivíduo ativo", width / 2, height / 2);
      return [];
    }

    const padX = Math.max(92, width * 0.19);
    const padY = 26;
    const usableH = height - padY * 2;
    const xCols = [padX, width * 0.5, width - padX];

    const colCoords = (count, x) => {
      const pts = [];
      if (count === 1) {
        pts.push({ x, y: height / 2 });
        return pts;
      }
      const step = usableH / (count - 1);
      for (let i = 0; i < count; i++) {
        pts.push({ x, y: padY + i * step });
      }
      return pts;
    };

    const inPts = colCoords(brain.inputSize, xCols[0]);
    const hidPts = colCoords(brain.hiddenSize, xCols[1]);
    const outPts = colCoords(brain.outputSize, xCols[2]);
    const hasHover = Boolean(hoveredNode);

    // Draw weights: Input -> Hidden
    for (let h = 0; h < brain.hiddenSize; h++) {
      const offset = h * brain.inputSize;
      for (let i = 0; i < brain.inputSize; i++) {
        const w = brain.w1[offset + i];
        const mag = Math.min(1, Math.abs(w) / 2.2);
        const activeSignal = Math.abs(brain.lastInputs[i]) * mag;
        const focused = isEdgeConnected(hoveredNode, "in", i, "hid", h);
        let alpha = 0.1 + activeSignal * 0.68;
        let lineW = 0.55 + mag * 2.0;

        if (hasHover) {
          if (focused) {
            alpha = 0.35 + mag * 0.6;
            lineW = 1.0 + mag * 2.4;
          } else {
            alpha = 0.08;
            lineW = 0.5;
          }
        }

        ctx.strokeStyle =
          w >= 0
            ? `rgba(14, 124, 123, ${alpha})`
            : `rgba(209, 73, 91, ${alpha})`;
        ctx.lineWidth = lineW;
        ctx.beginPath();
        ctx.moveTo(inPts[i].x, inPts[i].y);
        ctx.lineTo(hidPts[h].x, hidPts[h].y);
        ctx.stroke();
      }
    }

    // Draw weights: Hidden -> Output
    for (let o = 0; o < brain.outputSize; o++) {
      const offset = o * brain.hiddenSize;
      for (let h = 0; h < brain.hiddenSize; h++) {
        const w = brain.w2[offset + h];
        const mag = Math.min(1, Math.abs(w) / 2.2);
        const activeSignal = Math.abs(brain.lastHidden[h]) * mag;
        const focused = isEdgeConnected(hoveredNode, "hid", h, "out", o);
        let alpha = 0.12 + activeSignal * 0.72;
        let lineW = 0.65 + mag * 2.2;

        if (hasHover) {
          if (focused) {
            alpha = 0.38 + mag * 0.6;
            lineW = 1.15 + mag * 2.6;
          } else {
            alpha = 0.08;
            lineW = 0.5;
          }
        }

        ctx.strokeStyle =
          w >= 0
            ? `rgba(14, 124, 123, ${alpha})`
            : `rgba(209, 73, 91, ${alpha})`;
        ctx.lineWidth = lineW;
        ctx.beginPath();
        ctx.moveTo(hidPts[h].x, hidPts[h].y);
        ctx.lineTo(outPts[o].x, outPts[o].y);
        ctx.stroke();
      }
    }

    const drawBiasDot = (pt, radius, bias) => {
      const mag = Math.min(1, Math.abs(bias) / 1.5);
      const dotR = 1.6 + mag * 2.0;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - radius - 2.6, dotR, 0, Math.PI * 2);
      ctx.fillStyle =
        bias >= 0
          ? `rgba(14, 124, 123, ${0.35 + mag * 0.65})`
          : `rgba(209, 73, 91, ${0.35 + mag * 0.65})`;
      ctx.fill();
    };

    const drawNode = (pt, val, radius, options = {}) => {
      const { isOutput = false, outputIndex = 0, isHovered = false } = options;
      const clamped = Math.max(0, Math.min(1, val));

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);

      if (isOutput) {
        const isDuck = outputIndex === 1;
        const fired = val > 0.55;
        const baseRgb = isDuck ? "209, 73, 91" : "14, 124, 123";
        const solidHex = isDuck ? "#d1495b" : "#0e7c7b";
        const darkHex = isDuck ? "#a53343" : "#0b5e5d";

        ctx.fillStyle = fired ? solidHex : `rgba(${baseRgb}, ${0.08 + clamped * 0.34})`;
        ctx.fill();
        ctx.lineWidth = isHovered ? 2.6 : fired ? 2.1 : 1.3;
        ctx.strokeStyle = fired ? darkHex : isHovered ? solidHex : "#7e8588";
        ctx.stroke();
      } else {
        ctx.fillStyle =
          val >= 0
            ? `rgba(14, 124, 123, ${0.09 + Math.min(1, Math.abs(val)) * 0.72})`
            : `rgba(209, 73, 91, ${0.09 + Math.min(1, Math.abs(val)) * 0.72})`;
        ctx.fill();
        ctx.lineWidth = isHovered ? 2.3 : 1.2;
        ctx.strokeStyle = isHovered ? "#242628" : "#4b5054";
        ctx.stroke();
      }
    };

    // Column titles
    ctx.font = "600 10px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillStyle = "#7a8084";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("Entradas (10)", xCols[0], 13);
    ctx.fillText("Oculta (10 · bias)", xCols[1], 13);
    ctx.fillText("Saídas (2)", xCols[2], 13);

    const nodes = [];
    const inRadius = 9.5;
    const hidRadius = 9.5;
    const outRadius = 13.5;

    // Input nodes & labels
    for (let i = 0; i < inPts.length; i++) {
      const val = brain.lastInputs[i] || 0;
      const isHovered = hoveredNode && hoveredNode.layer === "in" && hoveredNode.index === i;
      drawNode(inPts[i], val, inRadius, { isHovered });
      nodes.push({ layer: "in", index: i, x: inPts[i].x, y: inPts[i].y, radius: inRadius });

      ctx.font = `${isHovered ? "600 " : ""}10.5px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillStyle = isHovered ? "#242628" : "#3c4043";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(INPUT_LABELS[i] || `E${i + 1}`, inPts[i].x - 14, inPts[i].y);

      ctx.font = "8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = Math.abs(val) > 0.65 ? "#ffffff" : "#242628";
      ctx.textAlign = "center";
      ctx.fillText(val.toFixed(1), inPts[i].x, inPts[i].y + 0.5);
    }

    // Hidden nodes with bias dots & numeric values
    for (let h = 0; h < hidPts.length; h++) {
      const val = brain.lastHidden[h] || 0;
      const bias = brain.b1[h] || 0;
      const isHovered = hoveredNode && hoveredNode.layer === "hid" && hoveredNode.index === h;
      drawNode(hidPts[h], val, hidRadius, { isHovered });
      drawBiasDot(hidPts[h], hidRadius, bias);
      nodes.push({ layer: "hid", index: h, x: hidPts[h].x, y: hidPts[h].y, radius: hidRadius });

      ctx.font = "8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = Math.abs(val) > 0.62 ? "#ffffff" : "#242628";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(val.toFixed(1), hidPts[h].x, hidPts[h].y + 0.5);
    }

    // Output nodes & labels (teal for Pular, coral for Abaixar)
    for (let o = 0; o < outPts.length; o++) {
      const val = brain.lastOutputs[o] || 0;
      const bias = brain.b2[o] || 0;
      const isDuck = o === 1;
      const fired = val > 0.55;
      const accentColor = isDuck ? "#d1495b" : "#0e7c7b";
      const isHovered = hoveredNode && hoveredNode.layer === "out" && hoveredNode.index === o;
      drawNode(outPts[o], val, outRadius, { isOutput: true, outputIndex: o, isHovered });
      drawBiasDot(outPts[o], outRadius, bias);
      nodes.push({ layer: "out", index: o, x: outPts[o].x, y: outPts[o].y, radius: outRadius });

      // Threshold tick inside/beside output node
      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = fired ? "#ffffff" : "#3c4043";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round(val * 100)}`, outPts[o].x, outPts[o].y + 0.5);

      ctx.font = `${isHovered || fired ? "600 " : ""}12px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillStyle = fired ? accentColor : "#3c4043";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(OUTPUT_LABELS[o] || `S${o + 1}`, outPts[o].x + 20, outPts[o].y - 5);

      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = fired ? accentColor : "#6c7175";
      ctx.fillText(
        `${Math.round(val * 100)}% · >55%`,
        outPts[o].x + 20,
        outPts[o].y + 9
      );
    }

    return nodes;
  }

  function drawChart(ctx, width, height, history) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    const pad = { top: 18, right: 34, bottom: 26, left: 44 };
    const plotW = Math.max(10, width - pad.left - pad.right);
    const plotH = Math.max(10, height - pad.top - pad.bottom);

    ctx.strokeStyle = "#e4e6e1";
    ctx.lineWidth = 1;

    let maxVal = 100;
    for (const h of history) {
      if (h.best > maxVal) maxVal = h.best;
    }
    maxVal = Math.ceil(maxVal / 50) * 50;

    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "#7a8084";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (plotH * i) / 4;
      const v = Math.round(maxVal * (1 - i / 4));
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();

      ctx.textAlign = "right";
      ctx.fillText(String(v), pad.left - 8, y);
    }

    // Discrete right axis labels for diversity (%)
    ctx.textAlign = "left";
    ctx.fillStyle = "#9aa0a3";
    ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText("100%", width - pad.right + 5, pad.top);
    ctx.fillText("50%", width - pad.right + 5, pad.top + plotH * 0.5);
    ctx.fillText("0%", width - pad.right + 5, pad.top + plotH);

    if (history.length === 0) {
      ctx.fillStyle = "#8c9194";
      ctx.font = "12px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        "O gráfico aparece após a primeira geração",
        pad.left + plotW / 2,
        pad.top + plotH / 2
      );
      return;
    }

    const xFor = (idx) => {
      if (history.length === 1) return pad.left + plotW / 2;
      return pad.left + (idx / (history.length - 1)) * plotW;
    };
    const yFor = (val) => pad.top + plotH - (val / maxVal) * plotH;
    const yForDiv = (divPct) => {
      const clamped = Math.max(0, Math.min(100, divPct || 0));
      return pad.top + plotH - (clamped / 100) * plotH;
    };

    // Area under best
    if (history.length > 1) {
      ctx.beginPath();
      ctx.moveTo(xFor(0), pad.top + plotH);
      for (let i = 0; i < history.length; i++) {
        ctx.lineTo(xFor(i), yFor(history[i].best));
      }
      ctx.lineTo(xFor(history.length - 1), pad.top + plotH);
      ctx.closePath();
      ctx.fillStyle = "rgba(14, 124, 123, 0.08)";
      ctx.fill();
    }

    // Diversity dashed line (0-100%)
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = "#7a8084";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    for (let i = 0; i < history.length; i++) {
      const x = xFor(i);
      const y = yForDiv(history[i].diversity);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Avg line
    ctx.beginPath();
    ctx.strokeStyle = "#c98a1c";
    ctx.lineWidth = 1.75;
    for (let i = 0; i < history.length; i++) {
      const x = xFor(i);
      const y = yFor(history[i].avg);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Best line
    ctx.beginPath();
    ctx.strokeStyle = "#0e7c7b";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < history.length; i++) {
      const x = xFor(i);
      const y = yFor(history[i].best);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Points for last entry
    const last = history.length - 1;
    ctx.fillStyle = "#0e7c7b";
    ctx.beginPath();
    ctx.arc(xFor(last), yFor(history[last].best), 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#c98a1c";
    ctx.beginPath();
    ctx.arc(xFor(last), yFor(history[last].avg), 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#7a8084";
    ctx.beginPath();
    ctx.arc(xFor(last), yForDiv(history[last].diversity), 2.3, 0, Math.PI * 2);
    ctx.fill();

    // X-axis labels
    ctx.fillStyle = "#7a8084";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`G${history[0].gen}`, pad.left, height - 10);
    if (history.length > 1) {
      ctx.textAlign = "right";
      ctx.fillText(`G${history[last].gen}`, width - pad.right, height - 10);
    }
  }

  global.Visualizer = {
    drawNetwork,
    drawChart,
    describeNode,
    INPUT_LABELS,
    OUTPUT_LABELS,
  };
})(window);
