(function (global) {
  "use strict";

  const STORAGE_KEY = "financas_pessoais_pwa_state_v1";
  const THEME_STORAGE_KEY = "financas_pessoais_pwa_theme";
  const SCHEMA_VERSION = 1;

  const DEFAULT_CATEGORIES = [
    { id: "cat_salario", name: "Salário", type: "income", color: "#1B4332", icon: "SL" },
    { id: "cat_freelance", name: "Freelance", type: "income", color: "#2D6A4F", icon: "FR" },
    { id: "cat_investimentos", name: "Rendimentos", type: "income", color: "#3B5998", icon: "RD" },
    { id: "cat_outros_rec", name: "Outras Receitas", type: "income", color: "#5C6B73", icon: "OR" },
    { id: "cat_moradia", name: "Moradia", type: "expense", color: "#7F4F24", icon: "MR" },
    { id: "cat_alimentacao", name: "Alimentação", type: "expense", color: "#9B2226", icon: "AL" },
    { id: "cat_transporte", name: "Transporte", type: "expense", color: "#8B5E1A", icon: "TP" },
    { id: "cat_saude", name: "Saúde", type: "expense", color: "#6D3B47", icon: "SD" },
    { id: "cat_educacao", name: "Educação", type: "expense", color: "#2B4C7E", icon: "ED" },
    { id: "cat_lazer", name: "Lazer", type: "expense", color: "#5F4B66", icon: "LZ" },
    { id: "cat_contas", name: "Contas e Serviços", type: "expense", color: "#3A5A5E", icon: "CS" },
    { id: "cat_metas", name: "Metas e Reservas", type: "expense", color: "#1B4332", icon: "MT" },
    { id: "cat_outros_desp", name: "Outras Despesas", type: "expense", color: "#5C6360", icon: "OD" }
  ];

  const CATEGORY_COLORS = [
    "#1B4332", "#2D6A4F", "#3A5A5E", "#2B4C7E", "#3B5998",
    "#5F4B66", "#6D3B47", "#9B2226", "#7F4F24", "#8B5E1A",
    "#4A5D23", "#5C6360", "#4A4E69", "#6C584C"
  ];

  const listeners = new Set();

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 9);
    const ts = Date.now().toString(36);
    return `${prefix || "id"}_${ts}_${rand}`;
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function getTodayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function getCurrentMonth() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  }

  function offsetMonth(monthKey, delta) {
    const parts = String(monthKey).split("-").map(Number);
    const base = new Date(parts[0], parts[1] - 1 + delta, 1);
    return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}`;
  }

  function makeDateInMonth(monthKey, day) {
    const parts = String(monthKey).split("-").map(Number);
    const maxDay = new Date(parts[0], parts[1], 0).getDate();
    const safeDay = Math.max(1, Math.min(day, maxDay));
    return `${parts[0]}-${pad2(parts[1])}-${pad2(safeDay)}`;
  }

  function isValidISODate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const [y, m, d] = value.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function isValidMonthKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) {
      return false;
    }
    const m = Number(value.split("-")[1]);
    return m >= 1 && m <= 12;
  }

  function roundCurrency(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  function parseMonetaryInput(raw) {
    if (typeof raw === "number") {
      return Number.isFinite(raw) ? roundCurrency(raw) : NaN;
    }
    if (typeof raw !== "string") {
      return NaN;
    }
    let cleaned = raw.trim().replace(/\s+/g, "").replace(/^R\$/i, "");
    if (!cleaned) {
      return NaN;
    }
    const hasComma = cleaned.includes(",");
    const hasDot = cleaned.includes(".");
    if (hasComma && hasDot) {
      if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
        cleaned = cleaned.replace(/\./g, "").replace(",", ".");
      } else {
        cleaned = cleaned.replace(/,/g, "");
      }
    } else if (hasComma) {
      cleaned = cleaned.replace(",", ".");
    }
    const num = Number(cleaned);
    return Number.isFinite(num) ? roundCurrency(num) : NaN;
  }

  function safeStorageGet(key) {
    try {
      return global.localStorage ? global.localStorage.getItem(key) : null;
    } catch (_err) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, value);
        return true;
      }
    } catch (_err) {
      return false;
    }
    return false;
  }

  function createEmptyState() {
    const savedTheme = safeStorageGet(THEME_STORAGE_KEY);
    const prefersDark =
      typeof global.matchMedia === "function" &&
      global.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = savedTheme === "light" || savedTheme === "dark"
      ? savedTheme
      : prefersDark
        ? "dark"
        : "light";

    return {
      schemaVersion: SCHEMA_VERSION,
      categories: clone(DEFAULT_CATEGORIES),
      transactions: [],
      budgets: [],
      goals: [],
      settings: {
        theme: theme,
        currency: "BRL",
        updatedAt: new Date().toISOString()
      }
    };
  }

  function sanitizeCategory(raw) {
    if (!raw || typeof raw !== "object") {
      return null;
    }
    const name = String(raw.name || "").trim();
    const type = raw.type === "income" || raw.type === "expense" ? raw.type : null;
    if (!name || !type) {
      return null;
    }
    const color = /^#[0-9a-fA-F]{6}$/.test(String(raw.color || ""))
      ? String(raw.color)
      : CATEGORY_COLORS[0];
    const icon = String(raw.icon || "CT").trim().slice(0, 4) || "CT";
    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId("cat"),
      name: name.slice(0, 48),
      type: type,
      color: color,
      icon: icon
    };
  }

  function sanitizeTransaction(raw, validCategoryIds) {
    if (!raw || typeof raw !== "object") {
      return null;
    }
    const type = raw.type === "income" || raw.type === "expense" ? raw.type : null;
    const amount = roundCurrency(Number(raw.amount));
    const description = String(raw.description || "").trim();
    const date = String(raw.date || "").trim();

    if (!type || !Number.isFinite(amount) || amount <= 0 || !description || !isValidISODate(date)) {
      return null;
    }

    let categoryId = String(raw.categoryId || "").trim();
    if (!validCategoryIds.has(categoryId)) {
      categoryId = type === "income" ? "cat_outros_rec" : "cat_outros_desp";
    }

    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId("tx"),
      type: type,
      amount: amount,
      description: description.slice(0, 120),
      categoryId: categoryId,
      date: date,
      notes: String(raw.notes || "").trim().slice(0, 280),
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString()
    };
  }

  function sanitizeBudget(raw, validCategoryIds) {
    if (!raw || typeof raw !== "object") {
      return null;
    }
    const month = String(raw.month || "").trim();
    const categoryId = String(raw.categoryId || "").trim();
    const limit = roundCurrency(Number(raw.limit));
    if (!isValidMonthKey(month) || !validCategoryIds.has(categoryId) || !Number.isFinite(limit) || limit <= 0) {
      return null;
    }
    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId("bdg"),
      month: month,
      categoryId: categoryId,
      limit: limit
    };
  }

  function sanitizeGoal(raw) {
    if (!raw || typeof raw !== "object") {
      return null;
    }
    const name = String(raw.name || "").trim();
    const targetAmount = roundCurrency(Number(raw.targetAmount));
    const currentAmount = roundCurrency(Math.max(0, Number(raw.currentAmount) || 0));
    if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
      return null;
    }
    const deadline = typeof raw.deadline === "string" && isValidISODate(raw.deadline)
      ? raw.deadline
      : "";
    const color = /^#[0-9a-fA-F]{6}$/.test(String(raw.color || ""))
      ? String(raw.color)
      : "#0ea5e9";
    const contributions = Array.isArray(raw.contributions)
      ? raw.contributions
          .filter((c) => c && isValidISODate(String(c.date || "")) && Number(c.amount) > 0)
          .map((c) => ({
            id: typeof c.id === "string" && c.id ? c.id : generateId("ctr"),
            date: String(c.date),
            amount: roundCurrency(Number(c.amount)),
            note: String(c.note || "").trim().slice(0, 120)
          }))
      : [];

    return {
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId("goal"),
      name: name.slice(0, 80),
      targetAmount: targetAmount,
      currentAmount: currentAmount,
      deadline: deadline,
      color: color,
      icon: String(raw.icon || "MT").trim().slice(0, 4) || "MT",
      contributions: contributions
    };
  }

  function normalizeState(raw) {
    const base = createEmptyState();
    if (!raw || typeof raw !== "object") {
      return base;
    }

    const categories = Array.isArray(raw.categories) && raw.categories.length > 0
      ? raw.categories.map(sanitizeCategory).filter(Boolean)
      : clone(DEFAULT_CATEGORIES);

    // Garantir categorias padrão de fallback para não perder referências
    const catIds = new Set(categories.map((c) => c.id));
    ["cat_outros_rec", "cat_outros_desp"].forEach((fallbackId) => {
      if (!catIds.has(fallbackId)) {
        const def = DEFAULT_CATEGORIES.find((c) => c.id === fallbackId);
        if (def) {
          categories.push(clone(def));
          catIds.add(def.id);
        }
      }
    });

    const transactions = Array.isArray(raw.transactions)
      ? raw.transactions.map((t) => sanitizeTransaction(t, catIds)).filter(Boolean)
      : [];

    const budgets = Array.isArray(raw.budgets)
      ? raw.budgets.map((b) => sanitizeBudget(b, catIds)).filter(Boolean)
      : [];

    const goals = Array.isArray(raw.goals)
      ? raw.goals.map(sanitizeGoal).filter(Boolean)
      : [];

    const theme = raw.settings && (raw.settings.theme === "light" || raw.settings.theme === "dark")
      ? raw.settings.theme
      : base.settings.theme;

    return {
      schemaVersion: SCHEMA_VERSION,
      categories: categories,
      transactions: transactions,
      budgets: budgets,
      goals: goals,
      settings: {
        theme: theme,
        currency: "BRL",
        updatedAt: raw.settings && typeof raw.settings.updatedAt === "string"
          ? raw.settings.updatedAt
          : new Date().toISOString()
      }
    };
  }

  function loadState() {
    const raw = safeStorageGet(STORAGE_KEY);
    if (!raw) {
      return createEmptyState();
    }
    try {
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch (_err) {
      return createEmptyState();
    }
  }

  let state = loadState();

  function persist() {
    state.settings.updatedAt = new Date().toISOString();
    safeStorageSet(STORAGE_KEY, JSON.stringify(state));
    safeStorageSet(THEME_STORAGE_KEY, state.settings.theme);
  }

  function notify() {
    const snapshot = getState();
    listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch (_err) {
        // Evita que um erro de listener interrompa os demais
      }
    });
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      return function () {};
    }
    listeners.add(listener);
    return function () {
      listeners.delete(listener);
    };
  }

  function getState() {
    return clone(state);
  }

  function getCategoryById(id) {
    return state.categories.find((c) => c.id === id) || null;
  }

  function getTheme() {
    return state.settings.theme;
  }

  function setTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    state.settings.theme = next;
    persist();
    notify();
    return next;
  }

  /* ==================== CRUD: Transações ==================== */
  function addTransaction(payload) {
    const catIds = new Set(state.categories.map((c) => c.id));
    const tx = sanitizeTransaction(
      {
        id: generateId("tx"),
        type: payload.type,
        amount: parseMonetaryInput(payload.amount),
        description: payload.description,
        categoryId: payload.categoryId,
        date: payload.date,
        notes: payload.notes,
        createdAt: new Date().toISOString()
      },
      catIds
    );
    if (!tx) {
      throw new Error("Dados da transação inválidos. Verifique descrição, valor positivo, tipo e data.");
    }
    state.transactions.push(tx);
    persist();
    notify();
    return clone(tx);
  }

  function updateTransaction(id, patch) {
    const index = state.transactions.findIndex((t) => t.id === id);
    if (index === -1) {
      throw new Error("Transação não encontrada.");
    }
    const existing = state.transactions[index];
    const catIds = new Set(state.categories.map((c) => c.id));
    const merged = sanitizeTransaction(
      {
        id: existing.id,
        type: patch.type !== undefined ? patch.type : existing.type,
        amount: patch.amount !== undefined ? parseMonetaryInput(patch.amount) : existing.amount,
        description: patch.description !== undefined ? patch.description : existing.description,
        categoryId: patch.categoryId !== undefined ? patch.categoryId : existing.categoryId,
        date: patch.date !== undefined ? patch.date : existing.date,
        notes: patch.notes !== undefined ? patch.notes : existing.notes,
        createdAt: existing.createdAt
      },
      catIds
    );
    if (!merged) {
      throw new Error("Não foi possível atualizar a transação. Verifique os campos informados.");
    }
    state.transactions[index] = merged;
    persist();
    notify();
    return clone(merged);
  }

  function deleteTransaction(id) {
    const prevLen = state.transactions.length;
    state.transactions = state.transactions.filter((t) => t.id !== id);
    if (state.transactions.length === prevLen) {
      throw new Error("Transação não encontrada.");
    }
    persist();
    notify();
    return true;
  }

  /* ==================== CRUD: Categorias ==================== */
  function addCategory(payload) {
    const name = String(payload.name || "").trim();
    const type = payload.type === "income" || payload.type === "expense" ? payload.type : null;
    if (!name || !type) {
      throw new Error("Informe nome e tipo (receita ou despesa) para a categoria.");
    }
    const duplicate = state.categories.some(
      (c) => c.type === type && c.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      throw new Error("Já existe uma categoria com esse nome para este tipo.");
    }
    const cat = sanitizeCategory({
      id: generateId("cat"),
      name: name,
      type: type,
      color: payload.color || CATEGORY_COLORS[state.categories.length % CATEGORY_COLORS.length],
      icon: payload.icon || "CT"
    });
    state.categories.push(cat);
    persist();
    notify();
    return clone(cat);
  }

  function updateCategory(id, patch) {
    const index = state.categories.findIndex((c) => c.id === id);
    if (index === -1) {
      throw new Error("Categoria não encontrada.");
    }
    const existing = state.categories[index];
    const nextName = patch.name !== undefined ? String(patch.name).trim() : existing.name;
    const nextType = patch.type === "income" || patch.type === "expense" ? patch.type : existing.type;
    if (!nextName) {
      throw new Error("O nome da categoria não pode ficar vazio.");
    }
    const duplicate = state.categories.some(
      (c) => c.id !== id && c.type === nextType && c.name.toLowerCase() === nextName.toLowerCase()
    );
    if (duplicate) {
      throw new Error("Já existe outra categoria com esse nome e tipo.");
    }
    const updated = sanitizeCategory({
      id: existing.id,
      name: nextName,
      type: nextType,
      color: patch.color !== undefined ? patch.color : existing.color,
      icon: patch.icon !== undefined ? patch.icon : existing.icon
    });
    state.categories[index] = updated;
    persist();
    notify();
    return clone(updated);
  }

  function deleteCategory(id) {
    if (id === "cat_outros_rec" || id === "cat_outros_desp") {
      throw new Error("As categorias padrão de segurança não podem ser excluídas.");
    }
    const target = getCategoryById(id);
    if (!target) {
      throw new Error("Categoria não encontrada.");
    }
    const fallbackId = target.type === "income" ? "cat_outros_rec" : "cat_outros_desp";
    // Reatribui transações para a categoria padrão para preservar histórico
    state.transactions = state.transactions.map((t) =>
      t.categoryId === id ? Object.assign({}, t, { categoryId: fallbackId }) : t
    );
    state.budgets = state.budgets.filter((b) => b.categoryId !== id);
    state.categories = state.categories.filter((c) => c.id !== id);
    persist();
    notify();
    return true;
  }

  /* ==================== CRUD: Orçamentos ==================== */
  function setBudget(payload) {
    const month = String(payload.month || "").trim();
    const categoryId = String(payload.categoryId || "").trim();
    const limit = parseMonetaryInput(payload.limit);
    const category = getCategoryById(categoryId);

    if (!isValidMonthKey(month)) {
      throw new Error("Mês de orçamento inválido.");
    }
    if (!category || category.type !== "expense") {
      throw new Error("Selecione uma categoria de despesa válida.");
    }
    if (!Number.isFinite(limit) || limit <= 0) {
      throw new Error("Informe um limite mensal maior que zero.");
    }

    const existingIdx = state.budgets.findIndex(
      (b) => b.month === month && b.categoryId === categoryId
    );
    if (existingIdx !== -1) {
      state.budgets[existingIdx].limit = limit;
      persist();
      notify();
      return clone(state.budgets[existingIdx]);
    }

    const budget = {
      id: generateId("bdg"),
      month: month,
      categoryId: categoryId,
      limit: limit
    };
    state.budgets.push(budget);
    persist();
    notify();
    return clone(budget);
  }

  function deleteBudget(id) {
    const prevLen = state.budgets.length;
    state.budgets = state.budgets.filter((b) => b.id !== id);
    if (state.budgets.length === prevLen) {
      throw new Error("Orçamento não encontrado.");
    }
    persist();
    notify();
    return true;
  }

  /* ==================== CRUD: Metas Financeiras ==================== */
  function addGoal(payload) {
    const goal = sanitizeGoal({
      id: generateId("goal"),
      name: payload.name,
      targetAmount: parseMonetaryInput(payload.targetAmount),
      currentAmount: payload.currentAmount !== undefined && payload.currentAmount !== ""
        ? parseMonetaryInput(payload.currentAmount)
        : 0,
      deadline: payload.deadline || "",
      color: payload.color || "#0ea5e9",
      icon: payload.icon || "MT",
      contributions: []
    });
    if (!goal) {
      throw new Error("Dados da meta inválidos. Informe nome e valor alvo positivo.");
    }
    if (goal.currentAmount > 0) {
      goal.contributions.push({
        id: generateId("ctr"),
        date: getTodayISO(),
        amount: goal.currentAmount,
        note: "Saldo inicial"
      });
    }
    state.goals.push(goal);
    persist();
    notify();
    return clone(goal);
  }

  function updateGoal(id, patch) {
    const index = state.goals.findIndex((g) => g.id === id);
    if (index === -1) {
      throw new Error("Meta não encontrada.");
    }
    const existing = state.goals[index];
    const updated = sanitizeGoal({
      id: existing.id,
      name: patch.name !== undefined ? patch.name : existing.name,
      targetAmount: patch.targetAmount !== undefined ? parseMonetaryInput(patch.targetAmount) : existing.targetAmount,
      currentAmount: patch.currentAmount !== undefined ? parseMonetaryInput(patch.currentAmount) : existing.currentAmount,
      deadline: patch.deadline !== undefined ? patch.deadline : existing.deadline,
      color: patch.color !== undefined ? patch.color : existing.color,
      icon: patch.icon !== undefined ? patch.icon : existing.icon,
      contributions: existing.contributions
    });
    if (!updated) {
      throw new Error("Não foi possível atualizar a meta. Verifique os valores.");
    }
    state.goals[index] = updated;
    persist();
    notify();
    return clone(updated);
  }

  function contributeGoal(id, amountRaw, date, note, registerAsExpense) {
    const index = state.goals.findIndex((g) => g.id === id);
    if (index === -1) {
      throw new Error("Meta não encontrada.");
    }
    const amount = parseMonetaryInput(amountRaw);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("O valor do aporte deve ser maior que zero.");
    }
    const txDate = date && isValidISODate(date) ? date : getTodayISO();
    const cleanNote = String(note || "Aporte na meta").trim().slice(0, 120);

    const goal = state.goals[index];
    goal.currentAmount = roundCurrency(goal.currentAmount + amount);
    goal.contributions.push({
      id: generateId("ctr"),
      date: txDate,
      amount: amount,
      note: cleanNote
    });

    if (registerAsExpense) {
      const catIds = new Set(state.categories.map((c) => c.id));
      const metaCategoryId = catIds.has("cat_metas") ? "cat_metas" : "cat_outros_desp";
      state.transactions.push({
        id: generateId("tx"),
        type: "expense",
        amount: amount,
        description: `Aporte: ${goal.name}`.slice(0, 120),
        categoryId: metaCategoryId,
        date: txDate,
        notes: cleanNote,
        createdAt: new Date().toISOString()
      });
    }

    persist();
    notify();
    return clone(goal);
  }

  function deleteGoal(id) {
    const prevLen = state.goals.length;
    state.goals = state.goals.filter((g) => g.id !== id);
    if (state.goals.length === prevLen) {
      throw new Error("Meta não encontrada.");
    }
    persist();
    notify();
    return true;
  }

  /* ==================== CSV (RFC 4180) ==================== */
  function escapeCSVField(value) {
    const str = String(value === null || value === undefined ? "" : value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportTransactionsCSV(transactionsOverride) {
    const rows = Array.isArray(transactionsOverride) ? transactionsOverride : state.transactions;
    const sorted = rows.slice().sort((a, b) => b.date.localeCompare(a.date));
    const header = ["data", "tipo", "categoria", "descricao", "valor", "notas"];
    const lines = [header.join(",")];

    sorted.forEach((tx) => {
      const cat = getCategoryById(tx.categoryId);
      const line = [
        escapeCSVField(tx.date),
        escapeCSVField(tx.type === "income" ? "receita" : "despesa"),
        escapeCSVField(cat ? cat.name : "Outros"),
        escapeCSVField(tx.description),
        escapeCSVField(tx.amount.toFixed(2)),
        escapeCSVField(tx.notes || "")
      ];
      lines.push(line.join(","));
    });

    return lines.join("\r\n");
  }

  function parseCSV(text) {
    if (typeof text !== "string") {
      throw new Error("Conteúdo CSV inválido.");
    }
    // Remove BOM UTF-8 se presente
    const content = text.replace(/^\uFEFF/, "");
    const rows = [];
    let currentRow = [];
    let currentField = "";
    let inQuotes = false;

    for (let i = 0; i < content.length; i += 1) {
      const ch = content[i];
      const next = content[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentField += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentField += ch;
        }
      } else {
        if (ch === '"') {
          if (currentField.length === 0) {
            inQuotes = true;
          } else {
            throw new Error("Aspas inesperadas fora de campo entre aspas no CSV.");
          }
        } else if (ch === ",") {
          currentRow.push(currentField);
          currentField = "";
        } else if (ch === "\r" && next === "\n") {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
          i += 1;
        } else if (ch === "\n" || ch === "\r") {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
        } else {
          currentField += ch;
        }
      }
    }

    if (inQuotes) {
      throw new Error("CSV malformado: aspas não fechadas.");
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    return rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  }

  function normalizeHeaderName(name) {
    return String(name || "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function normalizeTxType(raw) {
    const clean = normalizeHeaderName(raw);
    if (["receita", "income", "entrada", "credito"].includes(clean)) {
      return "income";
    }
    if (["despesa", "expense", "saida", "debito"].includes(clean)) {
      return "expense";
    }
    return null;
  }

  function importTransactionsCSV(csvText) {
    const rows = parseCSV(csvText);
    if (rows.length < 2) {
      throw new Error("O arquivo CSV precisa ter um cabeçalho e pelo menos uma linha de dados.");
    }

    const headers = rows[0].map(normalizeHeaderName);
    const findCol = (aliases) => headers.findIndex((h) => aliases.includes(h));

    const dateIdx = findCol(["data", "date"]);
    const typeIdx = findCol(["tipo", "type"]);
    const catIdx = findCol(["categoria", "category"]);
    const descIdx = findCol(["descricao", "description", "titulo", "nome"]);
    const amountIdx = findCol(["valor", "amount", "value"]);
    const notesIdx = findCol(["notas", "notes", "observacao", "observacoes"]);

    if (dateIdx === -1 || descIdx === -1 || amountIdx === -1) {
      throw new Error("Cabeçalho CSV inválido. Colunas obrigatórias: data, descricao e valor.");
    }

    let importedCount = 0;
    let skippedCount = 0;
    const errors = [];

    for (let i = 1; i < rows.length; i += 1) {
      const row = rows[i];
      const lineNum = i + 1;
      const rawDate = (row[dateIdx] || "").trim();
      const rawDesc = (row[descIdx] || "").trim();
      const rawAmount = parseMonetaryInput(row[amountIdx] || "");
      const rawType = typeIdx !== -1 ? normalizeTxType(row[typeIdx]) : (rawAmount < 0 ? "expense" : "income");
      const rawCatName = catIdx !== -1 ? (row[catIdx] || "").trim() : "";
      const rawNotes = notesIdx !== -1 ? (row[notesIdx] || "").trim() : "";

      const amount = Math.abs(rawAmount);

      if (!isValidISODate(rawDate)) {
        skippedCount += 1;
        errors.push(`Linha ${lineNum}: data inválida ("${rawDate}"). Use AAAA-MM-DD.`);
        continue;
      }
      if (!rawDesc) {
        skippedCount += 1;
        errors.push(`Linha ${lineNum}: descrição vazia.`);
        continue;
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        skippedCount += 1;
        errors.push(`Linha ${lineNum}: valor inválido.`);
        continue;
      }
      if (!rawType) {
        skippedCount += 1;
        errors.push(`Linha ${lineNum}: tipo inválido ("${row[typeIdx] || ""}"). Use receita ou despesa.`);
        continue;
      }

      let categoryId = rawType === "income" ? "cat_outros_rec" : "cat_outros_desp";
      if (rawCatName) {
        const matchedCat = state.categories.find(
          (c) => c.type === rawType && normalizeHeaderName(c.name) === normalizeHeaderName(rawCatName)
        );
        if (matchedCat) {
          categoryId = matchedCat.id;
        } else {
          const created = sanitizeCategory({
            id: generateId("cat"),
            name: rawCatName,
            type: rawType,
            color: CATEGORY_COLORS[state.categories.length % CATEGORY_COLORS.length],
            icon: rawType === "income" ? "RC" : "CT"
          });
          if (created) {
            state.categories.push(created);
            categoryId = created.id;
          }
        }
      }

      state.transactions.push({
        id: generateId("tx"),
        type: rawType,
        amount: roundCurrency(amount),
        description: rawDesc.slice(0, 120),
        categoryId: categoryId,
        date: rawDate,
        notes: rawNotes.slice(0, 280),
        createdAt: new Date().toISOString()
      });
      importedCount += 1;
    }

    if (importedCount > 0) {
      persist();
      notify();
    }

    return { imported: importedCount, skipped: skippedCount, errors: errors };
  }

  /* ==================== JSON Export & Import ==================== */
  function exportDataJSON() {
    const payload = {
      app: "financas-pessoais-pwa",
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: getState()
    };
    return JSON.stringify(payload, null, 2);
  }

  function importDataJSON(jsonText, mode) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_err) {
      throw new Error("Arquivo JSON inválido ou corrompido.");
    }

    const rawData = parsed && parsed.data && typeof parsed.data === "object"
      ? parsed.data
      : parsed;

    if (!rawData || typeof rawData !== "object" || !Array.isArray(rawData.transactions)) {
      throw new Error("Formato JSON não reconhecido. Esperada lista de transações.");
    }

    const incoming = normalizeState(rawData);

    if (mode === "merge") {
      const catIds = new Set(state.categories.map((c) => c.id));
      incoming.categories.forEach((cat) => {
        if (!catIds.has(cat.id)) {
          state.categories.push(cat);
          catIds.add(cat.id);
        }
      });

      const txIds = new Set(state.transactions.map((t) => t.id));
      incoming.transactions.forEach((tx) => {
        if (!txIds.has(tx.id)) {
          state.transactions.push(tx);
          txIds.add(tx.id);
        }
      });

      incoming.budgets.forEach((bdg) => {
        const exists = state.budgets.find(
          (b) => b.month === bdg.month && b.categoryId === bdg.categoryId
        );
        if (!exists) {
          state.budgets.push(bdg);
        }
      });

      const goalIds = new Set(state.goals.map((g) => g.id));
      incoming.goals.forEach((goal) => {
        if (!goalIds.has(goal.id)) {
          state.goals.push(goal);
          goalIds.add(goal.id);
        }
      });
    } else {
      incoming.settings.theme = state.settings.theme;
      state = incoming;
    }

    persist();
    notify();

    return {
      transactions: incoming.transactions.length,
      categories: incoming.categories.length,
      budgets: incoming.budgets.length,
      goals: incoming.goals.length
    };
  }

  /* ==================== Dados de Demonstração (1 clique) ==================== */
  function loadDemoData() {
    const currentMonth = getCurrentMonth();
    const categories = clone(DEFAULT_CATEGORIES);
    const transactions = [];

    const addDemoTx = (monthOffset, day, type, categoryId, description, amount, notes) => {
      const month = offsetMonth(currentMonth, monthOffset);
      transactions.push({
        id: generateId("tx"),
        type: type,
        amount: roundCurrency(amount),
        description: description,
        categoryId: categoryId,
        date: makeDateInMonth(month, day),
        notes: notes || "",
        createdAt: new Date().toISOString()
      });
    };

    // 6 meses de histórico realista em BRL
    const monthlyProfiles = [
      { offset: -5, freela: 900, invest: 260, superm: 980, lazer: 360, rest: 240, saude: 180 },
      { offset: -4, freela: 1400, invest: 290, superm: 1050, lazer: 490, rest: 310, saude: 120 },
      { offset: -3, freela: 650, invest: 315, superm: 1120, lazer: 410, rest: 270, saude: 350 },
      { offset: -2, freela: 1800, invest: 340, superm: 1090, lazer: 520, rest: 360, saude: 160 },
      { offset: -1, freela: 1150, invest: 380, superm: 1180, lazer: 460, rest: 295, saude: 210 },
      { offset: 0, freela: 1500, invest: 415, superm: 1040, lazer: 620, rest: 380, saude: 290 }
    ];

    monthlyProfiles.forEach((p) => {
      addDemoTx(p.offset, 5, "income", "cat_salario", "Salário Mensal", 6800, "Depósito em conta");
      addDemoTx(p.offset, 14, "income", "cat_freelance", "Projeto Freelance Web", p.freela, "Consultoria front-end");
      addDemoTx(p.offset, 22, "income", "cat_investimentos", "Dividendos & CDB", p.invest, "Rendimentos do mês");

      addDemoTx(p.offset, 7, "expense", "cat_moradia", "Aluguel + Condomínio", 1950, "Vencimento dia 7");
      addDemoTx(p.offset, 9, "expense", "cat_contas", "Energia, Água e Internet", 385, "Contas fixas residenciais");
      addDemoTx(p.offset, 10, "expense", "cat_educacao", "Curso & Livros Técnicos", 280, "Assinatura educacional");
      addDemoTx(p.offset, 12, "expense", "cat_alimentacao", "Supermercado do Mês", p.superm, "Compras semanais");
      addDemoTx(p.offset, 16, "expense", "cat_alimentacao", "Restaurantes & Café", p.rest, "Almoços e saídas");
      addDemoTx(p.offset, 18, "expense", "cat_transporte", "Combustível & Aplicativos", 420, "Deslocamentos urbanos");
      addDemoTx(p.offset, 20, "expense", "cat_saude", "Farmácia & Plano", p.saude, "Cuidados de saúde");
      addDemoTx(p.offset, 25, "expense", "cat_lazer", "Cinema, Streaming & Viagem", p.lazer, "Entretenimento");
    });

    // Aporte adicional no mês atual para destacar na meta
    addDemoTx(0, 15, "expense", "cat_metas", "Aporte: Reserva de Emergência", 600, "Transferência mensal programada");

    // Orçamentos do mês atual demonstrando os 3 status: ok (<80%), alerta (>=80%), estourado (>=100%)
    const budgets = [
      { id: generateId("bdg"), month: currentMonth, categoryId: "cat_alimentacao", limit: 1500 }, // 1420 / 1500 = 94.7% -> ALERTA
      { id: generateId("bdg"), month: currentMonth, categoryId: "cat_lazer", limit: 500 },        // 620 / 500 = 124% -> ESTOURADO
      { id: generateId("bdg"), month: currentMonth, categoryId: "cat_moradia", limit: 2100 },     // 1950 / 2100 = 92.9% -> ALERTA
      { id: generateId("bdg"), month: currentMonth, categoryId: "cat_transporte", limit: 650 },   // 420 / 650 = 64.6% -> OK
      { id: generateId("bdg"), month: currentMonth, categoryId: "cat_saude", limit: 500 },        // 290 / 500 = 58% -> OK
      { id: generateId("bdg"), month: currentMonth, categoryId: "cat_educacao", limit: 450 }      // 280 / 450 = 62.2% -> OK
    ];

    const goals = [
      {
        id: generateId("goal"),
        name: "Reserva de Emergência",
        targetAmount: 30000,
        currentAmount: 18600,
        deadline: makeDateInMonth(offsetMonth(currentMonth, 10), 28),
        color: "#1B4332",
        icon: "RE",
        contributions: [
          { id: generateId("ctr"), date: makeDateInMonth(offsetMonth(currentMonth, -2), 15), amount: 1200, note: "Aporte mensal" },
          { id: generateId("ctr"), date: makeDateInMonth(offsetMonth(currentMonth, -1), 15), amount: 800, note: "Aporte mensal" },
          { id: generateId("ctr"), date: makeDateInMonth(currentMonth, 15), amount: 600, note: "Aporte programado" }
        ]
      },
      {
        id: generateId("goal"),
        name: "Viagem Internacional",
        targetAmount: 12000,
        currentAmount: 5400,
        deadline: makeDateInMonth(offsetMonth(currentMonth, 8), 15),
        color: "#2B4C7E",
        icon: "VJ",
        contributions: [
          { id: generateId("ctr"), date: makeDateInMonth(offsetMonth(currentMonth, -1), 20), amount: 900, note: "Economia freelance" }
        ]
      },
      {
        id: generateId("goal"),
        name: "Upgrade Notebook",
        targetAmount: 6500,
        currentAmount: 4850,
        deadline: makeDateInMonth(offsetMonth(currentMonth, 3), 30),
        color: "#5F4B66",
        icon: "EQ",
        contributions: [
          { id: generateId("ctr"), date: makeDateInMonth(currentMonth, 8), amount: 550, note: "Reserva para equipamento" }
        ]
      }
    ];

    state = {
      schemaVersion: SCHEMA_VERSION,
      categories: categories,
      transactions: transactions,
      budgets: budgets,
      goals: goals,
      settings: {
        theme: state.settings.theme,
        currency: "BRL",
        updatedAt: new Date().toISOString()
      }
    };

    persist();
    notify();
    return getState();
  }

  function clearAllData() {
    const currentTheme = state.settings.theme;
    state = createEmptyState();
    state.settings.theme = currentTheme;
    persist();
    notify();
    return getState();
  }

  global.FinancasStore = {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    CATEGORY_COLORS: CATEGORY_COLORS,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    getState: getState,
    subscribe: subscribe,
    getCategoryById: getCategoryById,
    getTheme: getTheme,
    setTheme: setTheme,
    getCurrentMonth: getCurrentMonth,
    getTodayISO: getTodayISO,
    offsetMonth: offsetMonth,
    isValidISODate: isValidISODate,
    isValidMonthKey: isValidMonthKey,
    parseMonetaryInput: parseMonetaryInput,
    addTransaction: addTransaction,
    updateTransaction: updateTransaction,
    deleteTransaction: deleteTransaction,
    addCategory: addCategory,
    updateCategory: updateCategory,
    deleteCategory: deleteCategory,
    setBudget: setBudget,
    deleteBudget: deleteBudget,
    addGoal: addGoal,
    updateGoal: updateGoal,
    contributeGoal: contributeGoal,
    deleteGoal: deleteGoal,
    escapeCSVField: escapeCSVField,
    exportTransactionsCSV: exportTransactionsCSV,
    parseCSV: parseCSV,
    importTransactionsCSV: importTransactionsCSV,
    exportDataJSON: exportDataJSON,
    importDataJSON: importDataJSON,
    loadDemoData: loadDemoData,
    clearAllData: clearAllData
  };
})(window);
