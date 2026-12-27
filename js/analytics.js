(function (global) {
  "use strict";

  const MONTH_NAMES_SHORT = [
    "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
    "Jul", "Ago", "Set", "Out", "Nov", "Dez"
  ];

  const MONTH_NAMES_LONG = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];

  const brlFormatter = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function formatCurrency(value) {
    const num = Number(value) || 0;
    return brlFormatter.format(num);
  }

  function formatCurrencyCompact(value) {
    const num = Number(value) || 0;
    const abs = Math.abs(num);
    const sign = num < 0 ? "-" : "";
    if (abs >= 1000000) {
      return `${sign}R$ ${(abs / 1000000).toFixed(1).replace(".", ",")} mi`;
    }
    if (abs >= 1000) {
      const k = abs / 1000;
      const formatted = k >= 10 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, "").replace(".", ",");
      return `${sign}R$ ${formatted} mil`;
    }
    return `${sign}R$ ${Math.round(abs)}`;
  }

  function formatPercent(value, decimals) {
    const num = Number(value) || 0;
    const places = typeof decimals === "number" ? decimals : 1;
    return `${num.toFixed(places).replace(".", ",")}%`;
  }

  function formatDateBR(isoDate) {
    if (!isoDate || typeof isoDate !== "string") {
      return "—";
    }
    const parts = isoDate.split("-");
    if (parts.length !== 3) {
      return isoDate;
    }
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function formatMonthLabel(monthKey, shortFormat) {
    if (!monthKey || typeof monthKey !== "string") {
      return "—";
    }
    const parts = monthKey.split("-").map(Number);
    if (parts.length !== 2 || parts[1] < 1 || parts[1] > 12) {
      return monthKey;
    }
    const monthName = shortFormat
      ? MONTH_NAMES_SHORT[parts[1] - 1]
      : MONTH_NAMES_LONG[parts[1] - 1];
    return shortFormat ? `${monthName}/${String(parts[0]).slice(-2)}` : `${monthName} de ${parts[0]}`;
  }

  function shiftMonth(monthKey, delta) {
    const parts = String(monthKey).split("-").map(Number);
    const dt = new Date(parts[0], parts[1] - 1 + delta, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  }

  function getRangeMonths(period, selectedMonth) {
    const anchor = selectedMonth || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
    if (period === "month") {
      return { start: anchor, end: anchor };
    }
    if (period === "last3") {
      return { start: shiftMonth(anchor, -2), end: anchor };
    }
    if (period === "last6") {
      return { start: shiftMonth(anchor, -5), end: anchor };
    }
    if (period === "year") {
      const year = anchor.slice(0, 4);
      return { start: `${year}-01`, end: `${year}-12` };
    }
    return null;
  }

  function filterTransactions(transactions, filters) {
    const list = Array.isArray(transactions) ? transactions : [];
    const opts = filters || {};
    const period = opts.period || "month";
    const range = period !== "all" ? getRangeMonths(period, opts.month) : null;
    const typeFilter = opts.type && opts.type !== "all" ? opts.type : null;
    const categoryFilter = opts.categoryId && opts.categoryId !== "all" ? opts.categoryId : null;
    const search = String(opts.search || "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    return list.filter((tx) => {
      if (range) {
        const txMonth = String(tx.date || "").slice(0, 7);
        if (txMonth < range.start || txMonth > range.end) {
          return false;
        }
      }
      if (typeFilter && tx.type !== typeFilter) {
        return false;
      }
      if (categoryFilter && tx.categoryId !== categoryFilter) {
        return false;
      }
      if (search) {
        const haystack = `${tx.description || ""} ${tx.notes || ""} ${tx.categoryName || ""}`
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        if (!haystack.includes(search)) {
          return false;
        }
      }
      return true;
    });
  }

  function calculateSummary(transactions) {
    const list = Array.isArray(transactions) ? transactions : [];
    let income = 0;
    let expense = 0;
    let expenseCount = 0;

    list.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        income += amt;
      } else if (tx.type === "expense") {
        expense += amt;
        expenseCount += 1;
      }
    });

    const balance = income - expense;
    const savingsRate = income > 0 ? ((balance / income) * 100) : (expense > 0 ? -100 : 0);
    const avgExpense = expenseCount > 0 ? expense / expenseCount : 0;

    return {
      income: Math.round((income + Number.EPSILON) * 100) / 100,
      expense: Math.round((expense + Number.EPSILON) * 100) / 100,
      balance: Math.round((balance + Number.EPSILON) * 100) / 100,
      savingsRate: Math.round((savingsRate + Number.EPSILON) * 10) / 10,
      count: list.length,
      expenseCount: expenseCount,
      avgExpense: Math.round((avgExpense + Number.EPSILON) * 100) / 100
    };
  }

  function groupExpensesByCategory(transactions, categories) {
    const list = Array.isArray(transactions) ? transactions : [];
    const catMap = new Map();
    (Array.isArray(categories) ? categories : []).forEach((c) => {
      catMap.set(c.id, c);
    });

    const totals = new Map();
    let grandTotal = 0;

    list.forEach((tx) => {
      if (tx.type !== "expense") {
        return;
      }
      const amt = Number(tx.amount) || 0;
      if (amt <= 0) {
        return;
      }
      grandTotal += amt;
      const entry = totals.get(tx.categoryId) || { amount: 0, count: 0 };
      entry.amount += amt;
      entry.count += 1;
      totals.set(tx.categoryId, entry);
    });

    const result = [];
    totals.forEach((entry, categoryId) => {
      const cat = catMap.get(categoryId) || {
        id: categoryId,
        name: "Outros",
        color: "#64748b",
        icon: "📦"
      };
      const roundedAmount = Math.round((entry.amount + Number.EPSILON) * 100) / 100;
      const percentage = grandTotal > 0 ? (roundedAmount / grandTotal) * 100 : 0;
      result.push({
        categoryId: categoryId,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        amount: roundedAmount,
        count: entry.count,
        percentage: Math.round((percentage + Number.EPSILON) * 10) / 10
      });
    });

    return result.sort((a, b) => b.amount - a.amount);
  }

  function buildMonthlyCashFlow(transactions, monthsCount, endMonth) {
    const count = Math.max(1, Number(monthsCount) || 6);
    const anchor = endMonth || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
    const list = Array.isArray(transactions) ? transactions : [];

    const buckets = new Map();
    const order = [];
    for (let i = count - 1; i >= 0; i -= 1) {
      const monthKey = shiftMonth(anchor, -i);
      order.push(monthKey);
      buckets.set(monthKey, {
        month: monthKey,
        label: formatMonthLabel(monthKey, false),
        shortLabel: formatMonthLabel(monthKey, true),
        income: 0,
        expense: 0,
        balance: 0,
        savingsRate: 0
      });
    }

    list.forEach((tx) => {
      const monthKey = String(tx.date || "").slice(0, 7);
      const bucket = buckets.get(monthKey);
      if (!bucket) {
        return;
      }
      const amt = Number(tx.amount) || 0;
      if (tx.type === "income") {
        bucket.income += amt;
      } else if (tx.type === "expense") {
        bucket.expense += amt;
      }
    });

    return order.map((monthKey) => {
      const b = buckets.get(monthKey);
      b.income = Math.round((b.income + Number.EPSILON) * 100) / 100;
      b.expense = Math.round((b.expense + Number.EPSILON) * 100) / 100;
      b.balance = Math.round(((b.income - b.expense) + Number.EPSILON) * 100) / 100;
      b.savingsRate = b.income > 0 ? Math.round(((b.balance / b.income) * 100) * 10) / 10 : 0;
      return b;
    });
  }

  function calculateBudgetUsage(budgets, transactions, categories, month) {
    const catMap = new Map();
    (Array.isArray(categories) ? categories : []).forEach((c) => {
      catMap.set(c.id, c);
    });

    const spentByCategory = new Map();
    (Array.isArray(transactions) ? transactions : []).forEach((tx) => {
      if (tx.type === "expense" && String(tx.date || "").slice(0, 7) === month) {
        const current = spentByCategory.get(tx.categoryId) || 0;
        spentByCategory.set(tx.categoryId, current + (Number(tx.amount) || 0));
      }
    });

    const monthBudgets = (Array.isArray(budgets) ? budgets : []).filter((b) => b.month === month);

    const items = monthBudgets.map((budget) => {
      const cat = catMap.get(budget.categoryId) || {
        id: budget.categoryId,
        name: "Categoria",
        color: "#64748b",
        icon: "🏷️"
      };
      const spent = Math.round(((spentByCategory.get(budget.categoryId) || 0) + Number.EPSILON) * 100) / 100;
      const limit = Number(budget.limit) || 0;
      const rawPct = limit > 0 ? (spent / limit) * 100 : 0;
      const percentage = Math.round((rawPct + Number.EPSILON) * 10) / 10;
      const remaining = Math.round(((limit - spent) + Number.EPSILON) * 100) / 100;

      let status = "ok";
      let statusLabel = "Dentro do limite";
      if (percentage >= 100) {
        status = "estourado";
        statusLabel = "Estourado";
      } else if (percentage >= 80) {
        status = "alerta";
        statusLabel = "Atenção";
      }

      return {
        id: budget.id,
        month: budget.month,
        categoryId: budget.categoryId,
        categoryName: cat.name,
        categoryColor: cat.color,
        categoryIcon: cat.icon,
        limit: limit,
        spent: spent,
        remaining: remaining,
        percentage: percentage,
        barPercentage: Math.min(100, Math.max(0, percentage)),
        status: status,
        statusLabel: statusLabel
      };
    });

    const statusWeight = { estourado: 0, alerta: 1, ok: 2 };
    return items.sort((a, b) => {
      const wDiff = statusWeight[a.status] - statusWeight[b.status];
      return wDiff !== 0 ? wDiff : b.percentage - a.percentage;
    });
  }

  function calculateGoalProgress(goal) {
    const target = Number(goal.targetAmount) || 0;
    const current = Math.max(0, Number(goal.currentAmount) || 0);
    const remaining = Math.max(0, Math.round(((target - current) + Number.EPSILON) * 100) / 100);
    const rawPct = target > 0 ? (current / target) * 100 : 0;
    const percentage = Math.round((rawPct + Number.EPSILON) * 10) / 10;

    let daysRemaining = null;
    let monthlySuggested = null;
    let status = percentage >= 100 ? "concluida" : "em_andamento";

    if (goal.deadline && /^\d{4}-\d{2}-\d{2}$/.test(goal.deadline)) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const [y, m, d] = goal.deadline.split("-").map(Number);
      const targetDate = new Date(y, m - 1, d);
      daysRemaining = Math.ceil((targetDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (percentage < 100) {
        if (daysRemaining < 0) {
          status = "atrasada";
        } else {
          const monthsLeft = Math.max(1, daysRemaining / 30);
          monthlySuggested = Math.round(((remaining / monthsLeft) + Number.EPSILON) * 100) / 100;
        }
      }
    }

    return {
      targetAmount: target,
      currentAmount: current,
      remaining: remaining,
      percentage: percentage,
      barPercentage: Math.min(100, Math.max(0, percentage)),
      daysRemaining: daysRemaining,
      monthlySuggested: monthlySuggested,
      status: status,
      statusLabel:
        status === "concluida"
          ? "Concluída"
          : status === "atrasada"
            ? "Prazo vencido"
            : "Em andamento"
    };
  }

  function getAvailableMonths(transactions, budgets) {
    const set = new Set();
    const now = new Date();
    set.add(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);

    (Array.isArray(transactions) ? transactions : []).forEach((t) => {
      if (t.date && t.date.length >= 7) {
        set.add(t.date.slice(0, 7));
      }
    });
    (Array.isArray(budgets) ? budgets : []).forEach((b) => {
      if (b.month && b.month.length === 7) {
        set.add(b.month);
      }
    });

    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }

  global.FinancasAnalytics = {
    formatCurrency: formatCurrency,
    formatCurrencyCompact: formatCurrencyCompact,
    formatPercent: formatPercent,
    formatDateBR: formatDateBR,
    formatMonthLabel: formatMonthLabel,
    filterTransactions: filterTransactions,
    calculateSummary: calculateSummary,
    groupExpensesByCategory: groupExpensesByCategory,
    buildMonthlyCashFlow: buildMonthlyCashFlow,
    calculateBudgetUsage: calculateBudgetUsage,
    calculateGoalProgress: calculateGoalProgress,
    getAvailableMonths: getAvailableMonths
  };
})(window);
