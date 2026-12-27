(function (global) {
  "use strict";

  const Store = global.FinancasStore;
  const Analytics = global.FinancasAnalytics;
  const Charts = global.FinancasCharts;

  const uiState = {
    activeTab: "overview",
    period: "month",
    month: Store.getCurrentMonth(),
    type: "all",
    categoryId: "all",
    search: "",
    sortOrder: "date-desc",
    cashflowRange: 6,
    budgetMonth: Store.getCurrentMonth(),
    deferredInstallPrompt: null
  };

  /* ==================== Helpers de DOM ==================== */
  function $(id) {
    return document.getElementById(id);
  }

  function clearEl(el) {
    if (!el) {
      return;
    }
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function h(tag, className, text) {
    const el = document.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || "#64748b").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
      return `rgba(100, 116, 139, ${alpha})`;
    }
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  /* ==================== Toasts ==================== */
  function showToast(message, variant) {
    const container = $("toast-container");
    if (!container) {
      return;
    }
    const toast = h("div", `toast is-${variant || "info"}`);
    const icons = {
      success: "✅",
      error: "⚠️",
      warning: "🔔",
      info: "ℹ️"
    };
    toast.appendChild(h("span", "", icons[variant] || "ℹ️"));
    toast.appendChild(h("span", "", message));
    container.appendChild(toast);

    global.setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateX(16px)";
      toast.style.transition = "opacity 180ms ease, transform 180ms ease";
      global.setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 200);
    }, 3600);
  }

  /* ==================== Tema Claro / Escuro ==================== */
  function applyTheme(theme) {
    const normalized = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", normalized);
    const toggleBtn = $("btn-theme-toggle");
    if (toggleBtn) {
      toggleBtn.textContent = normalized === "dark" ? "☀️" : "🌙";
      toggleBtn.title = normalized === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro";
    }
  }

  function toggleTheme() {
    const next = Store.getTheme() === "dark" ? "light" : "dark";
    Store.setTheme(next);
    applyTheme(next);
    showToast(`Tema ${next === "dark" ? "escuro" : "claro"} ativado.`, "info");
  }

  /* ==================== Navegação por Abas ==================== */
  function switchTab(tabName) {
    uiState.activeTab = tabName;
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      const isActive = btn.getAttribute("data-tab") === tabName;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });
    document.querySelectorAll(".view-panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.id === `view-${tabName}`);
    });
    renderAll();
  }

  /* ==================== Modais ==================== */
  function openModal(id) {
    const modal = $(id);
    if (!modal) {
      return;
    }
    modal.classList.add("is-open");
    const firstInput = modal.querySelector("input:not([type=hidden]), select, textarea");
    if (firstInput) {
      global.setTimeout(() => firstInput.focus(), 80);
    }
  }

  function closeModal(id) {
    const modal = $(id);
    if (modal) {
      modal.classList.remove("is-open");
    }
  }

  function closeAllModals() {
    document.querySelectorAll(".modal-overlay.is-open").forEach((modal) => {
      modal.classList.remove("is-open");
    });
  }

  /* ==================== Sincronização de Filtros ==================== */
  function populateCategorySelects(state) {
    const selectIds = ["filter-category", "tx-filter-category"];
    selectIds.forEach((id) => {
      const el = $(id);
      if (!el) {
        return;
      }
      clearEl(el);
      const allOpt = h("option", "", "Todas as categorias");
      allOpt.value = "all";
      el.appendChild(allOpt);

      const expenses = state.categories.filter((c) => c.type === "expense");
      const incomes = state.categories.filter((c) => c.type === "income");

      if (expenses.length > 0) {
        const grp = document.createElement("optgroup");
        grp.label = "Despesas";
        expenses.forEach((cat) => {
          const opt = h("option", "", `${cat.icon} ${cat.name}`);
          opt.value = cat.id;
          grp.appendChild(opt);
        });
        el.appendChild(grp);
      }

      if (incomes.length > 0) {
        const grp = document.createElement("optgroup");
        grp.label = "Receitas";
        incomes.forEach((cat) => {
          const opt = h("option", "", `${cat.icon} ${cat.name}`);
          opt.value = cat.id;
          grp.appendChild(opt);
        });
        el.appendChild(grp);
      }

      const stillExists = uiState.categoryId === "all" || state.categories.some((c) => c.id === uiState.categoryId);
      if (!stillExists) {
        uiState.categoryId = "all";
      }
      el.value = uiState.categoryId;
    });

    // Select de categorias para orçamento (apenas despesas)
    const budgetCat = $("budget-category");
    if (budgetCat) {
      const prev = budgetCat.value;
      clearEl(budgetCat);
      state.categories
        .filter((c) => c.type === "expense")
        .forEach((cat) => {
          const opt = h("option", "", `${cat.icon} ${cat.name}`);
          opt.value = cat.id;
          budgetCat.appendChild(opt);
        });
      if (prev && state.categories.some((c) => c.id === prev && c.type === "expense")) {
        budgetCat.value = prev;
      }
    }
  }

  function syncFilterControls() {
    const pairs = [
      ["filter-period", "tx-filter-period", uiState.period],
      ["filter-month", "tx-filter-month", uiState.month],
      ["filter-type", "tx-filter-type", uiState.type],
      ["filter-category", "tx-filter-category", uiState.categoryId],
      ["filter-search", "tx-filter-search", uiState.search]
    ];
    pairs.forEach(([idA, idB, val]) => {
      const elA = $(idA);
      const elB = $(idB);
      if (elA && elA.value !== val) {
        elA.value = val;
      }
      if (elB && elB.value !== val) {
        elB.value = val;
      }
    });

    const sortEl = $("tx-sort-order");
    if (sortEl) {
      sortEl.value = uiState.sortOrder;
    }

    const budgetMonthEl = $("budget-view-month");
    if (budgetMonthEl) {
      budgetMonthEl.value = uiState.budgetMonth;
    }

    const rangeEl = $("cashflow-range-select");
    if (rangeEl) {
      rangeEl.value = String(uiState.cashflowRange);
    }
  }

  function getEnrichedTransactions(state) {
    const catMap = new Map(state.categories.map((c) => [c.id, c]));
    return state.transactions.map((tx) => {
      const cat = catMap.get(tx.categoryId);
      return Object.assign({}, tx, {
        categoryName: cat ? cat.name : "Outros",
        categoryColor: cat ? cat.color : "#64748b",
        categoryIcon: cat ? cat.icon : "📦"
      });
    });
  }

  function getFilteredAndSortedTransactions(state) {
    const enriched = getEnrichedTransactions(state);
    const filtered = Analytics.filterTransactions(enriched, {
      period: uiState.period,
      month: uiState.month,
      type: uiState.type,
      categoryId: uiState.categoryId,
      search: uiState.search
    });

    return filtered.sort((a, b) => {
      if (uiState.sortOrder === "date-asc") {
        return a.date.localeCompare(b.date);
      }
      if (uiState.sortOrder === "amount-desc") {
        return b.amount - a.amount;
      }
      if (uiState.sortOrder === "amount-asc") {
        return a.amount - b.amount;
      }
      const dateCmp = b.date.localeCompare(a.date);
      return dateCmp !== 0 ? dateCmp : String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }

  /* ==================== Renderização: Tabela de Transações ==================== */
  function buildTransactionsTable(transactions, showEmptyCTA) {
    if (transactions.length === 0) {
      const empty = h("div", "empty-state");
      empty.appendChild(h("div", "empty-state-icon", "🧾"));
      empty.appendChild(h("h3", "", "Nenhuma transação encontrada"));
      empty.appendChild(h("p", "", "Ajuste os filtros ou adicione um novo lançamento."));
      if (showEmptyCTA) {
        const btn = h("button", "btn btn-primary btn-sm", "➕ Nova Transação");
        btn.type = "button";
        btn.addEventListener("click", () => openTransactionModal());
        empty.appendChild(btn);
      }
      return empty;
    }

    const table = h("table", "data-table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["Data", "Descrição", "Categoria", "Valor", "Ações"].forEach((label, idx) => {
      const th = h("th", idx >= 3 ? "col-right" : "", label);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    transactions.forEach((tx) => {
      const tr = document.createElement("tr");

      // Data
      tr.appendChild(h("td", "tabular-nums text-muted", Analytics.formatDateBR(tx.date)));

      // Descrição + notas
      const descTd = document.createElement("td");
      descTd.appendChild(h("div", "tx-desc", tx.description));
      if (tx.notes) {
        descTd.appendChild(h("div", "tx-notes", tx.notes));
      }
      tr.appendChild(descTd);

      // Categoria badge
      const catTd = document.createElement("td");
      const badge = h("span", "category-badge", `${tx.categoryIcon} ${tx.categoryName}`);
      badge.style.backgroundColor = hexToRgba(tx.categoryColor, 0.14);
      badge.style.color = tx.categoryColor;
      badge.style.borderColor = hexToRgba(tx.categoryColor, 0.28);
      catTd.appendChild(badge);
      tr.appendChild(catTd);

      // Valor
      const amountClass = tx.type === "income" ? "text-income" : "text-expense";
      const prefix = tx.type === "income" ? "+ " : "− ";
      const amountTd = h(
        "td",
        `col-right tabular-nums ${amountClass}`,
        `${prefix}${Analytics.formatCurrency(tx.amount)}`
      );
      amountTd.style.fontWeight = "700";
      amountTd.style.whiteSpace = "nowrap";
      tr.appendChild(amountTd);

      // Ações
      const actionsTd = h("td", "col-right");
      const actionsWrap = h("div", "row-actions");

      const editBtn = h("button", "btn btn-ghost btn-icon-sm", "✏️");
      editBtn.type = "button";
      editBtn.title = "Editar transação";
      editBtn.setAttribute("aria-label", `Editar ${tx.description}`);
      editBtn.addEventListener("click", () => openTransactionModal(tx));

      const delBtn = h("button", "btn btn-ghost btn-icon-sm", "🗑️");
      delBtn.type = "button";
      delBtn.title = "Excluir transação";
      delBtn.setAttribute("aria-label", `Excluir ${tx.description}`);
      delBtn.addEventListener("click", () => {
        if (global.confirm(`Excluir a transação "${tx.description}"?`)) {
          try {
            Store.deleteTransaction(tx.id);
            showToast("Transação excluída.", "success");
          } catch (err) {
            showToast(err.message, "error");
          }
        }
      });

      actionsWrap.appendChild(editBtn);
      actionsWrap.appendChild(delBtn);
      actionsTd.appendChild(actionsWrap);
      tr.appendChild(actionsTd);

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    return table;
  }

  /* ==================== Renderização: Resumo & Visão Geral ==================== */
  function renderOverview(state, filteredTx) {
    const welcomeBanner = $("welcome-banner");
    if (welcomeBanner) {
      welcomeBanner.classList.toggle("hidden", state.transactions.length > 0);
    }

    const summary = Analytics.calculateSummary(filteredTx);

    const balanceEl = $("kpi-balance-value");
    if (balanceEl) {
      balanceEl.textContent = Analytics.formatCurrency(summary.balance);
      balanceEl.classList.toggle("text-income", summary.balance > 0);
      balanceEl.classList.toggle("text-expense", summary.balance < 0);
    }
    const balanceMeta = $("kpi-balance-meta");
    if (balanceMeta) {
      balanceMeta.textContent = `${summary.count} ${summary.count === 1 ? "lançamento" : "lançamentos"} no filtro`;
    }

    const incomeEl = $("kpi-income-value");
    if (incomeEl) {
      incomeEl.textContent = Analytics.formatCurrency(summary.income);
    }
    const incomeMeta = $("kpi-income-meta");
    if (incomeMeta) {
      const incCount = filteredTx.filter((t) => t.type === "income").length;
      incomeMeta.textContent = `${incCount} ${incCount === 1 ? "entrada" : "entradas"}`;
    }

    const expenseEl = $("kpi-expense-value");
    if (expenseEl) {
      expenseEl.textContent = Analytics.formatCurrency(summary.expense);
    }
    const expenseMeta = $("kpi-expense-meta");
    if (expenseMeta) {
      expenseMeta.textContent =
        summary.expenseCount > 0
          ? `Média ${Analytics.formatCurrency(summary.avgExpense)} por saída`
          : "0 saídas no período";
    }

    const savingsEl = $("kpi-savings-value");
    if (savingsEl) {
      savingsEl.textContent = Analytics.formatPercent(summary.savingsRate);
      savingsEl.classList.toggle("text-income", summary.savingsRate >= 20);
      savingsEl.classList.toggle("text-warning", summary.savingsRate >= 0 && summary.savingsRate < 20 && summary.income > 0);
      savingsEl.classList.toggle("text-expense", summary.savingsRate < 0);
    }
    const savingsMeta = $("kpi-savings-meta");
    if (savingsMeta) {
      if (summary.income <= 0) {
        savingsMeta.textContent = "Sem receitas para calcular";
      } else if (summary.savingsRate >= 20) {
        savingsMeta.textContent = "Excelente ritmo de economia";
      } else if (summary.savingsRate >= 0) {
        savingsMeta.textContent = "Meta sugerida: acima de 20%";
      } else {
        savingsMeta.textContent = "Despesas acima das receitas";
      }
    }

    // Gráfico de Barras — Fluxo de Caixa Mensal
    const cashflowSeries = Analytics.buildMonthlyCashFlow(
      state.transactions,
      uiState.cashflowRange,
      uiState.month
    );
    Charts.renderCashFlowBarChart($("cashflow-chart-container"), cashflowSeries);

    // Gráfico Donut — Despesas por Categoria
    const expenseBreakdown = Analytics.groupExpensesByCategory(filteredTx, state.categories);
    Charts.renderDonutChart($("donut-chart-container"), expenseBreakdown, {
      onSelectCategory: (catId) => {
        uiState.categoryId = uiState.categoryId === catId ? "all" : catId;
        syncFilterControls();
        renderAll();
        if (uiState.categoryId !== "all") {
          const cat = Store.getCategoryById(catId);
          showToast(`Filtrando categoria: ${cat ? cat.name : ""}`, "info");
        }
      }
    });

    // Resumo de Orçamentos do mês selecionado
    const budgetSub = $("overview-budgets-subtitle");
    if (budgetSub) {
      budgetSub.textContent = `${Analytics.formatMonthLabel(uiState.month)} • alertas em ≥ 80%`;
    }
    const budgetUsage = Analytics.calculateBudgetUsage(
      state.budgets,
      state.transactions,
      state.categories,
      uiState.month
    );
    const overviewBudgetsList = $("overview-budgets-list");
    clearEl(overviewBudgetsList);
    if (budgetUsage.length === 0) {
      overviewBudgetsList.appendChild(
        h("p", "text-muted", "Nenhum orçamento definido para este mês. Clique em \"Ver todos\" para configurar.")
      );
    } else {
      budgetUsage.slice(0, 4).forEach((item) => {
        const row = h("div", "");
        const head = h("div", "progress-head");
        head.appendChild(h("span", "", `${item.categoryIcon} ${item.categoryName}`));
        head.appendChild(h("span", `status-pill status-${item.status}`, `${Analytics.formatPercent(item.percentage, 0)} • ${item.statusLabel}`));
        const track = h("div", "progress-track");
        track.style.marginTop = "0.35rem";
        const fill = h("div", `progress-fill is-${item.status}`);
        fill.style.width = `${item.barPercentage}%`;
        track.appendChild(fill);
        const meta = h("div", "progress-meta");
        meta.style.marginTop = "0.2rem";
        meta.appendChild(h("span", "", `${Analytics.formatCurrency(item.spent)} de ${Analytics.formatCurrency(item.limit)}`));
        row.appendChild(head);
        row.appendChild(track);
        row.appendChild(meta);
        overviewBudgetsList.appendChild(row);
      });
    }

    // Resumo de Metas
    const overviewGoalsList = $("overview-goals-list");
    clearEl(overviewGoalsList);
    if (state.goals.length === 0) {
      overviewGoalsList.appendChild(
        h("p", "text-muted", "Nenhuma meta cadastrada ainda. Crie sua primeira meta na aba Metas.")
      );
    } else {
      state.goals.slice(0, 3).forEach((goal) => {
        const prog = Analytics.calculateGoalProgress(goal);
        const row = h("div", "");
        const head = h("div", "progress-head");
        head.appendChild(h("span", "", `${goal.icon} ${goal.name}`));
        head.appendChild(h("span", `status-pill status-${prog.status}`, Analytics.formatPercent(prog.percentage, 0)));
        const track = h("div", "progress-track");
        track.style.marginTop = "0.35rem";
        const fill = h("div", "progress-fill");
        fill.style.width = `${prog.barPercentage}%`;
        fill.style.backgroundColor = goal.color || "#0ea5e9";
        track.appendChild(fill);
        const meta = h("div", "progress-meta");
        meta.style.marginTop = "0.2rem";
        meta.appendChild(h("span", "", `${Analytics.formatCurrency(prog.currentAmount)} / ${Analytics.formatCurrency(prog.targetAmount)}`));
        row.appendChild(head);
        row.appendChild(track);
        row.appendChild(meta);
        overviewGoalsList.appendChild(row);
      });
    }

    // Últimas transações filtradas
    const recentContainer = $("overview-recent-tx-container");
    clearEl(recentContainer);
    recentContainer.appendChild(buildTransactionsTable(filteredTx.slice(0, 8), true));
  }

  /* ==================== Renderização: Aba Transações ==================== */
  function renderTransactionsTab(filteredTx) {
    const summary = Analytics.calculateSummary(filteredTx);
    const strip = $("tx-filtered-summary");
    if (strip) {
      clearEl(strip);
      const sCount = h("span", "", "Registros: ");
      sCount.appendChild(h("strong", "", String(summary.count)));
      const sInc = h("span", "", "Receitas: ");
      sInc.appendChild(h("strong", "text-income", Analytics.formatCurrency(summary.income)));
      const sExp = h("span", "", "Despesas: ");
      sExp.appendChild(h("strong", "text-expense", Analytics.formatCurrency(summary.expense)));
      const sBal = h("span", "", "Saldo filtrado: ");
      sBal.appendChild(
        h("strong", summary.balance >= 0 ? "text-income" : "text-expense", Analytics.formatCurrency(summary.balance))
      );
      strip.appendChild(sCount);
      strip.appendChild(sInc);
      strip.appendChild(sExp);
      strip.appendChild(sBal);
    }

    const container = $("transactions-table-container");
    clearEl(container);
    container.appendChild(buildTransactionsTable(filteredTx, true));
  }

  /* ==================== Renderização: Orçamentos ==================== */
  function renderBudgetsTab(state) {
    const usage = Analytics.calculateBudgetUsage(
      state.budgets,
      state.transactions,
      state.categories,
      uiState.budgetMonth
    );

    const alertCount = usage.filter((u) => u.status === "alerta" || u.status === "estourado").length;
    const navBadge = $("nav-budget-alert-badge");
    if (navBadge) {
      navBadge.textContent = String(alertCount);
      navBadge.classList.toggle("hidden", alertCount === 0);
    }

    const strip = $("budgets-summary-strip");
    if (strip) {
      clearEl(strip);
      const totalLimit = usage.reduce((sum, u) => sum + u.limit, 0);
      const totalSpent = usage.reduce((sum, u) => sum + u.spent, 0);
      const exceeded = usage.filter((u) => u.status === "estourado").length;
      const warnings = usage.filter((u) => u.status === "alerta").length;

      const sMonth = h("span", "", "Mês: ");
      sMonth.appendChild(h("strong", "", Analytics.formatMonthLabel(uiState.budgetMonth)));
      const sTotal = h("span", "", "Total orçado: ");
      sTotal.appendChild(h("strong", "", Analytics.formatCurrency(totalLimit)));
      const sSpent = h("span", "", "Gasto nas categorias: ");
      sSpent.appendChild(h("strong", "", Analytics.formatCurrency(totalSpent)));
      const sAlerts = h("span", "", "Alertas: ");
      sAlerts.appendChild(
        h(
          "strong",
          exceeded > 0 ? "text-expense" : warnings > 0 ? "text-warning" : "text-income",
          `${exceeded} estourado(s), ${warnings} em atenção`
        )
      );
      strip.appendChild(sMonth);
      strip.appendChild(sTotal);
      strip.appendChild(sSpent);
      strip.appendChild(sAlerts);
    }

    const grid = $("budgets-grid");
    clearEl(grid);
    if (usage.length === 0) {
      const card = h("div", "card empty-state");
      card.style.gridColumn = "1 / -1";
      card.appendChild(h("div", "empty-state-icon", "📉"));
      card.appendChild(h("h3", "", `Nenhum orçamento definido para ${Analytics.formatMonthLabel(uiState.budgetMonth)}`));
      card.appendChild(h("p", "", "Crie limites mensais por categoria para receber alertas ao atingir 80% ou 100%."));
      const btn = h("button", "btn btn-primary btn-sm", "➕ Criar Orçamento");
      btn.type = "button";
      btn.addEventListener("click", () => openBudgetModal());
      card.appendChild(btn);
      grid.appendChild(card);
      return;
    }

    usage.forEach((item) => {
      const card = h("article", `budget-card is-${item.status}`);
      const head = h("div", "progress-head");
      const titleWrap = h("div", "progress-title-wrap");
      titleWrap.appendChild(h("span", "progress-icon", item.categoryIcon));
      titleWrap.appendChild(h("h3", "progress-title", item.categoryName));
      head.appendChild(titleWrap);
      head.appendChild(h("span", `status-pill status-${item.status}`, item.statusLabel));
      card.appendChild(head);

      const track = h("div", "progress-track");
      const fill = h("div", `progress-fill is-${item.status}`);
      fill.style.width = `${item.barPercentage}%`;
      track.appendChild(fill);
      card.appendChild(track);

      const meta = h("div", "progress-meta");
      const left = h("span", "", "Gasto: ");
      left.appendChild(h("strong", "", Analytics.formatCurrency(item.spent)));
      left.appendChild(document.createTextNode(` / ${Analytics.formatCurrency(item.limit)}`));
      const right = h("strong", item.status === "estourado" ? "text-expense" : item.status === "alerta" ? "text-warning" : "text-income", Analytics.formatPercent(item.percentage));
      meta.appendChild(left);
      meta.appendChild(right);
      card.appendChild(meta);

      const footer = h("div", "goal-actions");
      const remText = item.remaining >= 0
        ? `Restam ${Analytics.formatCurrency(item.remaining)}`
        : `Excedido em ${Analytics.formatCurrency(Math.abs(item.remaining))}`;
      footer.appendChild(h("span", `text-muted ${item.remaining < 0 ? "text-expense" : ""}`, remText));

      const btns = h("div", "row-actions");
      const editBtn = h("button", "btn btn-secondary btn-sm", "✏️ Editar");
      editBtn.type = "button";
      editBtn.addEventListener("click", () => openBudgetModal(item));
      const delBtn = h("button", "btn btn-ghost btn-icon-sm", "🗑️");
      delBtn.type = "button";
      delBtn.title = "Excluir orçamento";
      delBtn.addEventListener("click", () => {
        if (global.confirm(`Remover orçamento de "${item.categoryName}"?`)) {
          Store.deleteBudget(item.id);
          showToast("Orçamento removido.", "success");
        }
      });
      btns.appendChild(editBtn);
      btns.appendChild(delBtn);
      footer.appendChild(btns);
      card.appendChild(footer);

      grid.appendChild(card);
    });
  }

  /* ==================== Renderização: Metas ==================== */
  function renderGoalsTab(state) {
    const strip = $("goals-summary-strip");
    if (strip) {
      clearEl(strip);
      const totalTarget = state.goals.reduce((s, g) => s + g.targetAmount, 0);
      const totalSaved = state.goals.reduce((s, g) => s + g.currentAmount, 0);
      const completed = state.goals.filter((g) => g.currentAmount >= g.targetAmount).length;
      const overallPct = totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0;

      const s1 = h("span", "", "Metas ativas: ");
      s1.appendChild(h("strong", "", String(state.goals.length)));
      const s2 = h("span", "", "Acumulado: ");
      s2.appendChild(h("strong", "text-income", Analytics.formatCurrency(totalSaved)));
      const s3 = h("span", "", "Alvo total: ");
      s3.appendChild(h("strong", "", Analytics.formatCurrency(totalTarget)));
      const s4 = h("span", "", "Progresso geral: ");
      s4.appendChild(h("strong", "", `${Analytics.formatPercent(overallPct)} (${completed} concluída(s))`));
      strip.appendChild(s1);
      strip.appendChild(s2);
      strip.appendChild(s3);
      strip.appendChild(s4);
    }

    const grid = $("goals-grid");
    clearEl(grid);
    if (state.goals.length === 0) {
      const card = h("div", "card empty-state");
      card.style.gridColumn = "1 / -1";
      card.appendChild(h("div", "empty-state-icon", "🎯"));
      card.appendChild(h("h3", "", "Nenhuma meta financeira cadastrada"));
      card.appendChild(h("p", "", "Defina objetivos como reserva de emergência, viagem ou compra planejada."));
      const btn = h("button", "btn btn-primary btn-sm", "➕ Criar Primeira Meta");
      btn.type = "button";
      btn.addEventListener("click", () => openGoalModal());
      card.appendChild(btn);
      grid.appendChild(card);
      return;
    }

    state.goals.forEach((goal) => {
      const prog = Analytics.calculateGoalProgress(goal);
      const card = h("article", "goal-card");

      const head = h("div", "progress-head");
      const titleWrap = h("div", "progress-title-wrap");
      titleWrap.appendChild(h("span", "progress-icon", goal.icon));
      titleWrap.appendChild(h("h3", "progress-title", goal.name));
      head.appendChild(titleWrap);
      head.appendChild(h("span", `status-pill status-${prog.status}`, prog.statusLabel));
      card.appendChild(head);

      const track = h("div", "progress-track");
      const fill = h("div", "progress-fill");
      fill.style.width = `${prog.barPercentage}%`;
      fill.style.backgroundColor = prog.status === "concluida" ? "#10b981" : goal.color;
      track.appendChild(fill);
      card.appendChild(track);

      const meta = h("div", "progress-meta");
      const vals = h("span", "", "");
      vals.appendChild(h("strong", "", Analytics.formatCurrency(prog.currentAmount)));
      vals.appendChild(document.createTextNode(` de ${Analytics.formatCurrency(prog.targetAmount)}`));
      meta.appendChild(vals);
      meta.appendChild(h("strong", "", Analytics.formatPercent(prog.percentage)));
      card.appendChild(meta);

      const details = h("div", "goal-contributions");
      const parts = [];
      if (prog.remaining > 0) {
        parts.push(`Faltam ${Analytics.formatCurrency(prog.remaining)}`);
      } else {
        parts.push("Meta atingida! Parabéns!");
      }
      if (goal.deadline) {
        parts.push(`Prazo: ${Analytics.formatDateBR(goal.deadline)}`);
      }
      if (prog.monthlySuggested) {
        parts.push(`Sugestão: ${Analytics.formatCurrency(prog.monthlySuggested)}/mês`);
      }
      details.textContent = parts.join(" • ");
      if (goal.contributions && goal.contributions.length > 0) {
        const last = goal.contributions[goal.contributions.length - 1];
        const lastEl = h(
          "div",
          "",
          `Último aporte: ${Analytics.formatCurrency(last.amount)} em ${Analytics.formatDateBR(last.date)}`
        );
        lastEl.style.marginTop = "0.25rem";
        details.appendChild(lastEl);
      }
      card.appendChild(details);

      const actions = h("div", "goal-actions");
      const contribBtn = h("button", "btn btn-primary btn-sm", "➕ Aportar");
      contribBtn.type = "button";
      contribBtn.addEventListener("click", () => openContributeModal(goal));

      const rightBtns = h("div", "row-actions");
      const editBtn = h("button", "btn btn-ghost btn-icon-sm", "✏️");
      editBtn.type = "button";
      editBtn.title = "Editar meta";
      editBtn.addEventListener("click", () => openGoalModal(goal));
      const delBtn = h("button", "btn btn-ghost btn-icon-sm", "🗑️");
      delBtn.type = "button";
      delBtn.title = "Excluir meta";
      delBtn.addEventListener("click", () => {
        if (global.confirm(`Excluir a meta "${goal.name}"?`)) {
          Store.deleteGoal(goal.id);
          showToast("Meta excluída.", "success");
        }
      });
      rightBtns.appendChild(editBtn);
      rightBtns.appendChild(delBtn);

      actions.appendChild(contribBtn);
      actions.appendChild(rightBtns);
      card.appendChild(actions);

      grid.appendChild(card);
    });
  }

  /* ==================== Renderização: Categorias ==================== */
  function renderCategoriesTab(state) {
    const counts = new Map();
    state.transactions.forEach((t) => {
      counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1);
    });

    function fillGrid(gridId, type) {
      const grid = $(gridId);
      clearEl(grid);
      const list = state.categories.filter((c) => c.type === type);
      list.forEach((cat) => {
        const card = h("article", "cat-card");
        const info = h("div", "cat-info");
        const bubble = h("div", "cat-icon-bubble", cat.icon);
        bubble.style.backgroundColor = hexToRgba(cat.color, 0.16);
        bubble.style.color = cat.color;
        info.appendChild(bubble);

        const text = h("div", "");
        text.appendChild(h("div", "cat-name", cat.name));
        const n = counts.get(cat.id) || 0;
        text.appendChild(h("div", "cat-count", `${n} ${n === 1 ? "transação" : "transações"}`));
        info.appendChild(text);

        const actions = h("div", "row-actions");
        const editBtn = h("button", "btn btn-ghost btn-icon-sm", "✏️");
        editBtn.type = "button";
        editBtn.title = "Editar categoria";
        editBtn.addEventListener("click", () => openCategoryModal(cat));
        actions.appendChild(editBtn);

        const isProtected = cat.id === "cat_outros_rec" || cat.id === "cat_outros_desp";
        if (!isProtected) {
          const delBtn = h("button", "btn btn-ghost btn-icon-sm", "🗑️");
          delBtn.type = "button";
          delBtn.title = "Excluir categoria";
          delBtn.addEventListener("click", () => {
            const msg = n > 0
              ? `Excluir "${cat.name}"? As ${n} transações vinculadas serão movidas para a categoria padrão.`
              : `Excluir a categoria "${cat.name}"?`;
            if (global.confirm(msg)) {
              try {
                Store.deleteCategory(cat.id);
                showToast("Categoria excluída.", "success");
              } catch (err) {
                showToast(err.message, "error");
              }
            }
          });
          actions.appendChild(delBtn);
        }

        card.appendChild(info);
        card.appendChild(actions);
        grid.appendChild(card);
      });
    }

    fillGrid("categories-expense-grid", "expense");
    fillGrid("categories-income-grid", "income");
  }

  /* ==================== Renderização: Estatísticas de Armazenamento ==================== */
  function renderDataStats(state) {
    const el = $("storage-stats");
    if (!el) {
      return;
    }
    clearEl(el);
    const bytes = new Blob([JSON.stringify(state)]).size;
    const kb = (bytes / 1024).toFixed(1).replace(".", ",");

    const items = [
      ["Transações", String(state.transactions.length)],
      ["Categorias", String(state.categories.length)],
      ["Orçamentos", String(state.budgets.length)],
      ["Metas", String(state.goals.length)],
      ["Uso localStorage", `${kb} KB`]
    ];
    items.forEach(([label, val]) => {
      const span = h("span", "", `${label}: `);
      span.appendChild(h("strong", "", val));
      el.appendChild(span);
    });
  }

  /* ==================== Render Principal ==================== */
  function renderAll() {
    const state = Store.getState();
    populateCategorySelects(state);
    syncFilterControls();
    const filteredTx = getFilteredAndSortedTransactions(state);

    // Atualiza badge de alerta de orçamento mesmo fora da aba Orçamentos
    const monthUsage = Analytics.calculateBudgetUsage(
      state.budgets,
      state.transactions,
      state.categories,
      uiState.budgetMonth
    );
    const alertCount = monthUsage.filter((u) => u.status === "alerta" || u.status === "estourado").length;
    const navBadge = $("nav-budget-alert-badge");
    if (navBadge) {
      navBadge.textContent = String(alertCount);
      navBadge.classList.toggle("hidden", alertCount === 0);
    }

    if (uiState.activeTab === "overview") {
      renderOverview(state, filteredTx);
    } else if (uiState.activeTab === "transactions") {
      renderTransactionsTab(filteredTx);
    } else if (uiState.activeTab === "budgets") {
      renderBudgetsTab(state);
    } else if (uiState.activeTab === "goals") {
      renderGoalsTab(state);
    } else if (uiState.activeTab === "categories") {
      renderCategoriesTab(state);
    } else if (uiState.activeTab === "data") {
      renderDataStats(state);
    }
  }

  /* ==================== Abertura de Modais ==================== */
  function setTransactionModalType(type, selectedCategoryId) {
    const normalized = type === "income" ? "income" : "expense";
    $("tx-type").value = normalized;
    $("tx-type-expense-btn").classList.toggle("is-active", normalized === "expense");
    $("tx-type-income-btn").classList.toggle("is-active", normalized === "income");

    const catSelect = $("tx-category");
    clearEl(catSelect);
    const categories = Store.getState().categories.filter((c) => c.type === normalized);
    categories.forEach((cat) => {
      const opt = h("option", "", `${cat.icon} ${cat.name}`);
      opt.value = cat.id;
      catSelect.appendChild(opt);
    });
    if (selectedCategoryId && categories.some((c) => c.id === selectedCategoryId)) {
      catSelect.value = selectedCategoryId;
    }
  }

  function openTransactionModal(tx) {
    const isEdit = Boolean(tx && tx.id);
    $("modal-tx-title").textContent = isEdit ? "Editar Transação" : "Nova Transação";
    $("tx-id").value = isEdit ? tx.id : "";
    $("tx-description").value = isEdit ? tx.description : "";
    $("tx-amount").value = isEdit ? tx.amount.toFixed(2).replace(".", ",") : "";
    $("tx-date").value = isEdit ? tx.date : Store.getTodayISO();
    $("tx-notes").value = isEdit ? tx.notes || "" : "";
    setTransactionModalType(isEdit ? tx.type : "expense", isEdit ? tx.categoryId : null);
    openModal("modal-transaction");
  }

  function openBudgetModal(existing) {
    populateCategorySelects(Store.getState());
    $("modal-budget-title").textContent = existing ? "Editar Orçamento Mensal" : "Novo Orçamento Mensal";
    $("budget-month").value = existing ? existing.month : uiState.budgetMonth;
    if (existing) {
      $("budget-category").value = existing.categoryId;
      $("budget-limit").value = existing.limit.toFixed(2).replace(".", ",");
    } else {
      $("budget-limit").value = "";
    }
    openModal("modal-budget");
  }

  function openGoalModal(goal) {
    const isEdit = Boolean(goal && goal.id);
    $("modal-goal-title").textContent = isEdit ? "Editar Meta Financeira" : "Nova Meta Financeira";
    $("goal-id").value = isEdit ? goal.id : "";
    $("goal-name").value = isEdit ? goal.name : "";
    $("goal-icon").value = isEdit ? goal.icon : "🎯";
    $("goal-target").value = isEdit ? goal.targetAmount.toFixed(2).replace(".", ",") : "";
    $("goal-current").value = isEdit ? goal.currentAmount.toFixed(2).replace(".", ",") : "";
    $("goal-deadline").value = isEdit ? goal.deadline || "" : "";
    $("goal-color").value = isEdit ? goal.color || "#0ea5e9" : "#0ea5e9";
    openModal("modal-goal");
  }

  function openContributeModal(goal) {
    $("contribute-goal-id").value = goal.id;
    $("contribute-goal-label").textContent = `${goal.icon} ${goal.name} — Atual: ${Analytics.formatCurrency(goal.currentAmount)} de ${Analytics.formatCurrency(goal.targetAmount)}`;
    $("contribute-amount").value = "";
    $("contribute-date").value = Store.getTodayISO();
    $("contribute-note").value = "";
    $("contribute-as-expense").checked = true;
    openModal("modal-goal-contribute");
  }

  function openCategoryModal(cat) {
    const isEdit = Boolean(cat && cat.id);
    $("modal-category-title").textContent = isEdit ? "Editar Categoria" : "Nova Categoria";
    $("cat-id").value = isEdit ? cat.id : "";
    $("cat-name").value = isEdit ? cat.name : "";
    $("cat-type").value = isEdit ? cat.type : "expense";
    $("cat-type").disabled = isEdit;
    $("cat-icon").value = isEdit ? cat.icon : "🏷️";
    $("cat-color").value = isEdit ? cat.color : "#6366f1";
    openModal("modal-category");
  }

  /* ==================== Download / Importação de Arquivos ==================== */
  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    global.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleExportJSON() {
    const json = Store.exportDataJSON();
    const dateTag = Store.getTodayISO();
    triggerDownload(`financas-backup-${dateTag}.json`, json, "application/json;charset=utf-8");
    showToast("Backup JSON exportado com sucesso!", "success");
  }

  function handleExportCSV() {
    const csv = "\uFEFF" + Store.exportTransactionsCSV();
    const dateTag = Store.getTodayISO();
    triggerDownload(`financas-transacoes-${dateTag}.csv`, csv, "text/csv;charset=utf-8");
    showToast("Arquivo CSV exportado com sucesso!", "success");
  }

  function readFileAsText(file, callback) {
    const reader = new FileReader();
    reader.onload = () => callback(String(reader.result || ""));
    reader.onerror = () => showToast("Não foi possível ler o arquivo selecionado.", "error");
    reader.readAsText(file, "UTF-8");
  }

  /* ==================== Registro do Service Worker & Status Offline ==================== */
  function updateNetworkStatus() {
    const dot = $("network-status-dot");
    const label = $("network-status-text");
    const isOnline = navigator.onLine !== false;
    if (dot) {
      dot.classList.toggle("is-offline", !isOnline);
    }
    if (label) {
      label.textContent = isOnline ? "Online • cache offline ativo" : "Modo offline (dados locais)";
    }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      return;
    }
    if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      return;
    }
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        }
      })
      .catch(() => {
        // Silencioso em ambientes que não suportam SW
      });
  }

  function handleLoadDemo() {
    const hasData = Store.getState().transactions.length > 0;
    if (hasData && !global.confirm("Carregar dados de demonstração substituirá os dados atuais. Deseja continuar?")) {
      return;
    }
    Store.loadDemoData();
    uiState.month = Store.getCurrentMonth();
    uiState.budgetMonth = Store.getCurrentMonth();
    uiState.period = "month";
    uiState.type = "all";
    uiState.categoryId = "all";
    uiState.search = "";
    syncFilterControls();
    showToast("Dados de demonstração carregados (6 meses, orçamentos e metas)!", "success");
  }

  /* ==================== Bind de Eventos ==================== */
  function bindEvents() {
    // Abas
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });
    document.querySelectorAll("[data-goto-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-goto-tab")));
    });

    // Botões de topo
    $("btn-theme-toggle").addEventListener("click", toggleTheme);
    $("btn-load-demo").addEventListener("click", handleLoadDemo);
    $("btn-banner-demo").addEventListener("click", handleLoadDemo);
    $("btn-data-load-demo").addEventListener("click", handleLoadDemo);
    $("btn-new-transaction").addEventListener("click", () => openTransactionModal());
    $("btn-banner-new-tx").addEventListener("click", () => openTransactionModal());
    $("btn-tx-tab-new").addEventListener("click", () => openTransactionModal());
    $("btn-new-budget").addEventListener("click", () => openBudgetModal());
    $("btn-new-goal").addEventListener("click", () => openGoalModal());
    $("btn-new-category").addEventListener("click", () => openCategoryModal());

    // Instalação PWA
    const installBtn = $("btn-install-pwa");
    global.addEventListener("beforeinstallprompt", (ev) => {
      ev.preventDefault();
      uiState.deferredInstallPrompt = ev;
      installBtn.classList.remove("hidden");
    });
    installBtn.addEventListener("click", () => {
      if (!uiState.deferredInstallPrompt) {
        return;
      }
      uiState.deferredInstallPrompt.prompt();
      uiState.deferredInstallPrompt.userChoice.finally(() => {
        uiState.deferredInstallPrompt = null;
        installBtn.classList.add("hidden");
      });
    });

    // Fechar modais
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
    });
    document.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (ev) => {
        if (ev.target === overlay) {
          overlay.classList.remove("is-open");
        }
      });
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        closeAllModals();
      }
    });

    // Toggle receita/despesa no modal de transação
    document.querySelectorAll("[data-tx-type]").forEach((btn) => {
      btn.addEventListener("click", () => setTransactionModalType(btn.getAttribute("data-tx-type")));
    });

    // Filtros sincronizados
    const bindFilter = (ids, key, eventName) => {
      ids.forEach((id) => {
        const el = $(id);
        if (!el) {
          return;
        }
        el.addEventListener(eventName || "change", () => {
          uiState[key] = el.value;
          if (key === "month" && el.value) {
            uiState.budgetMonth = el.value;
          }
          renderAll();
        });
      });
    };
    bindFilter(["filter-period", "tx-filter-period"], "period");
    bindFilter(["filter-month", "tx-filter-month"], "month");
    bindFilter(["filter-type", "tx-filter-type"], "type");
    bindFilter(["filter-category", "tx-filter-category"], "categoryId");
    bindFilter(["filter-search", "tx-filter-search"], "search", "input");

    $("tx-sort-order").addEventListener("change", (ev) => {
      uiState.sortOrder = ev.target.value;
      renderAll();
    });

    $("cashflow-range-select").addEventListener("change", (ev) => {
      uiState.cashflowRange = Number(ev.target.value) || 6;
      renderAll();
    });

    $("budget-view-month").addEventListener("change", (ev) => {
      if (ev.target.value) {
        uiState.budgetMonth = ev.target.value;
        renderAll();
      }
    });

    $("btn-reset-filters").addEventListener("click", () => {
      uiState.period = "month";
      uiState.month = Store.getCurrentMonth();
      uiState.type = "all";
      uiState.categoryId = "all";
      uiState.search = "";
      syncFilterControls();
      renderAll();
      showToast("Filtros restaurados.", "info");
    });

    // Formulário: Transação
    $("form-transaction").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const id = $("tx-id").value;
      const payload = {
        type: $("tx-type").value,
        description: $("tx-description").value,
        amount: $("tx-amount").value,
        date: $("tx-date").value,
        categoryId: $("tx-category").value,
        notes: $("tx-notes").value
      };
      try {
        if (id) {
          Store.updateTransaction(id, payload);
          showToast("Transação atualizada!", "success");
        } else {
          Store.addTransaction(payload);
          showToast("Transação registrada!", "success");
        }
        closeModal("modal-transaction");
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    // Formulário: Orçamento
    $("form-budget").addEventListener("submit", (ev) => {
      ev.preventDefault();
      try {
        Store.setBudget({
          month: $("budget-month").value,
          categoryId: $("budget-category").value,
          limit: $("budget-limit").value
        });
        uiState.budgetMonth = $("budget-month").value;
        closeModal("modal-budget");
        showToast("Orçamento mensal salvo!", "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    // Formulário: Meta
    $("form-goal").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const id = $("goal-id").value;
      const payload = {
        name: $("goal-name").value,
        icon: $("goal-icon").value || "🎯",
        targetAmount: $("goal-target").value,
        currentAmount: $("goal-current").value || "0",
        deadline: $("goal-deadline").value,
        color: $("goal-color").value
      };
      try {
        if (id) {
          Store.updateGoal(id, payload);
          showToast("Meta atualizada!", "success");
        } else {
          Store.addGoal(payload);
          showToast("Meta criada com sucesso!", "success");
        }
        closeModal("modal-goal");
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    // Formulário: Aporte em Meta
    $("form-goal-contribute").addEventListener("submit", (ev) => {
      ev.preventDefault();
      try {
        Store.contributeGoal(
          $("contribute-goal-id").value,
          $("contribute-amount").value,
          $("contribute-date").value,
          $("contribute-note").value,
          $("contribute-as-expense").checked
        );
        closeModal("modal-goal-contribute");
        showToast("Aporte registrado na meta!", "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    // Formulário: Categoria
    $("form-category").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const id = $("cat-id").value;
      const payload = {
        name: $("cat-name").value,
        type: $("cat-type").value,
        icon: $("cat-icon").value || "🏷️",
        color: $("cat-color").value
      };
      try {
        if (id) {
          Store.updateCategory(id, payload);
          showToast("Categoria atualizada!", "success");
        } else {
          Store.addCategory(payload);
          showToast("Categoria criada!", "success");
        }
        closeModal("modal-category");
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    // Export / Import JSON e CSV
    $("btn-export-json").addEventListener("click", handleExportJSON);
    $("btn-export-csv").addEventListener("click", handleExportCSV);
    $("btn-export-csv-quick").addEventListener("click", handleExportCSV);

    $("input-import-json").addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) {
        return;
      }
      const mode = $("chk-json-merge").checked ? "merge" : "replace";
      readFileAsText(file, (content) => {
        try {
          const result = Store.importDataJSON(content, mode);
          showToast(
            `JSON importado (${mode === "merge" ? "mesclado" : "substituído"}): ${result.transactions} transações, ${result.goals} metas.`,
            "success"
          );
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          ev.target.value = "";
        }
      });
    });

    $("input-import-csv").addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) {
        return;
      }
      readFileAsText(file, (content) => {
        try {
          const result = Store.importTransactionsCSV(content);
          if (result.imported === 0) {
            showToast(
              `Nenhuma linha importada. ${result.errors[0] || "Verifique o formato do CSV."}`,
              "warning"
            );
          } else {
            const msg = result.skipped > 0
              ? `${result.imported} importadas (${result.skipped} ignoradas).`
              : `${result.imported} transações importadas do CSV!`;
            showToast(msg, result.skipped > 0 ? "warning" : "success");
          }
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          ev.target.value = "";
        }
      });
    });

    // Limpar tudo
    $("btn-clear-all-data").addEventListener("click", () => {
      if (global.confirm("Tem certeza que deseja apagar TODOS os dados locais? Esta ação não pode ser desfeita.")) {
        Store.clearAllData();
        showToast("Todos os dados locais foram apagados.", "info");
      }
    });

    // Conectividade
    global.addEventListener("online", updateNetworkStatus);
    global.addEventListener("offline", updateNetworkStatus);
  }

  /* ==================== Inicialização ==================== */
  function init() {
    applyTheme(Store.getTheme());
    bindEvents();
    Store.subscribe(() => renderAll());
    updateNetworkStatus();
    registerServiceWorker();
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
