#!/usr/bin/env python3
"""Suíte de validação estrutural e estática para o Finanças Pessoais PWA."""

from __future__ import annotations

import json
import re
import sys
import unittest
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from typing import Dict, List, Set, Tuple

ROOT = Path(__file__).resolve().parent.parent


def strip_css_comments_and_strings(source: str) -> str:
    """Remove comentários e strings de CSS para verificação de delimitadores."""
    pattern = re.compile(r'/\*.*?\*/|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', re.DOTALL)
    return pattern.sub("", source)


def scan_js_delimiters(source: str) -> Tuple[bool, str]:
    """Verifica balanceamento de {}, () e [] em JS ignorando strings, templates e comentários."""
    stack: List[Tuple[str, int]] = []
    matching = {")": "(", "]": "[", "}": "{"}
    i = 0
    line = 1
    n = len(source)
    # Controle simples para diferenciar regex literal de divisão
    prev_sig = ""
    expr_prev_chars = set("=([{,;:!?&|+-*%^~<>")
    template_brace_depth: List[int] = []

    while i < n:
        ch = source[i]
        nxt = source[i + 1] if i + 1 < n else ""

        if ch == "\n":
            line += 1
            i += 1
            continue

        # Comentário de linha
        if ch == "/" and nxt == "/":
            i += 2
            while i < n and source[i] != "\n":
                i += 1
            continue

        # Comentário de bloco
        if ch == "/" and nxt == "*":
            i += 2
            closed = False
            while i < n - 1:
                if source[i] == "\n":
                    line += 1
                if source[i] == "*" and source[i + 1] == "/":
                    i += 2
                    closed = True
                    break
                i += 1
            if not closed:
                return False, f"Comentário de bloco não fechado próximo à linha {line}."
            continue

        # String simples ou dupla
        if ch in ('"', "'"):
            quote = ch
            start_line = line
            i += 1
            closed = False
            while i < n:
                c = source[i]
                if c == "\n":
                    line += 1
                if c == "\\":
                    i += 2
                    continue
                if c == quote:
                    i += 1
                    closed = True
                    break
                i += 1
            if not closed:
                return False, f"String {quote} não fechada iniciada na linha {start_line}."
            prev_sig = "s"
            continue

        # Template literal
        if ch == "`":
            start_line = line
            i += 1
            while i < n:
                c = source[i]
                if c == "\n":
                    line += 1
                if c == "\\":
                    i += 2
                    continue
                if c == "`":
                    i += 1
                    prev_sig = "s"
                    break
                if c == "$" and i + 1 < n and source[i + 1] == "{":
                    stack.append(("{", line))
                    template_brace_depth.append(len(stack))
                    i += 2
                    prev_sig = "{"
                    break
                i += 1
            else:
                return False, f"Template literal não fechado iniciado na linha {start_line}."
            continue

        # Possível regex literal
        if ch == "/" and (prev_sig == "" or prev_sig in expr_prev_chars):
            start_line = line
            j = i + 1
            in_char_class = False
            found_end = False
            while j < n:
                rc = source[j]
                if rc == "\n":
                    break
                if rc == "\\":
                    j += 2
                    continue
                if rc == "[":
                    in_char_class = True
                elif rc == "]":
                    in_char_class = False
                elif rc == "/" and not in_char_class:
                    found_end = True
                    j += 1
                    while j < n and source[j].isalpha():
                        j += 1
                    break
                j += 1
            if found_end:
                i = j
                prev_sig = "r"
                continue

        if ch in "([{":
            stack.append((ch, line))
            prev_sig = ch
            i += 1
            continue

        if ch in ")]}":
            if not stack:
                return False, f"Delimitador de fechamento inesperado '{ch}' na linha {line}."
            top, top_line = stack.pop()
            if top != matching[ch]:
                return (
                    False,
                    f"Delimitador incompatível na linha {line}: esperado fechamento para '{top}' (linha {top_line}), encontrado '{ch}'.",
                )
            # Retoma template literal se este '}' fechou uma interpolação ${...}
            if ch == "}" and template_brace_depth and len(stack) + 1 == template_brace_depth[-1]:
                template_brace_depth.pop()
                i += 1
                start_line = line
                while i < n:
                    tc = source[i]
                    if tc == "\n":
                        line += 1
                    if tc == "\\":
                        i += 2
                        continue
                    if tc == "`":
                        i += 1
                        prev_sig = "s"
                        break
                    if tc == "$" and i + 1 < n and source[i + 1] == "{":
                        stack.append(("{", line))
                        template_brace_depth.append(len(stack))
                        i += 2
                        prev_sig = "{"
                        break
                    i += 1
                else:
                    return False, f"Template literal não fechado após interpolação na linha {start_line}."
                continue

            prev_sig = ch
            i += 1
            continue

        if not ch.isspace():
            prev_sig = ch
        i += 1

    if stack:
        top, top_line = stack[-1]
        return False, f"Delimitador '{top}' aberto na linha {top_line} não foi fechado."
    return True, "OK"


class HTMLInspector(HTMLParser):
    """Coleta IDs, links, scripts e imagens do index.html."""

    def __init__(self) -> None:
        super().__init__()
        self.ids: Set[str] = set()
        self.duplicate_ids: List[str] = []
        self.local_refs: List[Tuple[str, str]] = []
        self.external_refs: List[Tuple[str, str]] = []
        self.manifest_href: str | None = None
        self.scripts: List[Dict[str, str | None]] = []
        self.stylesheets: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v if v is not None else "") for k, v in attrs}
        el_id = attr_map.get("id")
        if el_id:
            if el_id in self.ids:
                self.duplicate_ids.append(el_id)
            self.ids.add(el_id)

        if tag == "link":
            rel = attr_map.get("rel", "").lower()
            href = attr_map.get("href", "")
            if rel == "manifest":
                self.manifest_href = href
            if "stylesheet" in rel:
                self.stylesheets.append(href)
            if href:
                self._classify_ref("link[href]", href)
        elif tag == "script":
            src = attr_map.get("src")
            self.scripts.append({"src": src, "defer": "defer" if "defer" in attr_map else None})
            if src:
                self._classify_ref("script[src]", src)
        elif tag == "img":
            src = attr_map.get("src", "")
            if src:
                self._classify_ref("img[src]", src)

    def _classify_ref(self, origin: str, ref: str) -> None:
        if ref.startswith(("http://", "https://", "//")):
            self.external_refs.append((origin, ref))
        elif ref.startswith(("data:", "mailto:", "tel:", "#")):
            return
        else:
            self.local_refs.append((origin, ref))


class TestFinancasPessoaisPWA(unittest.TestCase):
    """Verificações obrigatórias de integridade do PWA."""

    def test_01_required_files_exist(self) -> None:
        required_files = [
            "index.html",
            "manifest.webmanifest",
            "sw.js",
            "css/styles.css",
            "js/store.js",
            "js/analytics.js",
            "js/charts.js",
            "js/app.js",
            "icons/favicon.svg",
            "icons/icon-192.svg",
            "icons/icon-512.svg",
            "README.md",
            "LICENSE",
            ".gitignore",
        ]
        for rel_path in required_files:
            full = ROOT / rel_path
            self.assertTrue(full.is_file(), f"Arquivo obrigatório ausente: {rel_path}")
            self.assertGreater(full.stat().st_size, 0, f"Arquivo vazio: {rel_path}")

    def test_02_svg_icons_are_valid_xml(self) -> None:
        for svg_name in ["favicon.svg", "icon-192.svg", "icon-512.svg"]:
            svg_path = ROOT / "icons" / svg_name
            tree = ET.parse(svg_path)
            root = tree.getroot()
            self.assertTrue(root.tag.endswith("svg"), f"{svg_name} não possui tag raiz <svg>")

    def test_03_manifest_webmanifest_valid(self) -> None:
        manifest_path = ROOT / "manifest.webmanifest"
        data = json.loads(manifest_path.read_text(encoding="utf-8"))

        for field in ["name", "short_name", "start_url", "display", "theme_color", "background_color", "icons"]:
            self.assertIn(field, data, f"Campo PWA obrigatório ausente no manifest: {field}")

        self.assertEqual(data["start_url"], "./", "start_url deve ser './' para compatibilidade com GitHub Pages")
        self.assertEqual(data["display"], "standalone", "display deve ser 'standalone'")
        self.assertIsInstance(data["icons"], list)
        self.assertGreaterEqual(len(data["icons"]), 2, "Manifest deve possuir ao menos 2 ícones")

        for icon in data["icons"]:
            src = icon.get("src", "")
            self.assertTrue(src.startswith("./"), f"Ícone deve usar caminho relativo './': {src}")
            resolved = (ROOT / src).resolve()
            self.assertTrue(resolved.is_file(), f"Ícone referenciado no manifest não existe: {src}")
            self.assertIn("sizes", icon)
            self.assertIn("type", icon)

    def test_04_index_html_structure_and_references(self) -> None:
        html_content = (ROOT / "index.html").read_text(encoding="utf-8")
        inspector = HTMLInspector()
        inspector.feed(html_content)

        self.assertEqual(inspector.duplicate_ids, [], f"IDs duplicados em index.html: {inspector.duplicate_ids}")
        self.assertEqual(
            inspector.external_refs,
            [],
            f"Referências externas encontradas (zero dependências externas!): {inspector.external_refs}",
        )
        self.assertEqual(inspector.manifest_href, "./manifest.webmanifest")
        self.assertIn("./css/styles.css", inspector.stylesheets)

        for origin, ref in inspector.local_refs:
            self.assertTrue(ref.startswith("./"), f"{origin} deve usar caminho relativo './': {ref}")
            resolved = (ROOT / ref).resolve()
            self.assertTrue(resolved.is_file(), f"Asset local referenciado em {origin} não existe: {ref}")

        script_srcs = [s["src"] for s in inspector.scripts if s["src"]]
        expected_scripts = ["./js/store.js", "./js/analytics.js", "./js/charts.js", "./js/app.js"]
        self.assertEqual(script_srcs, expected_scripts, "Ordem ou lista de scripts JS incorreta no index.html")

        # Elementos-chave esperados
        expected_ids = [
            "btn-theme-toggle",
            "btn-load-demo",
            "btn-new-transaction",
            "filter-period",
            "filter-month",
            "filter-category",
            "filter-search",
            "kpi-balance-value",
            "kpi-income-value",
            "kpi-expense-value",
            "kpi-savings-value",
            "donut-chart-container",
            "cashflow-chart-container",
            "transactions-table-container",
            "budgets-grid",
            "goals-grid",
            "categories-expense-grid",
            "categories-income-grid",
            "btn-export-json",
            "input-import-json",
            "btn-export-csv",
            "input-import-csv",
            "form-transaction",
            "form-budget",
            "form-goal",
            "form-goal-contribute",
            "form-category",
            "toast-container",
        ]
        missing = [el_id for el_id in expected_ids if el_id not in inspector.ids]
        self.assertEqual(missing, [], f"IDs esperados ausentes em index.html: {missing}")

        # Cross-check: todo $('id') em js/app.js precisa existir em index.html
        app_js = (ROOT / "js/app.js").read_text(encoding="utf-8")
        referenced_ids = set(re.findall(r'\$\("([a-zA-Z0-9_-]+)"\)', app_js))
        unresolved_ids = sorted(referenced_ids - inspector.ids)
        self.assertEqual(unresolved_ids, [], f"IDs usados em js/app.js não existem no index.html: {unresolved_ids}")

    def test_05_service_worker_offline_first(self) -> None:
        sw_content = (ROOT / "sw.js").read_text(encoding="utf-8")
        ok, msg = scan_js_delimiters(sw_content)
        self.assertTrue(ok, f"Erro de delimitadores em sw.js: {msg}")

        for handler in ['addEventListener("install"', 'addEventListener("activate"', 'addEventListener("fetch"']:
            self.assertIn(handler, sw_content, f"Handler obrigatório ausente em sw.js: {handler}")

        for api in ["caches.open", "cache.addAll", "caches.keys", "caches.delete", "caches.match", "skipWaiting", "clients.claim"]:
            self.assertIn(api, sw_content, f"API de ciclo de vida PWA ausente em sw.js: {api}")

        match = re.search(r"const\s+APP_SHELL\s*=\s*\[(.*?)\];", sw_content, re.DOTALL)
        self.assertIsNotNone(match, "Lista APP_SHELL não encontrada em sw.js")
        assets = re.findall(r'"([^"]+)"', match.group(1))
        self.assertGreaterEqual(len(assets), 8, "APP_SHELL deve listar todos os assets principais")

        for asset in assets:
            self.assertTrue(asset.startswith("./"), f"Asset em APP_SHELL deve ser relativo ('./'): {asset}")
            if asset == "./":
                target = ROOT / "index.html"
            else:
                target = (ROOT / asset).resolve()
            self.assertTrue(target.is_file(), f"Asset em APP_SHELL não existe no disco: {asset}")

    def test_06_css_syntax_and_design_tokens(self) -> None:
        css_content = (ROOT / "css/styles.css").read_text(encoding="utf-8")
        stripped = strip_css_comments_and_strings(css_content)

        for open_ch, close_ch in [("{", "}"), ("(", ")"), ("[", "]")]:
            self.assertEqual(
                stripped.count(open_ch),
                stripped.count(close_ch),
                f"Delimitadores CSS desbalanceados: {open_ch}/{close_ch}",
            )

        required_tokens = [
            ":root",
            '[data-theme="dark"]',
            "--bg:",
            "--primary:",
            "--income:",
            "--expense:",
            "--warning:",
            "@media",
            ".progress-fill.is-ok",
            ".progress-fill.is-alerta",
            ".progress-fill.is-estourado",
            ".chart-tooltip",
            ".modal-overlay",
            ".toast",
            ".category-badge",
        ]
        for token in required_tokens:
            self.assertIn(token, css_content, f"Token/seletor CSS esperado ausente: {token}")

    def test_07_js_modules_syntax_and_features(self) -> None:
        js_files = {
            "js/store.js": [
                "localStorage",
                "addTransaction",
                "updateTransaction",
                "deleteTransaction",
                "addCategory",
                "updateCategory",
                "deleteCategory",
                "setBudget",
                "deleteBudget",
                "addGoal",
                "updateGoal",
                "contributeGoal",
                "deleteGoal",
                "escapeCSVField",
                "exportTransactionsCSV",
                "parseCSV",
                "importTransactionsCSV",
                "exportDataJSON",
                "importDataJSON",
                "loadDemoData",
                "clearAllData",
            ],
            "js/analytics.js": [
                "formatCurrency",
                "filterTransactions",
                "calculateSummary",
                "groupExpensesByCategory",
                "buildMonthlyCashFlow",
                "calculateBudgetUsage",
                "calculateGoalProgress",
                '"alerta"',
                '"estourado"',
                '"ok"',
            ],
            "js/charts.js": [
                "http://www.w3.org/2000/svg",
                "polarToCartesian",
                "describeDonutArc",
                "Math.cos",
                "Math.sin",
                "renderDonutChart",
                "renderCashFlowBarChart",
                "computeNiceTicks",
                "chart-tooltip",
            ],
            "js/app.js": [
                "serviceWorker",
                'register("./sw.js")',
                "beforeinstallprompt",
                "toggleTheme",
                "handleExportJSON",
                "handleExportCSV",
                "handleLoadDemo",
                "FinancasStore",
                "FinancasAnalytics",
                "FinancasCharts",
            ],
        }

        for rel_path, markers in js_files.items():
            content = (ROOT / rel_path).read_text(encoding="utf-8")
            ok, msg = scan_js_delimiters(content)
            self.assertTrue(ok, f"Erro de sintaxe/delimitadores em {rel_path}: {msg}")
            self.assertNotIn("innerHTML", content, f"Evite innerHTML por segurança XSS em {rel_path}")
            for marker in markers:
                self.assertIn(marker, content, f"Funcionalidade obrigatória '{marker}' ausente em {rel_path}")

    def test_08_documentation_and_metadata(self) -> None:
        license_text = (ROOT / "LICENSE").read_text(encoding="utf-8")
        self.assertIn("MIT License", license_text)
        self.assertIn("Copyright (c) 2026 Carlos (C12V)", license_text)

        readme_text = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("shields.io", readme_text, "README deve conter badges shields.io")
        self.assertIn("```mermaid", readme_text, "README deve conter diagrama Mermaid")
        self.assertIn("GitHub Pages", readme_text, "README deve explicar deploy no GitHub Pages")
        self.assertIn("verify_app.py", readme_text, "README deve explicar como executar verify_app.py")

        gitignore_text = (ROOT / ".gitignore").read_text(encoding="utf-8")
        for pattern in ["__pycache__/", "*.pyc", ".DS_Store", "*.db"]:
            self.assertIn(pattern, gitignore_text, f"Padrão ausente no .gitignore: {pattern}")


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(TestFinancasPessoaisPWA)
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    sys.exit(0 if result.wasSuccessful() else 1)
