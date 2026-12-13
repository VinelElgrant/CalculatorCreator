const titleElement = document.getElementById("runCalculatorName");
const content = document.getElementById("runScenarios");
const resultSummary = document.getElementById("runComparisonResults");
const calculatorId = new URLSearchParams(window.location.search).get("id");
const calculator = calculatorId ? window.CalculatorStore.get(calculatorId) : null;

if (calculator) {
    calculator.areas = (calculator.areas || []).filter(area => area.type !== "checkbox");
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

function updateRunWeightChart(areaElement, chart, totalLabel) {
    const values = [...areaElement.querySelectorAll('[data-field-name="weight-value"]')]
        .map(input => Math.max(0, Number(input.value) || 0));
    const total = values.reduce((sum, value) => sum + value, 0);
    const formattedTotal = Number(total.toPrecision(10)).toString();
    totalLabel.textContent = `합계 ${formattedTotal}`;

    if (total === 0) {
        chart.style.background = "conic-gradient(#e8e9ef 0deg 360deg)";
        chart.setAttribute("aria-label", "가중치가 아직 지정되지 않았습니다");
        return;
    }

    const colors = ["#6558e8", "#f29a65", "#52b7a5", "#e5c34c", "#d66d8b", "#6c9fe2", "#9c75c5"];
    let angle = 0;
    const segments = values.map((value, index) => {
        const start = angle;
        angle += value / total * 360;
        return `${colors[index % colors.length]} ${start}deg ${angle}deg`;
    });
    chart.style.background = `conic-gradient(${segments.join(", ")})`;
    chart.setAttribute("aria-label", `가중치 총합 ${formattedTotal}`);
}

function createScenario(sourceDefinition, insertAfter = null) {
    const scenarioNumber = nextScenarioId++;
    const scenario = {
        id: `scenario-${scenarioNumber}`,
        name: `경우 ${scenarioNumber}`,
        definition: JSON.parse(JSON.stringify(sourceDefinition)),
        runtimeFields: new Map(),
        formulaOutputs: new Map(),
        formulaWarnings: new Map(),
        resultOutputs: new Map(),
        element: null
    };

    const insertIndex = insertAfter ? scenarios.indexOf(insertAfter) + 1 : scenarios.length;
    scenarios.splice(insertIndex, 0, scenario);
    const nextScenario = scenarios[insertIndex + 1];
    renderScenario(scenario, nextScenario?.element || null);
    renderComparisonResults();
    updateScenarioRemoveButtons();
    recalculateScenario(scenario);
}

function renderScenario(scenario, beforeElement = null) {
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
        scenario.name = scenarioName.value;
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
        renderComparisonResults();
        updateScenarioRemoveButtons();
    });
    scenarioHeader.append(scenarioName, removeScenario);
    scenarioElement.appendChild(scenarioHeader);

    const notice = document.createElement("p");
    notice.className = "run-notice";
    notice.textContent = "입력값을 바꾸면 계산 결과가 자동으로 갱신됩니다.";
    scenarioElement.appendChild(notice);

    (definition.areas || []).filter(area => area.type !== "result" && area.type !== "checkbox").forEach(area => {
        const section = document.createElement("section");
        section.className = "run-area-card";
        const heading = document.createElement("h2");
        heading.textContent = area.name || area.id;
        let weightChart = null;
        let weightTotal = null;

        if (area.type === "toggle") {
            const areaHeading = document.createElement("div");
            areaHeading.className = "run-area-heading";
            const toggleButton = document.createElement("button");
            toggleButton.type = "button";
            toggleButton.className = "area-toggle-button";
            const updateToggleButton = () => {
                const currentArea = scenario.definition.areas.find(entry => entry.id === area.id) || area;
                toggleButton.textContent = currentArea.toggleEnabled ? "ON" : "OFF";
                toggleButton.setAttribute("aria-pressed", String(Boolean(currentArea.toggleEnabled)));
                toggleButton.setAttribute("aria-label", `${currentArea.name || currentArea.id} ${currentArea.toggleEnabled ? "켜짐" : "꺼짐"}`);
            };
            updateToggleButton();
            toggleButton.addEventListener("click", () => {
                const currentArea = scenario.definition.areas.find(entry => entry.id === area.id) || area;
                currentArea.toggleEnabled = !currentArea.toggleEnabled;
                updateToggleButton();
                recalculateScenario(scenario);
                renderComparisonResults();
            });
            areaHeading.append(heading, toggleButton);
            section.appendChild(areaHeading);
        } else section.appendChild(heading);

        if (area.type === "weight") {
            const weightSummary = document.createElement("div");
            weightSummary.className = "run-weight-summary";
            weightChart = document.createElement("div");
            weightChart.className = "weight-chart run-weight-chart";
            weightChart.setAttribute("role", "img");
            weightTotal = document.createElement("span");
            weightTotal.className = "run-weight-total";
            weightSummary.append(weightChart, weightTotal);
            section.appendChild(weightSummary);
        }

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
                const label = nameLabel("label-name", "레이블");
                const input = document.createElement("input");

                input.type = "number";
                input.value = nameFor("label-default-value") || "0";
                input.setAttribute("aria-label", `${item.id} 입력값`);

                row.appendChild(label);
                registerNamedField(scenario, item, row, "label-default-value", input);
            }
            else if (area.type === "color") {
                const label = nameLabel("option-name", "색상");
                const input = document.createElement("input");

                input.type = "color";
                input.value = nameFor("color-value") || "#39c5bb";
                input.setAttribute("aria-label", `${item.id} 색상 선택`);

                row.appendChild(label);
                registerNamedField(scenario, item, row, "color-value", input);
            }
            else if (area.type === "percent") {
                const label = nameLabel("option-name", "퍼센트");
                const input = document.createElement("input");

                input.type = "number";
                input.min = "0";
                input.max = "100";
                input.value = nameFor("percent-value") || "0";
                input.setAttribute("aria-label", `${item.id} 퍼센트 입력`);

                row.appendChild(label);
                registerNamedField(scenario, item, row, "percent-value", input);
                row.appendChild(document.createTextNode("%"));
            }
            else if (area.type === "slider") {
                const label = nameLabel("option-name", "슬라이더");
                const input = document.createElement("input");
                const output = document.createElement("output");

                input.type = "range";
                input.min = nameFor("range-min") || "0";
                input.max = nameFor("range-max") || "100";
                input.value = nameFor("range-value") || input.min;
                input.setAttribute("aria-label", `${item.id} 슬라이더`);
                output.className = "run-input-value";
                output.textContent = input.value;

                row.appendChild(label);
                registerNamedField(scenario, item, row, "range-value", input);
                input.addEventListener("input", () => { output.textContent = input.value; });
                row.appendChild(output);
            }
            else if (area.type === "select") {
                const label = nameLabel("option-name", "선택");
                const select = document.createElement("select");

                nameFor("select-options").split(/\r?\n/).map(value => value.trim()).filter(Boolean).forEach(value => {
                    const option = document.createElement("option");
                    option.value = value;
                    option.textContent = value;
                    select.appendChild(option);
                });
                select.value = nameFor("select-default");
                select.setAttribute("aria-label", `${item.id} 선택`);

                row.appendChild(label);
                registerNamedField(scenario, item, row, "select-default", select);
            }
            else if (area.type === "radio") {
                const label = nameLabel("option-name", "라디오");
                const choice = document.createElement("input");
                const storedChoice = (item.fields || []).find(field => field.type === "radio");

                choice.type = "radio";
                choice.checked = Boolean(storedChoice?.checked);
                if (area.type === "radio") choice.name = `run-radio-${scenario.id}-${area.id}`;
                choice.setAttribute("aria-label", `${item.id} ${nameFor("option-name") || "라디오"}`);

                row.appendChild(label);
                registerNamedField(scenario, item, row, storedChoice?.name || "", choice);
            }
            else if (["formula", "toggle", "individual-toggle"].includes(area.type)) {
                const title = document.createElement("span");
                const isToggleArea = ["toggle", "individual-toggle"].includes(area.type);
                const value = document.createElement("output");
                const warning = createRunWarning();
                const itemToggleButton = isToggleArea && area.type === "individual-toggle"
                    ? document.createElement("button")
                    : null;

                title.textContent = `${nameFor(isToggleArea ? "option-name" : "formula-name") || (isToggleArea ? "효과" : "계산식")} = `;
                value.className = "run-formula-value";
                value.textContent = "0";

                if (itemToggleButton) {
                    itemToggleButton.type = "button";
                    itemToggleButton.className = "area-toggle-button item-toggle-button";
                    const updateItemToggleButton = () => {
                        const currentArea = scenario.definition.areas.find(entry => entry.id === area.id) || area;
                        const currentItem = currentArea.items.find(entry => entry.id === item.id) || item;
                        itemToggleButton.textContent = currentItem.toggleEnabled ? "ON" : "OFF";
                        itemToggleButton.setAttribute("aria-pressed", String(Boolean(currentItem.toggleEnabled)));
                        itemToggleButton.setAttribute(
                            "aria-label",
                            `${currentItem.id} ${nameFor("option-name") || "항목"} ${currentItem.toggleEnabled ? "켜짐" : "꺼짐"}`
                        );
                    };
                    updateItemToggleButton();
                    itemToggleButton.addEventListener("click", () => {
                        const currentArea = scenario.definition.areas.find(entry => entry.id === area.id) || area;
                        const currentItem = currentArea.items.find(entry => entry.id === item.id) || item;
                        currentItem.toggleEnabled = !currentItem.toggleEnabled;
                        updateItemToggleButton();
                        recalculateScenario(scenario);
                        renderComparisonResults();
                    });
                }
                if (itemToggleButton) row.append(warning, title, itemToggleButton, value);
                else row.append(warning, title, value);
                const expressionName = isToggleArea
                    ? ((area.type === "individual-toggle" ? item.toggleEnabled : area.toggleEnabled)
                        ? "toggle-on-expression"
                        : "toggle-off-expression")
                    : "formula-expression";
                scenario.formulaOutputs.set(item.id, {
                    element: value,
                    expression: getField(item, expressionName).value || "",
                    areaId: area.id,
                    itemId: item.id
                });
                scenario.formulaWarnings.set(item.id, warning);
            }
            else if (area.type === "weight") {
                const label = nameLabel("option-name", "가중치");
                const input = document.createElement("input");

                input.type = "number";
                input.min = "0";
                input.step = "any";
                input.value = nameFor("weight-value") || "0";
                input.setAttribute("aria-label", `${item.id} 가중치`);

                row.appendChild(label);
                registerNamedField(scenario, item, row, "weight-value", input);
                input.addEventListener("input", () => updateRunWeightChart(section, weightChart, weightTotal));
            }
            section.appendChild(row);
        });

        if (weightChart && weightTotal) updateRunWeightChart(section, weightChart, weightTotal);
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
    content.insertBefore(scenarioElement, beforeElement);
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
            if (input.type === "radio") storedField.checked = input.checked;
            else storedField.value = input.value;
        });
    }));

    scenario.definition = current;
    scenario.formulaOutputs.forEach(output => {
        if (!output.areaId) return;
        const area = current.areas.find(entry => entry.id === output.areaId);
        const item = area?.items.find(entry => entry.id === output.itemId);
        const isToggleArea = ["toggle", "individual-toggle"].includes(area?.type);
        const toggleEnabled = area?.type === "individual-toggle" ? item?.toggleEnabled : area?.toggleEnabled;
        const expressionName = isToggleArea
            ? (toggleEnabled ? "toggle-on-expression" : "toggle-off-expression")
            : "formula-expression";
        output.expression = getField(item || {}, expressionName).value || "";
    });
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
    scenarios.forEach(scenario => {
        const heading = document.createElement("th");
        heading.scope = "col";
        const headingContent = document.createElement("div");
        headingContent.className = "run-result-heading";
        const scenarioLabel = document.createElement("span");
        scenarioLabel.textContent = scenario.name;
        const addScenario = document.createElement("button");
        addScenario.type = "button";
        addScenario.className = "add-scenario-button";
        addScenario.textContent = "+";
        addScenario.setAttribute("aria-label", `${scenario.name}을 복사해 경우 추가`);
        addScenario.title = `${scenario.name} 복사해 경우 추가`;
        addScenario.addEventListener("click", () => createScenario(scenario.definition, scenario));
        headingContent.append(scenarioLabel, addScenario);
        heading.appendChild(headingContent);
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
        scenarios.forEach(scenario => {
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
    scenarios.forEach(recalculateScenario);
}

function updateScenarioRemoveButtons() {
    scenarios.forEach(scenario => {
        const remove = scenario.element?.querySelector(".remove-scenario-button");
        if (remove) remove.disabled = scenarios.length <= 1;
    });
}
