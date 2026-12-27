(function (global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((key) => {
        el.setAttribute(key, String(attrs[key]));
      });
    }
    return el;
  }

  function createHtmlEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function getFormatter() {
    if (global.FinancasAnalytics) {
      return global.FinancasAnalytics;
    }
    return {
      formatCurrency: (v) => `R$ ${(Number(v) || 0).toFixed(2).replace(".", ",")}`,
      formatCurrencyCompact: (v) => `R$ ${Math.round(Number(v) || 0)}`,
      formatPercent: (v) => `${(Number(v) || 0).toFixed(1).replace(".", ",")}%`
    };
  }

  /* ==================== Utilitários Trigonométricos ==================== */
  function polarToCartesian(cx, cy, radius, angleInDegrees) {
    const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
    return {
      x: cx + radius * Math.cos(angleInRadians),
      y: cy + radius * Math.sin(angleInRadians)
    };
  }

  function describeDonutArc(cx, cy, outerRadius, innerRadius, startAngle, endAngle) {
    const sweep = endAngle - startAngle;
    if (sweep >= 359.999) {
      // Anel completo usando dois arcos de 180° para evitar colapso de arco SVG
      return [
        `M ${cx} ${cy - outerRadius}`,
        `A ${outerRadius} ${outerRadius} 0 1 0 ${cx} ${cy + outerRadius}`,
        `A ${outerRadius} ${outerRadius} 0 1 0 ${cx} ${cy - outerRadius}`,
        `Z`,
        `M ${cx} ${cy - innerRadius}`,
        `A ${innerRadius} ${innerRadius} 0 1 1 ${cx} ${cy + innerRadius}`,
        `A ${innerRadius} ${innerRadius} 0 1 1 ${cx} ${cy - innerRadius}`,
        `Z`
      ].join(" ");
    }

    const outerStart = polarToCartesian(cx, cy, outerRadius, startAngle);
    const outerEnd = polarToCartesian(cx, cy, outerRadius, endAngle);
    const innerStart = polarToCartesian(cx, cy, innerRadius, endAngle);
    const innerEnd = polarToCartesian(cx, cy, innerRadius, startAngle);
    const largeArcFlag = sweep > 180 ? "1" : "0";

    return [
      `M ${outerStart.x.toFixed(3)} ${outerStart.y.toFixed(3)}`,
      `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 1 ${outerEnd.x.toFixed(3)} ${outerEnd.y.toFixed(3)}`,
      `L ${innerStart.x.toFixed(3)} ${innerStart.y.toFixed(3)}`,
      `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${innerEnd.x.toFixed(3)} ${innerEnd.y.toFixed(3)}`,
      "Z"
    ].join(" ");
  }

  function computeNiceTicks(maxValue, targetCount) {
    const count = targetCount || 4;
    if (!Number.isFinite(maxValue) || maxValue <= 0) {
      return { max: 1000, ticks: [0, 250, 500, 750, 1000] };
    }
    const roughStep = maxValue / count;
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const normalized = roughStep / magnitude;
    let niceNormalized;
    if (normalized <= 1) {
      niceNormalized = 1;
    } else if (normalized <= 2) {
      niceNormalized = 2;
    } else if (normalized <= 2.5) {
      niceNormalized = 2.5;
    } else if (normalized <= 5) {
      niceNormalized = 5;
    } else {
      niceNormalized = 10;
    }
    const step = niceNormalized * magnitude;
    const niceMax = Math.ceil(maxValue / step) * step;
    const ticks = [];
    for (let v = 0; v <= niceMax + step * 0.001; v += step) {
      ticks.push(Math.round(v * 100) / 100);
    }
    return { max: niceMax, ticks: ticks };
  }

  function positionTooltip(tooltip, container, clientX, clientY, anchorEl) {
    const containerRect = container.getBoundingClientRect();
    let x;
    let y;

    if (typeof clientX === "number" && typeof clientY === "number" && (clientX !== 0 || clientY !== 0)) {
      x = clientX - containerRect.left;
      y = clientY - containerRect.top;
    } else if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      x = rect.left - containerRect.left + rect.width / 2;
      y = rect.top - containerRect.top;
    } else {
      x = containerRect.width / 2;
      y = containerRect.height / 2;
    }

    tooltip.classList.add("is-visible");
    const tipWidth = tooltip.offsetWidth || 180;
    const tipHeight = tooltip.offsetHeight || 72;

    let left = x + 14;
    if (left + tipWidth > containerRect.width - 8) {
      left = x - tipWidth - 14;
    }
    left = Math.max(8, Math.min(left, containerRect.width - tipWidth - 8));

    let top = y - tipHeight - 12;
    if (top < 8) {
      top = y + 18;
    }
    top = Math.max(8, Math.min(top, containerRect.height - tipHeight - 8));

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function clearEl(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  /* ==================== 1. Gráfico Donut de Despesas ==================== */
  function renderDonutChart(container, items, options) {
    if (!container) {
      return;
    }
    const fmt = getFormatter();
    const opts = options || {};
    const onSelectCategory = typeof opts.onSelectCategory === "function" ? opts.onSelectCategory : null;

    clearEl(container);

    const validItems = (Array.isArray(items) ? items : []).filter((it) => Number(it.amount) > 0);
    if (validItems.length === 0) {
      const empty = createHtmlEl("div", "chart-empty");
      empty.appendChild(createHtmlEl("span", "chart-empty-icon", "🍩"));
      empty.appendChild(createHtmlEl("p", "chart-empty-title", "Sem despesas no período"));
      empty.appendChild(
        createHtmlEl("p", "chart-empty-sub", "Registre despesas ou carregue os dados de demonstração.")
      );
      container.appendChild(empty);
      return;
    }

    const total = validItems.reduce((sum, it) => sum + Number(it.amount), 0);
    const totalCount = validItems.reduce((sum, it) => sum + (Number(it.count) || 0), 0);

    const wrapper = createHtmlEl("div", "donut-layout");
    const svgBox = createHtmlEl("div", "donut-svg-wrap");
    const tooltip = createHtmlEl("div", "chart-tooltip");
    tooltip.setAttribute("role", "status");
    tooltip.setAttribute("aria-live", "polite");

    const size = 260;
    const cx = size / 2;
    const cy = size / 2;
    const outerRadius = 104;
    const innerRadius = 64;
    const gapDegrees = validItems.length > 1 ? 1.4 : 0;

    const svg = createSvgEl("svg", {
      viewBox: `0 0 ${size} ${size}`,
      class: "donut-svg",
      role: "img",
      "aria-label": `Gráfico de rosca de despesas por categoria. Total: ${fmt.formatCurrency(total)}.`
    });
    svg.appendChild(createSvgEl("title", {}, null));
    svg.firstChild.textContent = "Despesas por categoria";
    const desc = createSvgEl("desc");
    desc.textContent = validItems
      .map((it) => `${it.name}: ${fmt.formatCurrency(it.amount)} (${fmt.formatPercent(it.percentage)})`)
      .join(", ");
    svg.appendChild(desc);

    // Anel de fundo suave
    const track = createSvgEl("path", {
      d: describeDonutArc(cx, cy, outerRadius, innerRadius, 0, 360),
      class: "donut-track",
      "fill-rule": "evenodd"
    });
    svg.appendChild(track);

    const centerGroup = createSvgEl("g", { class: "donut-center" });
    const centerLabel = createSvgEl("text", {
      x: cx,
      y: cy - 12,
      "text-anchor": "middle",
      class: "donut-center-label"
    });
    centerLabel.textContent = "Total despesas";

    const centerValue = createSvgEl("text", {
      x: cx,
      y: cy + 12,
      "text-anchor": "middle",
      class: "donut-center-value"
    });
    centerValue.textContent = fmt.formatCurrency(total);

    const centerMeta = createSvgEl("text", {
      x: cx,
      y: cy + 31,
      "text-anchor": "middle",
      class: "donut-center-meta"
    });
    centerMeta.textContent = `${validItems.length} ${validItems.length === 1 ? "categoria" : "categorias"} • ${totalCount} lanç.`;

    centerGroup.appendChild(centerLabel);
    centerGroup.appendChild(centerValue);
    centerGroup.appendChild(centerMeta);

    const sliceEls = [];
    const legendItemEls = [];

    function resetHighlight() {
      sliceEls.forEach((el) => {
        el.classList.remove("is-active", "is-dimmed");
      });
      legendItemEls.forEach((el) => {
        el.classList.remove("is-active", "is-dimmed");
      });
      centerLabel.textContent = "Total despesas";
      centerValue.textContent = fmt.formatCurrency(total);
      centerMeta.textContent = `${validItems.length} ${validItems.length === 1 ? "categoria" : "categorias"} • ${totalCount} lanç.`;
      tooltip.classList.remove("is-visible");
    }

    function activateIndex(index, clientX, clientY, anchorEl) {
      const item = validItems[index];
      sliceEls.forEach((el, i) => {
        el.classList.toggle("is-active", i === index);
        el.classList.toggle("is-dimmed", i !== index);
      });
      legendItemEls.forEach((el, i) => {
        el.classList.toggle("is-active", i === index);
        el.classList.toggle("is-dimmed", i !== index);
      });

      centerLabel.textContent = item.name.length > 16 ? `${item.name.slice(0, 15)}…` : item.name;
      centerValue.textContent = fmt.formatCurrency(item.amount);
      centerMeta.textContent = `${fmt.formatPercent(item.percentage)} do total`;

      clearEl(tooltip);
      const header = createHtmlEl("div", "tooltip-title");
      const dot = createHtmlEl("span", "tooltip-dot");
      dot.style.backgroundColor = item.color;
      header.appendChild(dot);
      header.appendChild(document.createTextNode(`${item.icon || ""} ${item.name}`.trim()));
      tooltip.appendChild(header);

      const row1 = createHtmlEl("div", "tooltip-row");
      row1.appendChild(createHtmlEl("span", "tooltip-key", "Valor"));
      row1.appendChild(createHtmlEl("strong", "tooltip-val", fmt.formatCurrency(item.amount)));
      tooltip.appendChild(row1);

      const row2 = createHtmlEl("div", "tooltip-row");
      row2.appendChild(createHtmlEl("span", "tooltip-key", "Participação"));
      row2.appendChild(createHtmlEl("strong", "tooltip-val", fmt.formatPercent(item.percentage)));
      tooltip.appendChild(row2);

      const row3 = createHtmlEl("div", "tooltip-row");
      row3.appendChild(createHtmlEl("span", "tooltip-key", "Lançamentos"));
      row3.appendChild(createHtmlEl("strong", "tooltip-val", String(item.count || 0)));
      tooltip.appendChild(row3);

      positionTooltip(tooltip, container, clientX, clientY, anchorEl);
    }

    let currentAngle = 0;
    const slicesGroup = createSvgEl("g", { class: "donut-slices" });

    validItems.forEach((item, index) => {
      const sliceSweep = (item.amount / total) * 360;
      const startAngle = currentAngle + gapDegrees / 2;
      const endAngle = currentAngle + sliceSweep - gapDegrees / 2;
      currentAngle += sliceSweep;

      const safeStart = sliceSweep <= gapDegrees ? currentAngle - sliceSweep : startAngle;
      const safeEnd = sliceSweep <= gapDegrees ? currentAngle : endAngle;

      const path = createSvgEl("path", {
        d: describeDonutArc(cx, cy, outerRadius, innerRadius, safeStart, safeEnd),
        fill: item.color,
        "fill-rule": "evenodd",
        class: "donut-slice",
        tabindex: "0",
        role: "button",
        "aria-label": `${item.name}: ${fmt.formatCurrency(item.amount)} (${fmt.formatPercent(item.percentage)})`
      });

      path.addEventListener("pointerenter", (ev) => activateIndex(index, ev.clientX, ev.clientY, path));
      path.addEventListener("pointermove", (ev) => positionTooltip(tooltip, container, ev.clientX, ev.clientY, path));
      path.addEventListener("pointerleave", resetHighlight);
      path.addEventListener("focus", () => activateIndex(index, 0, 0, path));
      path.addEventListener("blur", resetHighlight);
      path.addEventListener("click", () => {
        if (onSelectCategory) {
          onSelectCategory(item.categoryId);
        }
      });
      path.addEventListener("keydown", (ev) => {
        if ((ev.key === "Enter" || ev.key === " ") && onSelectCategory) {
          ev.preventDefault();
          onSelectCategory(item.categoryId);
        }
      });

      slicesGroup.appendChild(path);
      sliceEls.push(path);
    });

    svg.appendChild(slicesGroup);
    svg.appendChild(centerGroup);
    svgBox.appendChild(svg);

    // Legenda interativa
    const legend = createHtmlEl("ul", "donut-legend");
    validItems.forEach((item, index) => {
      const li = createHtmlEl("li", "donut-legend-item");
      li.setAttribute("tabindex", "0");
      li.setAttribute("role", "button");
      li.title = onSelectCategory ? "Clique para filtrar transações desta categoria" : item.name;

      const left = createHtmlEl("div", "donut-legend-left");
      const swatch = createHtmlEl("span", "legend-swatch");
      swatch.style.backgroundColor = item.color;
      left.appendChild(swatch);
      left.appendChild(createHtmlEl("span", "legend-name", `${item.icon || ""} ${item.name}`.trim()));

      const right = createHtmlEl("div", "donut-legend-right");
      right.appendChild(createHtmlEl("span", "legend-amount", fmt.formatCurrency(item.amount)));
      right.appendChild(createHtmlEl("span", "legend-pct", fmt.formatPercent(item.percentage)));

      li.appendChild(left);
      li.appendChild(right);

      li.addEventListener("pointerenter", () => activateIndex(index, 0, 0, sliceEls[index]));
      li.addEventListener("pointerleave", resetHighlight);
      li.addEventListener("focus", () => activateIndex(index, 0, 0, sliceEls[index]));
      li.addEventListener("blur", resetHighlight);
      li.addEventListener("click", () => {
        if (onSelectCategory) {
          onSelectCategory(item.categoryId);
        }
      });
      li.addEventListener("keydown", (ev) => {
        if ((ev.key === "Enter" || ev.key === " ") && onSelectCategory) {
          ev.preventDefault();
          onSelectCategory(item.categoryId);
        }
      });

      legend.appendChild(li);
      legendItemEls.push(li);
    });

    wrapper.appendChild(svgBox);
    wrapper.appendChild(legend);
    container.appendChild(wrapper);
    container.appendChild(tooltip);
  }

  /* ==================== 2. Gráfico de Barras — Fluxo de Caixa Mensal ==================== */
  function renderCashFlowBarChart(container, series) {
    if (!container) {
      return;
    }
    const fmt = getFormatter();
    clearEl(container);

    const data = Array.isArray(series) ? series : [];
    const hasValues = data.some((d) => Number(d.income) > 0 || Number(d.expense) > 0);
    if (data.length === 0 || !hasValues) {
      const empty = createHtmlEl("div", "chart-empty");
      empty.appendChild(createHtmlEl("span", "chart-empty-icon", "📊"));
      empty.appendChild(createHtmlEl("p", "chart-empty-title", "Sem movimentação no período"));
      empty.appendChild(
        createHtmlEl("p", "chart-empty-sub", "Adicione receitas e despesas para visualizar o fluxo mensal.")
      );
      container.appendChild(empty);
      return;
    }

    const tooltip = createHtmlEl("div", "chart-tooltip");
    tooltip.setAttribute("role", "status");
    tooltip.setAttribute("aria-live", "polite");

    const legendRow = createHtmlEl("div", "bar-legend");
    const incLegend = createHtmlEl("span", "bar-legend-item");
    incLegend.appendChild(createHtmlEl("span", "legend-swatch legend-swatch-income"));
    incLegend.appendChild(document.createTextNode("Receitas"));
    const expLegend = createHtmlEl("span", "bar-legend-item");
    expLegend.appendChild(createHtmlEl("span", "legend-swatch legend-swatch-expense"));
    expLegend.appendChild(document.createTextNode("Despesas"));
    legendRow.appendChild(incLegend);
    legendRow.appendChild(expLegend);

    const width = 640;
    const height = 276;
    const margin = { top: 18, right: 16, bottom: 38, left: 72 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;

    const maxDataValue = data.reduce(
      (max, d) => Math.max(max, Number(d.income) || 0, Number(d.expense) || 0),
      0
    );
    const scale = computeNiceTicks(maxDataValue * 1.08, 4);
    const yToPx = (value) => margin.top + plotHeight - (value / scale.max) * plotHeight;

    const svg = createSvgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      class: "bar-svg",
      role: "img",
      "aria-label": "Gráfico de barras comparando receitas e despesas mensais."
    });
    const title = createSvgEl("title");
    title.textContent = "Fluxo de caixa mensal — receitas vs despesas";
    svg.appendChild(title);

    // Linhas de grade e rótulos do eixo Y
    const gridGroup = createSvgEl("g", { class: "chart-grid" });
    scale.ticks.forEach((tick) => {
      const y = yToPx(tick);
      gridGroup.appendChild(
        createSvgEl("line", {
          x1: margin.left,
          x2: width - margin.right,
          y1: y.toFixed(2),
          y2: y.toFixed(2),
          class: tick === 0 ? "chart-axis-line" : "chart-grid-line"
        })
      );

      const label = createSvgEl("text", {
        x: margin.left - 10,
        y: (y + 4).toFixed(2),
        "text-anchor": "end",
        class: "chart-axis-label"
      });
      label.textContent = fmt.formatCurrencyCompact(tick);
      gridGroup.appendChild(label);
    });
    svg.appendChild(gridGroup);

    const slotWidth = plotWidth / data.length;
    const barGap = 6;
    const maxBarWidth = Math.min(28, (slotWidth * 0.68 - barGap) / 2);
    const barWidth = Math.max(8, maxBarWidth);
    const groupWidth = barWidth * 2 + barGap;

    const barsGroup = createSvgEl("g", { class: "bar-groups" });
    const monthEls = [];

    function hideTooltip() {
      monthEls.forEach((g) => g.classList.remove("is-active"));
      tooltip.classList.remove("is-visible");
    }

    function showTooltip(index, clientX, clientY, anchorEl) {
      const d = data[index];
      monthEls.forEach((g, i) => g.classList.toggle("is-active", i === index));

      clearEl(tooltip);
      tooltip.appendChild(createHtmlEl("div", "tooltip-title", d.label || d.shortLabel));

      const r1 = createHtmlEl("div", "tooltip-row");
      r1.appendChild(createHtmlEl("span", "tooltip-key", "Receitas"));
      const v1 = createHtmlEl("strong", "tooltip-val text-income", fmt.formatCurrency(d.income));
      r1.appendChild(v1);
      tooltip.appendChild(r1);

      const r2 = createHtmlEl("div", "tooltip-row");
      r2.appendChild(createHtmlEl("span", "tooltip-key", "Despesas"));
      const v2 = createHtmlEl("strong", "tooltip-val text-expense", fmt.formatCurrency(d.expense));
      r2.appendChild(v2);
      tooltip.appendChild(r2);

      const divider = createHtmlEl("div", "tooltip-divider");
      tooltip.appendChild(divider);

      const r3 = createHtmlEl("div", "tooltip-row");
      r3.appendChild(createHtmlEl("span", "tooltip-key", "Saldo do mês"));
      const v3 = createHtmlEl(
        "strong",
        `tooltip-val ${d.balance >= 0 ? "text-income" : "text-expense"}`,
        fmt.formatCurrency(d.balance)
      );
      r3.appendChild(v3);
      tooltip.appendChild(r3);

      const r4 = createHtmlEl("div", "tooltip-row");
      r4.appendChild(createHtmlEl("span", "tooltip-key", "Poupança"));
      r4.appendChild(createHtmlEl("strong", "tooltip-val", fmt.formatPercent(d.savingsRate)));
      tooltip.appendChild(r4);

      positionTooltip(tooltip, container, clientX, clientY, anchorEl);
    }

    data.forEach((item, index) => {
      const slotX = margin.left + index * slotWidth;
      const centerX = slotX + slotWidth / 2;
      const pairX = centerX - groupWidth / 2;

      const g = createSvgEl("g", {
        class: "bar-month-group",
        tabindex: "0",
        role: "group",
        "aria-label": `${item.label}: Receitas ${fmt.formatCurrency(item.income)}, Despesas ${fmt.formatCurrency(item.expense)}, Saldo ${fmt.formatCurrency(item.balance)}`
      });

      // Área invisível de hover cobrindo toda a coluna do mês
      const hitArea = createSvgEl("rect", {
        x: (slotX + 2).toFixed(2),
        y: margin.top,
        width: Math.max(10, slotWidth - 4).toFixed(2),
        height: plotHeight,
        rx: 8,
        class: "bar-hit-area"
      });
      g.appendChild(hitArea);

      // Barra de Receitas
      const incHeight = Math.max(0, (item.income / scale.max) * plotHeight);
      const incRect = createSvgEl("rect", {
        x: pairX.toFixed(2),
        y: (margin.top + plotHeight - incHeight).toFixed(2),
        width: barWidth.toFixed(2),
        height: Math.max(item.income > 0 ? 2 : 0, incHeight).toFixed(2),
        rx: Math.min(5, barWidth / 2).toFixed(2),
        class: "bar-rect bar-income"
      });
      g.appendChild(incRect);

      // Barra de Despesas
      const expHeight = Math.max(0, (item.expense / scale.max) * plotHeight);
      const expRect = createSvgEl("rect", {
        x: (pairX + barWidth + barGap).toFixed(2),
        y: (margin.top + plotHeight - expHeight).toFixed(2),
        width: barWidth.toFixed(2),
        height: Math.max(item.expense > 0 ? 2 : 0, expHeight).toFixed(2),
        rx: Math.min(5, barWidth / 2).toFixed(2),
        class: "bar-rect bar-expense"
      });
      g.appendChild(expRect);

      // Rótulo do eixo X
      const xLabel = createSvgEl("text", {
        x: centerX.toFixed(2),
        y: (height - 14).toFixed(2),
        "text-anchor": "middle",
        class: "chart-axis-label chart-x-label"
      });
      xLabel.textContent = item.shortLabel;
      g.appendChild(xLabel);

      g.addEventListener("pointerenter", (ev) => showTooltip(index, ev.clientX, ev.clientY, hitArea));
      g.addEventListener("pointermove", (ev) => positionTooltip(tooltip, container, ev.clientX, ev.clientY, hitArea));
      g.addEventListener("pointerleave", hideTooltip);
      g.addEventListener("focus", () => showTooltip(index, 0, 0, hitArea));
      g.addEventListener("blur", hideTooltip);

      barsGroup.appendChild(g);
      monthEls.push(g);
    });

    svg.appendChild(barsGroup);

    const svgWrap = createHtmlEl("div", "bar-svg-wrap");
    svgWrap.appendChild(svg);

    container.appendChild(legendRow);
    container.appendChild(svgWrap);
    container.appendChild(tooltip);
  }

  global.FinancasCharts = {
    polarToCartesian: polarToCartesian,
    describeDonutArc: describeDonutArc,
    computeNiceTicks: computeNiceTicks,
    renderDonutChart: renderDonutChart,
    renderCashFlowBarChart: renderCashFlowBarChart
  };
})(window);
