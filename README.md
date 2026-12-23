# Finanças Pessoais PWA

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla_JS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![PWA](https://img.shields.io/badge/PWA-Offline--First-0f766e?style=for-the-badge)
![Zero Dependencies](https://img.shields.io/badge/Depend%C3%AAncias-Zero-10b981?style=for-the-badge)
![License MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-blue?style=for-the-badge)

Aplicativo web progressivo (**PWA**) **100% offline-first** para controle de finanças pessoais, desenvolvido em **HTML5, CSS3 e Vanilla JavaScript moderno**, com **gráficos SVG interativos feitos do zero**, persistência local em `localStorage` e **zero dependências externas**. Pronto para publicação imediata no **GitHub Pages**.

---

## Visão Geral

O **Finanças Pessoais PWA** coloca o gerenciamento do seu orçamento diretamente no navegador, sem necessidade de backend, cadastro ou envio de dados para servidores de terceiros. Todos os caminhos são relativos (`./...`), garantindo compatibilidade com subdiretórios do GitHub Pages e uso contínuo mesmo sem conexão com a internet graças ao Service Worker (`sw.js`).

### Arquitetura Offline-First

```mermaid
flowchart TB
    User["Usuário (Navegador / App Instalado)"] --> UI["index.html + css/styles.css (Tema Claro/Escuro)"]
    UI --> App["js/app.js (Camada de UI, Eventos, Modais e Toasts)"]

    App --> Store["js/store.js (Estado Global e Persistência)"]
    App --> Analytics["js/analytics.js (Motor de Cálculos Financeiros)"]
    App --> Charts["js/charts.js (Gráficos SVG do Zero)"]

    Store --> LS["localStorage (Transações, Categorias, Orçamentos e Metas)"]
    Store --> IO["Importação / Exportação (CSV RFC 4180 e JSON)"]

    Analytics --> KPI["KPIs (Saldo, Receitas, Despesas, Poupança)"]
    Analytics --> Alerts["Alertas de Orçamento (>=80% e >=100%) e Metas"]

    Charts --> Donut["SVG Donut (Arcos Trigonométricos + Legenda)"]
    Charts --> Bars["SVG Barras (Fluxo de Caixa Mensal BRL)"]

    App --> SW["sw.js (Service Worker Cache-First)"]
    SW --> Cache["Cache Storage (App Shell + Ícones Locais)"]
    UI --> Manifest["manifest.webmanifest (Instalação Standalone)"]
```

---

## Funcionalidades

- **Painel de Resumo (KPIs):** cards em tempo real de **Saldo Atual**, **Receitas**, **Despesas** e **Taxa de Poupança** com formatação monetária BRL (`R$`).
- **Gráficos SVG Interativos feitos 100% do zero:**
  - **Gráfico Donut de Despesas por Categoria:** arcos SVG calculados trigonometricamente (`polarToCartesian` e `describeDonutArc`), valor total no centro, atualização dinâmica ao passar o mouse/focar, legenda interativa e clique para filtrar a categoria.
  - **Gráfico de Barras de Fluxo de Caixa Mensal:** comparação lado a lado de receitas vs despesas (4, 6 ou 12 meses), linhas de grade dinâmicas em BRL, destaque de coluna e tooltip detalhado com saldo e taxa de poupança do mês.
- **Gestão Completa de Transações:** criação, edição, exclusão, busca instantânea, filtros sincronizados por período/mês/tipo/categoria e ordenação por data ou valor.
- **Orçamentos Mensais com Alertas Visuais:** limites por categoria de despesa com barras de progresso e status automáticos:
  - **Normal** (`< 80%`)
  - **Atenção** (`>= 80%`)
  - **Estourado** (`>= 100%`)
  - Badge numérico no menu indicando quantos orçamentos exigem atenção.
- **Metas Financeiras:** acompanhamento de objetivos com valor alvo, prazo opcional, cálculo de sugestão mensal e **registro de aportes rápidos** (com opção de lançar o aporte também como despesa).
- **Categorias Personalizáveis:** CRUD completo para receitas e despesas com cor, ícone/emoji e reatribuição segura ao excluir.
- **Dados de Demonstração em 1 Clique:** carrega 6 meses de histórico realista, orçamentos demonstrando todos os estados de alerta e 3 metas em andamento.
- **Importação e Exportação CSV e JSON:**
  - **CSV (RFC 4180):** escape de vírgulas, aspas duplas e quebras de linha, parser completo em máquina de estados e validação linha a linha (`data,tipo,categoria,descricao,valor,notas`).
  - **JSON Completo:** backup versionado de transações, categorias, orçamentos e metas com modo **Substituir** ou **Mesclar**.
- **Experiência PWA Offline-First:** `manifest.webmanifest` válido, ícones SVG locais, cache de App Shell no `install`, limpeza de caches antigos no `activate`, estratégia *cache-first* com atualização em segundo plano no `fetch`, indicador de conectividade e suporte a `beforeinstallprompt`.
- **Tema Claro / Escuro:** alternância instantânea persistida em `localStorage` com respeito à preferência do sistema (`prefers-color-scheme`).
- **Segurança & Privacidade:** renderização de UI via DOM APIs (`createElement` / `textContent`), evitando `innerHTML` contra XSS e mantendo 100% dos dados localmente.

---

## Como Executar Localmente

O Service Worker exige contexto seguro (`https://` ou `http://localhost`). Para testar todos os recursos PWA localmente:

```bash
cd financas-pessoais-pwa
python3 -m http.server 8080
```

Acesse no navegador:

```text
http://localhost:8080
```

> **Dica:** clique em **Carregar Demo** no topo para explorar imediatamente 6 meses de dados, gráficos interativos, alertas de orçamento e metas financeiras.

---

## Deploy no GitHub Pages

Como todos os assets usam caminhos relativos (`./...`), nenhuma alteração de código é necessária:

1. Envie o repositório para o GitHub.
2. Acesse **Settings → Pages**.
3. Em **Build and deployment**, selecione **Source: Deploy from a branch**.
4. Escolha a branch principal (`main`) e a pasta `/ (root)`, depois clique em **Save**.
5. Aguarde a publicação em `https://<seu-usuario>.github.io/<nome-do-repositorio>/`.

---

## Verificação e Testes Automatizados

O projeto inclui a suíte `tests/verify_app.py` (Python 3 padrão, sem pacotes extras), que valida:

- Existência e integridade de todos os arquivos obrigatórios.
- Validade XML dos ícones SVG em `icons/`.
- Conformidade JSON e campos obrigatórios do `manifest.webmanifest` (e existência de todos os `icons[].src`).
- Estrutura do `index.html`, ausência de dependências externas, existência de todos os links locais e cruzamento entre IDs do DOM e `js/app.js`.
- Lista `APP_SHELL` e handlers de ciclo de vida (`install`, `activate`, `fetch`) do `sw.js`.
- Balanceamento de delimitadores e tokens de tema/alertas em `css/styles.css`.
- Balanceamento de delimitadores, ausência de `innerHTML` e presença de todas as funcionalidades obrigatórias em `js/*.js`.
- Presença e conteúdo de `README.md`, `LICENSE` e `.gitignore`.

Execute:

```bash
cd financas-pessoais-pwa
python3 tests/verify_app.py
```

---

## Estrutura de Pastas

```text
financas-pessoais-pwa/
├── index.html              # Interface principal HTML5 semântica (PT-BR)
├── manifest.webmanifest    # Manifesto PWA (standalone, start_url "./", ícones locais)
├── sw.js                   # Service Worker offline-first (cache-first + fallback)
├── css/
│   └── styles.css          # Design system responsivo (tema claro/escuro, tooltips, alertas)
├── js/
│   ├── store.js            # Estado local, localStorage, CRUDs, demo e CSV/JSON (RFC 4180)
│   ├── analytics.js        # Cálculos de KPIs, categorias, fluxo mensal, orçamentos e metas
│   ├── charts.js           # Gráficos SVG nativos do zero (Donut e Barras)
│   └── app.js              # Controlador de UI, eventos, modais, toasts e registro do SW
├── icons/
│   ├── favicon.svg         # Favicon vetorial local
│   ├── icon-192.svg        # Ícone PWA 192x192
│   └── icon-512.svg        # Ícone PWA 512x512
├── tests/
│   └── verify_app.py       # Suíte automatizada unittest (Python 3)
├── README.md               # Documentação do projeto
├── LICENSE                 # Licença MIT
└── .gitignore              # Arquivos ignorados pelo Git
```

---

## Licença

Distribuído sob a licença **MIT**. Veja o arquivo [LICENSE](./LICENSE) para mais detalhes.

Copyright (c) 2026 Carlos (C12V).
