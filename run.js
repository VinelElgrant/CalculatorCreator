const titleElement = document.getElementById("runCalculatorName");
const content = document.getElementById("runScenarios");
const resultSummary = document.getElementById("runComparisonResults");
const modeControls = document.getElementById("runModeControls");
const comparisonModeButton = document.getElementById("comparisonModeButton");
const addScenarioButton = document.getElementById("addScenarioButton");
const calculatorId = new URLSearchParams(window.location.search).get("id");
const calculator = calculatorId ? window.CalculatorStore.get(calculatorId) : null;
if (calculator) {
    calculator.areas?.forEach(area => {
        const legacyFormulaLabel = area.type === "label" && (area.items || []).some(item =>
            (item.fields || []).some(field => field.name === "formula-expression")
        );
        if (!legacyFormulaLabel) return;
        area.type = "formula";
        area.items.forEach(item => item.fields.forEach(field => {
            if (field.name === "label-name") field.name = "formula-name";
        }));
    });
}
const scenarios = [];
let nextScenarioId = 1;
let comparisonMode = false;

function registerRuntimeField(scenario, itemId, fieldName, input) {
    if (!scenario.runtimeFields.has(itemId)) scenario.runtimeFields.set(itemId, new Map());
    scenario.runtimeFields.get(itemId).set(fieldName, input);
}

function validateRunInput(event) {
    const input = event.target;
    if (!(input instanceof HTMLElement) || !input.matches("input, textarea, select")) return;
    const invalid = window.CalculatorFormula.isInputInvalid(input);
    input.classList.toggle("input-invalid", invalid);
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    const scenarioElement = input.closest(".run-scenario");
    const scenario = scenarios.find(item => item.id === scenarioElement?.dataset.scenarioId);
    if (scenario) recalculateScenario(scenario);
}

content.addEventListener("input", validateRunInput);
content.addEventListener("change", validateRunInput);

if (!calculator) {
    titleElement.textContent = "계산기를 찾을 수 없습니다";
} else {
    titleElement.textContent = calculator.title;
    modeControls.hidden = false;
    createScenario(calculator);
}

function getField(item, className) {
    return (item.fields || []).find(field => field.name === className) || {};
}

function registerNamedField(scenario, item, row, fieldName, input) {
    input.dataset.fieldName = fieldName;
    row.appendChild(input);
    registerRuntimeField(scenario, item.id, fieldName, input);
}

function createRunWarning() {
    const warning = document.createElement("span");
    warning.className = "result-error-indicator";
    warning.hidden = true;
    warning.setAttribute("role", "img");
    return warning;
}

function createScenario(sourceDefinition) {
    const scenario = {
        id: `scenario-${nextScenarioId++}`,
        name: `경우 ${scenarios.length + 1}`,
        definition: JSON.parse(JSON.stringify(sourceDefinition)),
        runtimeFields: new Map(),
        formulaOutputs: new Map(),
        formulaWarnings: new Map(),
        resultOutputs: new Map(),
        element: null
    };
    scenarios.push(scenario);
    renderScenario(scenario);
    renderComparisonResults();
    updateScenarioControls();
    recalculateScenario(scenario);
}

function renderScenario(scenario) {
    const definition = scenario.definition;
    const scenarioElement = document.createElement("section");
    scenarioElement.className = "run-scenario";
    scenarioElement.dataset.scenarioId = scenario.id;
    scenario.element = scenarioElement;

    const scenarioHeader = document.createElement("div");
    scenarioHeader.className = "run-scenario-header";
    const scenarioName = document.createElement("input");
    scenarioName.type = "text";
    scenarioName.className = "run-scenario-name";
    scenarioName.value = scenario.name;
    scenarioName.setAttribute("aria-label", "경우 이름");
    scenarioName.addEventListener("input", () => {
        scenario.name = scenarioName.value || `경우 ${scenarios.indexOf(scenario) + 1}`;
        renderComparisonResults();
    });
    const removeScenario = document.createElement("button");
    removeScenario.type = "button";
    removeScenario.className = "remove-scenario-button";
    removeScenario.textContent = "경우 삭제";
    removeScenario.addEventListener("click", () => {
        if (scenarios.length <= 1) return;
        const index = scenarios.indexOf(scenario);
        if (index >= 0) scenarios.splice(index, 1);
        scenarioElement.remove();
        scenarios.forEach((entry, rowIndex) => {
            if (entry.name.startsWith("경우 ")) {
                entry.name = `경우 ${rowIndex + 1}`;
                const nameInput = entry.element.querySelector(".run-scenario-name");
                if (nameInput) nameInput.value = entry.name;
            }
        });
        renderComparisonResults();
        updateScenarioControls();
    });
    scenarioHeader.append(scenarioName, removeScenario);
    scenarioElement.appendChild(scenarioHeader);

    const notice = document.createElement("p");
    notice.className = "run-notice";
    notice.textContent = "입력값을 바꾸면 계산 결과가 자동으로 갱신됩니다.";
    scenarioElement.appendChild(notice);

    (definition.areas || []).filter(area => area.type !== "result").forEach(area => {
        const section = document.createElement("section");
        section.className = "run-area-card";
        const heading = document.createElement("h2");
        heading.textContent = area.name || area.id;
        section.appendChild(heading);

        (area.items || []).forEach(item => {
            const row = document.createElement("div");
            row.className = "run-item";
            row.dataset.itemId = item.id;
            const identifier = document.createElement("span");
            identifier.className = "run-item-id";
            identifier.textContent = `${item.id}:`;
            row.appendChild(identifier);
            const nameFor = fieldName => getField(item, fieldName).value || "";
            const nameLabel = (fieldName, fallback) => {
                const label = document.createElement("label");
                label.textContent = nameFor(fieldName) || fallback;
                return label;
            };

            if (area.type === "label") {
                row.appendChild(nameLabel("label-name", "레이블"));
                const input = document.createElement("input");
                input.type = "number";
                input.value = nameFor("label-default-value") || "0";
                input.setAttribute("aria-label", `${item.id} 입력값`);
                registerNamedField(scenario, item, row, "label-default-value", input);
            } else if (area.type === "color") {
                row.appendChild(nameLabel("option-name", "색상"));
                const input = document.createElement("input");
                input.type = "color";
                input.value = nameFor("color-value") || "#39c5bb";
                input.setAttribute("aria-label", `${item.id} 색상 선택`);
                registerNamedField(scenario, item, row, "color-value", input);
            } else if (area.type === "percent") {
                row.appendChild(nameLabel("option-name", "퍼센트"));
                const input = document.createElement("input");
                input.type = "number";
                input.min = "0";
                input.max = "100";
                input.value = nameFor("percent-value") || "0";
                input.setAttribute("aria-label", `${item.id} 퍼센트 입력`);
                registerNamedField(scenario, item, row, "percent-value", input);
                row.appendChild(document.createTextNode("%"));
            } else if (area.type === "slider") {
                row.appendChild(nameLabel("option-name", "슬라이더"));
                const input = document.createElement("input");
                input.type = "range";
                input.min = nameFor("range-min") || "0";
                input.max = nameFor("range-max") || "100";
                input.value = nameFor("range-value") || input.min;
                input.setAttribute("aria-label", `${item.id} 슬라이더`);
                registerNamedField(scenario, item, row, "range-value", input);
                const output = document.createElement("output");
                output.className = "run-input-value";
                output.textContent = input.value;
                input.addEventListener("input", () => { output.textContent = input.value; });
                row.appendChild(output);
            } else if (area.type === "select") {
                row.appendChild(nameLabel("option-name", "선택"));
                const select = document.createElement("select");
                nameFor("select-options").split(/\r?\n/).map(value => value.trim()).filter(Boolean).forEach(value => {
                    const option = document.createElement("option");
                    option.value = value;
                    option.textContent = value;
                    select.appendChild(option);
                });
                select.value = nameFor("select-default");
                select.setAttribute("aria-label", `${item.id} 선택`);
                registerNamedField(scenario, item, row, "select-default", select);
            } else if (["checkbox", "radio", "toggle"].includes(area.type)) {
                row.appendChild(nameLabel("option-name", area.type));
                const choice = document.createElement("input");
                choice.type = area.type === "toggle" ? "checkbox" : area.type;
                const storedChoice = (item.fields || []).find(field => field.type === "checkbox" || field.type === "radio");
                choice.checked = Boolean(storedChoice?.checked);
                if (area.type === "radio") choice.name = `run-radio-${scenario.id}-${area.id}`;
                choice.setAttribute("aria-label", `${item.id} ${nameFor("option-name") || area.type}`);
                registerNamedField(scenario, item, row, storedChoice?.name || "", choice);
                if (area.type === "checkbox") {
                    const limit = Number(area.checkboxSelectionLimit);
                    if (Number.isInteger(limit) && limit > 0) {
                        choice.addEventListener("change", () => {
                            if (choice.checked && section.querySelectorAll("input[type='checkbox']:checked").length > limit) {
                                choice.checked = false;
                            }
                        });
                    }
                }
            } else if (area.type === "formula") {
                const title = document.createElement("span");
                title.textContent = `${nameFor("formula-name") || "계산식"} = `;
                const value = document.createElement("output");
                value.className = "run-formula-value";
                value.textContent = "0";
                const warning = createRunWarning();
                row.append(warning, title, value);
                scenario.formulaOutputs.set(item.id, { element: value, expression: nameFor("formula-expression") });
                scenario.formulaWarnings.set(item.id, warning);
            } else if (area.type === "weight") {
                row.appendChild(nameLabel("option-name", "가중치"));
                const input = document.createElement("input");
                input.type = "range";
                input.min = "0";
                input.max = "100";
                input.value = nameFor("weight-value") || "0";
                input.setAttribute("aria-label", `${item.id} 가중치`);
                registerNamedField(scenario, item, row, "weight-value", input);
                const output = document.createElement("output");
                output.className = "run-input-value";
                output.textContent = `${input.value}%`;
                input.addEventListener("input", () => { output.textContent = `${input.value}%`; });
                row.appendChild(output);
            }
            section.appendChild(row);
        });
        scenarioElement.appendChild(section);
    });

    const results = (definition.areas || []).find(area => area.type === "result");
    (results?.items || []).forEach(item => {
        scenario.resultOutputs.set(item.id, {
            name: getField(item, "result-name").value || "결과",
            unit: getField(item, "result-unit").value || "",
            expression: getField(item, "result-expression").value || "",
            element: null,
            warning: null
        });
    });
    content.appendChild(scenarioElement);
}

function recalculateScenario(scenario) {
    if (!calculator || !scenario) return;
    const current = JSON.parse(JSON.stringify(scenario.definition));
    current.areas.forEach(area => (area.items || []).forEach(item => {
        const liveItemFields = scenario.runtimeFields.get(item.id);
        if (!liveItemFields) return;
        liveItemFields.forEach((input, fieldName) => {
            const storedField = (item.fields || []).find(field => field.name === fieldName);
            if (!storedField) return;
            if (input.type === "checkbox" || input.type === "radio") storedField.checked = input.checked;
            else storedField.value = input.value;
        });
    }));
    scenario.definition = current;
    const calculation = window.CalculatorFormula.calculateCalculator(current);
    const formatValue = value => Number.isFinite(value)
        ? (Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(10))))
        : "—";
    scenario.formulaOutputs.forEach(({ element, expression }, id) => {
        element.textContent = expression.trim() ? formatValue(calculation.values[id]) : "0";
        const warning = scenario.formulaWarnings.get(id);
        const error = calculation.errors[id];
        const invalid = Boolean(expression.trim()) && window.CalculatorFormula.isFormulaInvalid({
            value: calculation.values[id],
            syntaxError: Boolean(error)
        });
        const message = invalid ? error?.message || "계산 결과가 유효하지 않습니다." : "";
        warning.hidden = !message;
        warning.title = message;
        warning.setAttribute("aria-label", message || "수식 오류 없음");
    });
    scenario.resultOutputs.forEach(({ element, unit, expression, warning }, id) => {
        if (!element) return;
        const value = expression.trim() ? formatValue(calculation.values[id]) : "0";
        element.textContent = `= ${value}${unit ? ` ${unit}` : ""}`;
        const error = calculation.errors[id];
        const invalid = Boolean(expression.trim()) && window.CalculatorFormula.isFormulaInvalid({
            value: calculation.values[id],
            syntaxError: Boolean(error)
        });
        const message = invalid ? error?.message || "계산 결과가 유효하지 않습니다." : "";
        warning.hidden = !message;
        warning.title = message;
        warning.setAttribute("aria-label", message || "수식 오류 없음");
    });
}

function visibleScenarios() {
    return comparisonMode ? scenarios : scenarios.slice(0, 1);
}

function renderComparisonResults() {
    resultSummary.replaceChildren();
    const resultArea = (calculator?.areas || []).find(area => area.type === "result");
    if (!resultArea) {
        resultSummary.hidden = true;
        return;
    }
    resultSummary.hidden = false;
    const table = document.createElement("table");
    table.className = "run-results-table";
    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");
    const metricHeading = document.createElement("th");
    metricHeading.scope = "col";
    metricHeading.textContent = resultArea.name || "계산 결과";
    headerRow.appendChild(metricHeading);
    const shownScenarios = visibleScenarios();
    shownScenarios.forEach(scenario => {
        const heading = document.createElement("th");
        heading.scope = "col";
        heading.textContent = scenario.name;
        headerRow.appendChild(heading);
    });
    head.appendChild(headerRow);
    table.appendChild(head);

    const body = document.createElement("tbody");
    (resultArea.items || []).forEach(item => {
        const row = document.createElement("tr");
        const label = document.createElement("th");
        label.scope = "row";
        label.textContent = `${item.id.slice(1)}: ${getField(item, "result-name").value || "결과"}`;
        row.appendChild(label);
        shownScenarios.forEach(scenario => {
            const cell = document.createElement("td");
            const warning = createRunWarning();
            const value = document.createElement("output");
            value.className = "run-result-value";
            const result = scenario.resultOutputs.get(item.id);
            if (result) {
                result.element = value;
                result.warning = warning;
            }
            cell.append(warning, value);
            row.appendChild(cell);
        });
        body.appendChild(row);
    });
    table.appendChild(body);
    resultSummary.appendChild(table);
    shownScenarios.forEach(recalculateScenario);
}

function updateScenarioControls() {
    content.classList.toggle("is-comparing", comparisonMode);
    resultSummary.classList.toggle("is-comparing", comparisonMode);
    comparisonModeButton.textContent = comparisonMode ? "단일 경우 보기" : "여러 경우 비교";
    addScenarioButton.hidden = !comparisonMode;
    scenarios.forEach(scenario => {
        const remove = scenario.element?.querySelector(".remove-scenario-button");
        if (remove) remove.disabled = scenarios.length <= 1;
    });
}

comparisonModeButton.addEventListener("click", () => {
    comparisonMode = !comparisonMode;
    updateScenarioControls();
    renderComparisonResults();
});

addScenarioButton.addEventListener("click", () => {
    const source = scenarios[scenarios.length - 1]?.definition || calculator;
    createScenario(source);
    updateScenarioControls();
});
