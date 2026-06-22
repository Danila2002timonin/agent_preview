const MANIFEST_URL = "./tenders/index.json";
const FALLBACK_TENDERS = ["6925b912c5f143e47abb9270"];

const state = {
  tenders: [],
  activeTenderId: null,
  tableQuery: "",
};

const els = {
  content: document.querySelector("#content"),
  tenderSelect: document.querySelector("#tender-select"),
};

init();

async function init() {
  try {
    state.tenders = await loadTenders();

    if (!state.tenders.length) {
      renderError("Не удалось загрузить результаты тендеров.");
      return;
    }

    state.activeTenderId = getInitialTenderId(state.tenders);
    renderTenderSelect();
    renderActiveTender();
    bindEvents();
  } catch (error) {
    console.error(error);
    renderError(
      "Ошибка загрузки данных. Проверьте, что рядом с index.html есть актуальный data.js."
    );
  }
}

async function loadTenders() {
  const embedded = window.AGENT_PREVIEW_DATA;
  if (embedded?.tenders && typeof embedded.tenders === "object") {
    return Object.entries(embedded.tenders).map(([tenderId, bundle]) =>
      normalizeTenderBundle(
        tenderId,
        bundle.conclusion || {},
        bundle.criteria_results || {},
        bundle.table_results || {}
      )
    );
  }

  const tenderIds = await loadTenderIds();
  const tenders = await Promise.all(tenderIds.map(loadTenderBundle));
  return tenders.filter(Boolean);
}

async function loadTenderIds() {
  try {
    const manifest = await fetchJson(MANIFEST_URL);
    const ids = Array.isArray(manifest.tenders) ? manifest.tenders : [];
    return ids.length ? ids : FALLBACK_TENDERS;
  } catch {
    return FALLBACK_TENDERS;
  }
}

async function loadTenderBundle(tenderId) {
  const base = `./tenders/${encodeURIComponent(tenderId)}`;
  try {
    const [conclusion, criteria, table] = await Promise.all([
      fetchJson(`${base}/conclusion.json`),
      fetchJson(`${base}/criteria_results.json`),
      fetchJson(`${base}/table_results.json`),
    ]);

    return normalizeTenderBundle(tenderId, conclusion, criteria, table);
  } catch (error) {
    console.warn(`Failed to load tender ${tenderId}`, error);
    return null;
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response.json();
}

function normalizeTenderBundle(tenderId, conclusionJson, criteriaJson, tableJson) {
  const criteria = criteriaJson.criteria_results || [];
  const procurementTable = tableJson.procurement_table || {};
  const rows = procurementTable.rows || [];
  const columns = procurementTable.columns?.length
    ? procurementTable.columns
    : inferColumns(rows);
  const columnsWithConditions = new Set(procurementTable.columns_with_conditions || []);

  return {
    id: tenderId,
    title: tenderId,
    conclusion: conclusionJson.conclusion || "Заключение не найдено.",
    criteria,
    rows,
    columns,
    columnsWithConditions,
    stats: buildStats(criteria, rows),
    errors: [...(criteriaJson.errors || []), ...(tableJson.errors || [])],
  };
}

function inferColumns(rows) {
  const columns = ["Номер", "Название"];
  const seen = new Set(columns);
  for (const row of rows) {
    for (const cell of row.cells || []) {
      if (!seen.has(cell.column)) {
        seen.add(cell.column);
        columns.push(cell.column);
      }
    }
  }
  return columns;
}

function buildStats(criteria, rows) {
  const allCells = rows.flatMap((row) => row.cells || []);
  const conditionCells = allCells.filter((cell) => cell.condition);
  const statusCounts = countStatuses(conditionCells);
  const criteriaWithConditions = criteria.filter((criterion) => criterion.condition);

  return {
    criteriaTotal: criteria.length,
    criteriaWithConditions: criteriaWithConditions.length,
    rowsTotal: rows.length,
    conditionCellsTotal: conditionCells.length,
    matched: statusCounts.matched || 0,
    notMatched: statusCounts.not_matched || 0,
    noData: statusCounts.no_data || 0,
  };
}

function countStatuses(items) {
  return items.reduce((acc, item) => {
    const key = item.status || statusFromMatch(item.match) || "unknown";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function bindEvents() {
  els.tenderSelect.addEventListener("change", (event) => {
    state.activeTenderId = event.target.value;
    state.tableQuery = "";
    window.location.hash = encodeURIComponent(state.activeTenderId);
    renderActiveTender();
  });
}

function renderTenderSelect() {
  els.tenderSelect.innerHTML = state.tenders
    .map((tender) => {
      const selected = tender.id === state.activeTenderId ? " selected" : "";
      const label = `${tender.id} · ${tender.rows.length} поз.`;
      return `<option value="${escapeHtml(tender.id)}"${selected}>${escapeHtml(label)}</option>`;
    })
    .join("");
}

function renderActiveTender() {
  const tender = state.tenders.find((item) => item.id === state.activeTenderId);
  if (!tender) {
    renderError("Тендер не найден.");
    return;
  }

  els.content.innerHTML = `
    <article class="tender-page">
      ${renderSummary(tender)}
      ${renderCriteria(tender)}
      ${renderTableSection(tender)}
    </article>
  `;

  const tableSearch = els.content.querySelector("#table-search");
  if (tableSearch) {
    tableSearch.value = state.tableQuery;
    tableSearch.addEventListener("input", (event) => {
      state.tableQuery = event.target.value;
      renderTableBody(tender);
    });
  }
}

function renderSummary(tender) {
  const externalUrl = `https://tenderplan.ru/app?tender=${encodeURIComponent(tender.id)}`;
  const errors = tender.errors.length
    ? `<p class="source-line">Ошибки: ${escapeHtml(tender.errors.join("; "))}</p>`
    : "";

  return `
    <section class="summary-card">
      <div class="summary-top">
        <div>
          <h2 class="summary-title">${escapeHtml(tender.id)}</h2>
          <div class="summary-id">Полный ID тендера</div>
        </div>
        <a class="external-link" href="${externalUrl}" target="_blank" rel="noreferrer">
          Открыть в TenderPlan
        </a>
      </div>
      <div class="conclusion">${escapeHtml(tender.conclusion)}</div>
      ${errors}
      <div class="stats-grid">
        ${renderStat(tender.stats.rowsTotal, "позиций")}
        ${renderStat(tender.stats.criteriaTotal, "критериев")}
        ${renderStat(tender.stats.matched, "matched")}
        ${renderStat(tender.stats.notMatched, "not matched")}
      </div>
    </section>
  `;
}

function renderStat(value, label) {
  return `
    <div class="stat">
      <span class="stat-value">${escapeHtml(String(value))}</span>
      <span class="stat-label">${escapeHtml(label)}</span>
    </div>
  `;
}

function renderCriteria(tender) {
  const criteriaHtml = tender.criteria.map(renderCriterion).join("");
  return `
    <section class="section-card">
      <div class="section-header">
        <h2>Критерии</h2>
        <span class="source-line">${tender.criteria.length} результатов</span>
      </div>
      <div class="criteria-list">
        ${criteriaHtml || "<p>Критерии не найдены.</p>"}
      </div>
    </section>
  `;
}

function renderCriterion(criterion) {
  const status = criterion.status || statusFromMatch(criterion.match) || "unknown";
  const source = formatSources(criterion.source_docs, criterion.source_sections);
  return `
    <article class="criterion">
      <div class="criterion-head">
        <h3>${escapeHtml(criterion.name || "Без названия")}</h3>
        ${renderBadge(status)}
      </div>
      ${
        criterion.condition
          ? `<p class="source-line"><strong>Условие:</strong> ${escapeHtml(criterion.condition)}</p>`
          : ""
      }
      <p class="criterion-answer">${escapeHtml(criterion.answer || "Не указано")}</p>
      ${
        criterion.explanation
          ? `<p class="source-line"><strong>Вывод:</strong> ${escapeHtml(criterion.explanation)}</p>`
          : ""
      }
      ${source ? `<p class="source-line">${source}</p>` : ""}
    </article>
  `;
}

function renderTableSection(tender) {
  return `
    <section class="section-card table-section">
      <div class="section-header">
        <div>
          <h2>Таблица объектов закупки</h2>
          <p class="source-line">
            ${tender.rows.length} строк · ${tender.columnsWithConditions.size} колонок с условиями
          </p>
        </div>
        <div class="table-tools">
          <input id="table-search" class="small-input" type="search" placeholder="Фильтр по таблице..." />
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>${renderTableHead(tender)}</thead>
          <tbody id="table-body">${renderTableRows(tender)}</tbody>
        </table>
      </div>
    </section>
  `;
}

function renderTableHead(tender) {
  return `
    <tr>
      ${tender.columns
        .map((column) => {
          const hasCondition = tender.columnsWithConditions.has(column);
          return `<th>${hasCondition ? '<span class="condition-dot"></span>' : ""}${escapeHtml(column)}</th>`;
        })
        .join("")}
    </tr>
  `;
}

function renderTableBody(tender) {
  const tbody = els.content.querySelector("#table-body");
  if (tbody) {
    tbody.innerHTML = renderTableRows(tender);
  }
}

function renderTableRows(tender) {
  const query = state.tableQuery.trim().toLowerCase();
  const rows = query
    ? tender.rows.filter((row) => rowMatchesQuery(row, query))
    : tender.rows;

  return rows
    .map((row) => {
      const cellsByColumn = new Map((row.cells || []).map((cell) => [cell.column, cell]));
      return `
        <tr>
          ${tender.columns.map((column) => renderTableCell(column, row, cellsByColumn.get(column))).join("")}
        </tr>
      `;
    })
    .join("");
}

function renderTableCell(column, row, cell) {
  if (column === "Номер") {
    return `<td>${escapeHtml(String(row.item_number ?? ""))}</td>`;
  }
  if (column === "Название") {
    return `
      <td>
        <div class="cell-value">${escapeHtml(row.item_name || "")}</div>
        ${renderRowSources(row)}
      </td>
    `;
  }

  const status = cell?.status || statusFromMatch(cell?.match);
  const statusClass = status ? ` status-${status}` : "";
  const meta = renderCellMeta(cell);
  return `
    <td class="${statusClass}">
      <div class="cell-value">${escapeHtml(cell?.value || "Не указано")}</div>
      ${meta}
    </td>
  `;
}

function renderCellMeta(cell) {
  if (!cell) {
    return "";
  }
  const parts = [];
  if (cell.explanation) parts.push(cell.explanation);
  if (cell.source_block_id) parts.push(`Источник: ${cell.source_block_id}`);
  if (cell.source_row !== null && cell.source_row !== undefined) parts.push(`row ${cell.source_row}`);
  return parts.length ? `<div class="cell-meta">${escapeHtml(parts.join(" · "))}</div>` : "";
}

function renderRowSources(row) {
  const ids = row.source_block_ids || [];
  if (!ids.length && !row.source_doc_id) return "";
  const text = [row.source_doc_id, ...ids].filter(Boolean).join(" · ");
  return `<div class="cell-meta">${escapeHtml(text)}</div>`;
}

function rowMatchesQuery(row, query) {
  const rowText = [
    row.item_number,
    row.item_name,
    ...(row.cells || []).flatMap((cell) => [cell.column, cell.value, cell.status, cell.explanation]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return rowText.includes(query);
}

function renderBadge(status) {
  const label = {
    matched: "matched",
    not_matched: "not matched",
    no_data: "no data",
    not_applicable: "not applicable",
    unknown: "нет условия",
  }[status] || status;
  return `<span class="badge ${escapeClass(status)}">${escapeHtml(label)}</span>`;
}

function statusFromMatch(match) {
  if (match === true) return "matched";
  if (match === false) return "not_matched";
  return null;
}

function formatSources(docs = [], sections = []) {
  const parts = [];
  if (docs.length) parts.push(`Документы: ${docs.join(", ")}`);
  if (sections.length) parts.push(`Разделы: ${sections.join(", ")}`);
  return escapeHtml(parts.join(" · "));
}

function getInitialTenderId(tenders) {
  const hashId = decodeURIComponent(window.location.hash.replace(/^#/, ""));
  if (hashId && tenders.some((tender) => tender.id === hashId)) {
    return hashId;
  }
  return tenders[0].id;
}

function renderError(message) {
  els.content.innerHTML = `
    <div class="error-state">
      <h2>Не удалось отобразить preview</h2>
      <p>${escapeHtml(message)}</p>
    </div>
  `;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeClass(value) {
  return String(value || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_");
}
