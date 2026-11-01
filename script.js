const elementType = document.getElementById("elementType");
const addButton = document.getElementById("addElementButton");
const elementContainer = document.getElementById("elementContainer");
const emptyState = document.getElementById("emptyState");
const elementSummary = document.getElementById("elementSummary");
const areaSummary = document.getElementById("areaSummary");
const saveCalculatorButton = document.getElementById("saveCalculatorButton");
const saveStatus = document.getElementById("saveStatus");
const calculatorNameInput = document.getElementById("calculatorName");

const DEFAULT_AREA_COUNT = 2;
const RESULT_DEFAULT_COUNT = 1;
const MAX_COUNT = 16;
const areas = [];
const expandedChoiceAreas = new Set();
let nextAreaNumber = 0;
let currentCalculatorId = null;

const typeNames = {
    label: "값 입력 (레이블)",
    formula: "수식 입력",
    slider: "범위 슬라이더",
    radio: "라디오 버튼",
    checkbox: "체크박스",
    toggle: "ON/OFF 토글",
    weight: "가중치 그래프",
    color: "컬러 영역",
    result: "계산 결과"
};

function makeAreaId(number) {
    let id = "";
    let value = number + 1;
    while (value > 0) {
        value--;
        id = String.fromCharCode(65 + (value % 26)) + id;
        value = Math.floor(value / 26);
    }
    return id;
}

function getMinimumCount(area) {
    let minimum = 1;
    [...area.container.children].forEach((row, index) => {
        if (row.dataset.modified === "true") minimum = Math.max(minimum, index + 1);
    });
    return minimum;
}

function syncCountControls(area) {
    const minimum = getMinimumCount(area);
    area.countInput.min = String(minimum);
    area.countSlider.min = String(minimum);
    area.countInput.value = String(area.count);
    area.countSlider.value = String(area.count);
}

function refreshFormulaWarnings() {
    const calculation = window.CalculatorFormula.calculateCalculator({ areas: areas.map(getAreaSnapshot) });
    areas.filter(area => ["formula", "checkbox", "radio"].includes(area.type) || area.isResult).forEach(area => {
        [...area.container.children].forEach(row => {
            const expression = row.querySelector(".formula-expression, .result-expression")?.value || "";
            const value = calculation.values[row.dataset.elementId];
            const error = calculation.errors[row.dataset.elementId];
            const displayValue = Number.isFinite(value)
                ? (Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(10))))
                : "—";
            const formulaValue = row.querySelector(".formula-value");
            const resultValue = row.querySelector(".result-value");
            if (formulaValue) formulaValue.textContent = expression.trim() ? displayValue : "0";
            if (resultValue) {
                const resultDisplay = expression.trim() ? displayValue : "0";
                resultValue.value = resultDisplay;
                resultValue.setAttribute("aria-label", `${row.dataset.elementId} 계산 결과, ${resultDisplay}`);
            }
            const warning = row.querySelector(".result-error-indicator");
            if (!warning) return;
            const invalid = Boolean(expression.trim()) && window.CalculatorFormula.isFormulaInvalid({
                value,
                syntaxError: Boolean(error)
            });
            const message = invalid ? error?.message || "계산 결과가 유효하지 않습니다." : "";
            warning.hidden = !message;
            warning.title = message;
            warning.setAttribute("aria-label", message || "수식 오류 없음");
        });
    });
}

function getFormulaReferenceEntries(excludedReference = "", currentNodeId = "") {
    const currentCalculation = window.CalculatorFormula.calculateCalculator({ areas: areas.map(getAreaSnapshot) });
    const computedRows = areas.filter(area => area.isResult || ["formula", "checkbox", "radio"].includes(area.type))
        .flatMap(area => [...area.container.children]);
    const computedIds = new Set(computedRows.map(row => row.dataset.elementId));
    const dependencies = new Map();
    computedRows.forEach(row => {
        const expression = row.querySelector(".result-expression, .formula-expression")?.value || "";
        const references = [...expression.matchAll(/#(\d+)/g)].map(match => `=${match[1]}`);
        areas.filter(area => !area.isResult).forEach(area => {
            const pattern = new RegExp(`(^|[^A-Za-z0-9_])(${area.id}\\d+)(?=$|[^A-Za-z0-9_])`, "g");
            for (const match of expression.matchAll(pattern)) {
                if (match[2] === `${area.id}0` && ["checkbox", "radio"].includes(area.type)) {
                    references.push(...[...area.container.children].map(choiceRow => choiceRow.dataset.elementId));
                } else references.push(match[2]);
            }
        });
        dependencies.set(row.dataset.elementId, references.filter(reference => computedIds.has(reference)));
    });
    const wouldCreateCycle = reference => {
        const targetId = reference.startsWith("#") ? `=${reference.slice(1)}` : reference;
        if (!currentNodeId || targetId === currentNodeId || !dependencies.has(targetId)) return false;
        const visited = new Set();
        const reachesCurrent = node => {
            if (node === currentNodeId) return true;
            if (visited.has(node)) return false;
            visited.add(node);
            return (dependencies.get(node) || []).some(reachesCurrent);
        };
        return reachesCurrent(targetId);
    };

    const entries = areas.flatMap(area => [...area.container.children].map(row => {
        const valueOf = selector => row.querySelector(selector)?.value?.trim() || "";
        const itemName = area.isResult
            ? valueOf(".result-name") || "결과"
            : valueOf(".label-name, .option-name, .formula-name") || area.name;
        const reference = area.isResult
            ? `#${row.dataset.elementId.slice(1)}`
            : row.dataset.elementId;
        let value = "—";
        if (area.isResult) {
            const unit = valueOf(".result-unit");
            value = `${valueOf(".result-value") || "0"}${unit ? ` ${unit}` : ""}`;
        } else if (area.type === "label") value = valueOf(".label-default-value") || "0";
        else if (area.type === "formula") value = row.querySelector(".formula-value")?.textContent?.trim() || "0";
        else if (area.type === "slider") value = valueOf(".range-value") || "0";
        else if (area.type === "percent") value = `${valueOf(".percent-value") || "0"}%`;
        else if (area.type === "select") value = valueOf(".select-default") || "0";
        else if (area.type === "weight") value = `${valueOf(".weight-value") || "0"}%`;
        else if (area.type === "color") value = valueOf(".color-value") || "#39c5bb";
        else if (["radio", "checkbox", "toggle"].includes(area.type)) {
            const choice = row.querySelector("input[type='checkbox'], input[type='radio']");
            value = row.querySelector(".formula-value")?.textContent?.trim() || (choice?.checked ? "0" : "0");
        }
        const indicator = row.querySelector(".result-error-indicator");
        const warnings = [];
        if (indicator && !indicator.hidden) warnings.push(indicator.title || indicator.getAttribute("aria-label"));
        if (wouldCreateCycle(reference)) warnings.push("이 항목을 참조하면 순환 참조가 발생합니다.");
        return {
            name: itemName,
            reference,
            value,
            group: area.isResult ? "result" : area.id,
            color: area.isResult ? "#39c5bb" : `hsl(${area.colorHue} 47.06% 68%)`,
            warning: warnings.filter(Boolean).join(" · ")
        };
    })).filter(entry => entry.reference !== excludedReference);
    areas.filter(area => ["checkbox", "radio"].includes(area.type)).forEach(area => {
        const reference = `${area.id}0`;
        if ([...area.container.children].some(row => row.dataset.elementId === excludedReference)) return;
        if (reference === excludedReference) return;
        const value = currentCalculation.values[reference];
        entries.push({ name: `${area.name} 선택값`, reference, value: Number.isFinite(value) ? String(value) : "—", group: area.id, color: `hsl(${area.colorHue} 47.06% 68%)`, warning: currentCalculation.errors[reference]?.message || "" });
    });
    return entries;
}

function refreshFormulaKeyboards() {
    elementContainer.querySelectorAll(".formula-editor-shell").forEach(wrapper => wrapper._refreshReferences?.());
}

function createFormulaEditor(area, id, className, ariaLabel, placeholder) {
    const wrapper = document.createElement("div");
    wrapper.className = "formula-editor-shell";
    const editor = document.createElement("div");
    editor.className = "formula-editor";
    const highlight = document.createElement("pre");
    highlight.className = "formula-highlight";
    highlight.setAttribute("aria-hidden", "true");
    const code = document.createElement("code");
    highlight.appendChild(code);

    const textarea = document.createElement("textarea");
    textarea.className = className;
    textarea.rows = 1;
    textarea.placeholder = placeholder;
    textarea.setAttribute("aria-label", ariaLabel);
    const renderHighlight = () => {
        const text = textarea.value;
        const segments = [];
        const autoTokens = [];
        const reservedPattern = /\b(?:PI|E|TAU|NaN|Infinity|abs|pow|exp|sqrt|min|max|avg|log10|log2|ln|log)\b/gi;
        const symbolPattern = /[πτ]/g;
        for (const match of text.matchAll(reservedPattern)) {
            autoTokens.push({ start: match.index, end: match.index + match[0].length, color: "#39c5bb" });
        }
        for (const match of text.matchAll(symbolPattern)) {
            autoTokens.push({ start: match.index, end: match.index + match[0].length, color: "#39c5bb" });
        }
        areas.filter(candidate => !candidate.isResult).forEach(candidate => {
            const tokenPattern = new RegExp(`(^|[^A-Za-z0-9_])(${candidate.id}\\d+)(?=$|[^A-Za-z0-9_])`, "g");
            for (const match of text.matchAll(tokenPattern)) {
                const start = match.index + match[1].length;
                autoTokens.push({ start, end: start + match[2].length, color: `hsl(${candidate.colorHue} 47.06% 68%)` });
            }
        });
        const resultReferences = /#\d+/g;
        for (const match of text.matchAll(resultReferences)) {
            autoTokens.push({ start: match.index, end: match.index + match[0].length, color: "#39c5bb" });
        }
        autoTokens.forEach(token => segments.push(token));
        const boundaries = new Set([0, text.length]);
        segments.forEach(token => { boundaries.add(token.start); boundaries.add(token.end); });
        const points = [...boundaries].filter(point => point >= 0 && point <= text.length).sort((a, b) => a - b);
        let html = "";
        for (let index = 0; index < points.length - 1; index++) {
            const start = points[index];
            const end = points[index + 1];
            const token = segments.find(candidate => candidate.start <= start && candidate.end >= end);
            const escaped = text.slice(start, end).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
            html += token ? `<span style="color:${token.color}">${escaped}</span>` : escaped;
        }
        code.innerHTML = html || " ";
        highlight.scrollTop = textarea.scrollTop;
        highlight.scrollLeft = textarea.scrollLeft;
        editor.style.height = `${Math.max(39, textarea.scrollHeight)}px`;
    };

    textarea.addEventListener("scroll", () => {
        highlight.scrollTop = textarea.scrollTop;
        highlight.scrollLeft = textarea.scrollLeft;
    });
    textarea.addEventListener("input", () => {
        renderHighlight();
    });
    wrapper._refreshHighlight = renderHighlight;
    wrapper._syncText = renderHighlight;
    const keyboard = document.createElement("div");
    keyboard.className = "formula-keyboard";
    keyboard.setAttribute("aria-label", "수식 입력 키보드");
    const keyPanel = document.createElement("div");
    keyPanel.className = "formula-key-panel";
    const referencePanel = document.createElement("div");
    referencePanel.className = "formula-reference-panel";
    const referenceHeading = document.createElement("h3");
    referenceHeading.textContent = "참조 항목";
    const referenceList = document.createElement("div");
    referenceList.className = "formula-reference-list";
    const referenceFormat = document.createElement("div");
    referenceFormat.className = "formula-reference-format";
    referenceFormat.textContent = "이름 : 참조명 : 값";
    referencePanel.append(referenceHeading, referenceFormat, referenceList);
    const insertionGroups = [
        { title: "상수", keys: [["π", "PI", 2, true], ["e", "e", 1, true]] },
        { title: "함수", keys: [
            ["sqrt", "sqrt()", 5, true], ["pow", "pow(, )", 4, true], ["exp", "pow(e, )", 7, true],
            ["abs", "abs()", 4, true], ["min", "min(, )", 4, true], ["max", "max(, )", 4, true],
            ["avg", "avg(, )", 4, true], ["log10", "log(10, )", 8, true], ["log2", "log(2, )", 7, true],
            ["ln", "log(e, )", 7, true]
        ] },
        { title: "연산", keys: [
            ["()", "()", 1, true], ["^", "^()", 2, false], ["%", "%()", 2, false],
            ["+", "+()", 2, false], ["-", "-()", 2, false], ["*", "*()", 2, false],
            ["/", "/()", 2, false], [".", ".", 1, false]
        ] },
        { title: "조건", keys: [
            ["<", "<", 1, false], [">", ">", 1, false], ["≤", "<=", 2, false], ["≥", ">=", 2, false],
            ["=", "=", 1, false], ["≠", "!=", 2, false], ["!", "!", 1, false], ["if", "if(,,)", 3, true]
        ] }
    ];
    const keyDescriptions = {
        sqrt: "제곱근을 계산합니다. 예: sqrt(9) = 3",
        pow: "거듭제곱을 계산합니다. 첫째 칸은 밑, 둘째 칸은 지수입니다.",
        exp: "자연상수 e를 밑으로 하는 거듭제곱입니다. pow(e, 지수) 형식으로 입력합니다.",
        abs: "절댓값을 구합니다. 예: abs(-3) = 3",
        min: "두 값 중 작은 값을 반환합니다. 예: min(3, 7) = 3",
        max: "두 값 중 큰 값을 반환합니다. 예: max(3, 7) = 7",
        avg: "두 값의 산술 평균을 반환합니다. 예: avg(3, 7) = 5",
        log10: "상용로그를 계산합니다. log(10, 값) 형식으로 입력합니다.",
        log2: "밑이 2인 로그를 계산합니다. log(2, 값) 형식으로 입력합니다.",
        ln: "자연로그를 계산합니다. log(e, 값) 형식으로 입력합니다.",
        "π": "원주율 상수 PI를 입력합니다.",
        e: "자연상수 e를 입력합니다.",
        "()": "괄호를 입력하고 안쪽에 커서를 둡니다. 계산 순서를 묶을 때 사용합니다.",
        "<": "왼쪽 값이 오른쪽 값보다 작은지 비교합니다.",
        ">": "왼쪽 값이 오른쪽 값보다 큰지 비교합니다.",
        "≤": "왼쪽 값이 오른쪽 값 이하인지 비교합니다.",
        "≥": "왼쪽 값이 오른쪽 값 이상인지 비교합니다.",
        "=": "두 값이 같은지 비교하거나 등호를 입력합니다.",
        "≠": "두 값이 서로 다른지 비교합니다.",
        "!": "조건의 참/거짓을 반대로 바꿉니다.",
        if: "조건에 따라 두 값 중 하나를 선택합니다. if(조건, 참일 때, 거짓일 때)",
        "^": "거듭제곱 연산자입니다. 예: 2^3",
        "%": "나머지를 계산합니다. 예: 7%3 = 1",
        "+": "두 값을 더합니다.",
        "-": "오른쪽 값을 왼쪽 값에서 뺍니다.",
        "*": "두 값을 곱합니다.",
        "/": "왼쪽 값을 오른쪽 값으로 나눕니다.",
        ".": "소수점 기호를 입력합니다."
    };
    const insertAtCursor = (insertion, cursorOffset, startsOperand) => {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const precedingText = textarea.value.slice(0, start);
        const previousCharacter = precedingText.match(/\S(?=\s*$)/)?.[0] || "";
        const needsMultiply = startsOperand && /[A-Za-z0-9_)πτ]/.test(previousCharacter);
        textarea.setRangeText(`${needsMultiply ? "*" : ""}${insertion}`, start, end, "start");
        const cursor = start + (needsMultiply ? 1 : 0) + cursorOffset;
        textarea.focus();
        textarea.setSelectionRange(cursor, cursor);
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
    };
    insertionGroups.forEach(group => {
        const groupElement = document.createElement("section");
        groupElement.className = "formula-key-group";
        const grid = document.createElement("div");
        grid.className = "formula-key-grid";
        group.keys.forEach(([label, insertion, cursorOffset, startsOperand]) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "formula-key";
            button.textContent = label;
            button.setAttribute("aria-label", `${label} 입력`);
            button.title = keyDescriptions[label] || `${label} 입력`;
            button.addEventListener("pointerdown", event => event.preventDefault());
            button.addEventListener("click", () => insertAtCursor(insertion, cursorOffset, startsOperand));
            grid.appendChild(button);
        });
        groupElement.appendChild(grid);
        keyPanel.appendChild(groupElement);
    });
    wrapper._refreshReferences = () => {
        const ownReference = area.isResult ? `#${id.slice(1)}` : id;
        const allEntries = getFormulaReferenceEntries(ownReference, id);
        const entries = allEntries.filter(entry => {
            const choiceArea = areas.find(candidate => ["checkbox", "radio"].includes(candidate.type) && candidate.id === entry.group);
            return !choiceArea || entry.reference === `${choiceArea.id}0` || expandedChoiceAreas.has(choiceArea.id);
        });
        referenceList.replaceChildren();
        if (!entries.length) {
            const empty = document.createElement("p");
            empty.className = "formula-reference-empty";
            empty.textContent = "참조할 항목이 없습니다.";
            referenceList.appendChild(empty);
            return;
        }
        let previousGroup = null;
        const shownToggles = new Set();
        entries.forEach(entry => {
            if (previousGroup !== null && previousGroup !== entry.group) {
                const divider = document.createElement("div");
                divider.className = "formula-reference-divider";
                divider.setAttribute("aria-hidden", "true");
                referenceList.appendChild(divider);
            }
            previousGroup = entry.group;
            const choiceArea = areas.find(candidate => ["checkbox", "radio"].includes(candidate.type) && candidate.id === entry.group);
            if (choiceArea && !shownToggles.has(choiceArea.id)) {
                shownToggles.add(choiceArea.id);
                const expand = document.createElement("button");
                expand.type = "button";
                expand.className = "formula-reference-expand";
                expand.textContent = expandedChoiceAreas.has(choiceArea.id) ? `${choiceArea.id} 항목 접기` : `${choiceArea.id} 항목 펼치기`;
                expand.addEventListener("click", () => {
                    if (expandedChoiceAreas.has(choiceArea.id)) expandedChoiceAreas.delete(choiceArea.id);
                    else expandedChoiceAreas.add(choiceArea.id);
                    refreshFormulaKeyboards();
                });
                referenceList.appendChild(expand);
            }
            const button = document.createElement("button");
            button.type = "button";
            button.className = "formula-reference-item";
            button.style.setProperty("--reference-color", entry.color);
            button.title = `${entry.name} (${entry.reference}) 값 ${entry.value}`;
            button.addEventListener("pointerdown", event => event.preventDefault());
            button.addEventListener("click", () => insertAtCursor(entry.reference, entry.reference.length, true));
            [entry.name, entry.reference].forEach((text, index) => {
                if (index) {
                    const separator = document.createElement("span");
                    separator.className = "formula-reference-separator";
                    separator.textContent = ":";
                    button.appendChild(separator);
                }
                const field = document.createElement("span");
                field.className = `formula-reference-field formula-reference-field-${index}`;
                field.textContent = text;
                button.appendChild(field);
            });
            const separator = document.createElement("span");
            separator.className = "formula-reference-separator";
            separator.textContent = ":";
            button.appendChild(separator);
            const valueField = document.createElement("span");
            valueField.className = "formula-reference-value-wrap";
            const value = document.createElement("span");
            value.className = "formula-reference-field formula-reference-field-2";
            value.textContent = entry.value;
            valueField.appendChild(value);
            if (entry.warning) {
                const warning = document.createElement("span");
                warning.className = "formula-reference-warning";
                warning.title = entry.warning;
                warning.setAttribute("aria-label", entry.warning);
                valueField.appendChild(warning);
                button.title = `${button.title} · ${entry.warning}`;
            }
            button.appendChild(valueField);
            referenceList.appendChild(button);
        });
    };
    wrapper._refreshReferences();
    wrapper.addEventListener("focusin", () => {
        elementContainer.querySelectorAll(".formula-editor-shell.is-focused").forEach(other => {
            if (other !== wrapper) other.classList.remove("is-focused");
        });
        wrapper.classList.add("is-focused");
    });
    editor.append(highlight, textarea);
    keyboard.append(keyPanel, referencePanel);
    wrapper.append(editor, keyboard);
    renderHighlight();
    return { wrapper, textarea };
}

function reindexAreas() {
    const orderedAreas = [...elementContainer.querySelectorAll(".calculator-area:not(.result-area)")]
        .map(section => areas.find(area => area.id === section.dataset.areaId))
        .filter(Boolean);
    const idChanges = new Map(orderedAreas.map((area, index) => [area.id, makeAreaId(index)]));
    const oldIds = [...idChanges.keys()].sort((left, right) => right.length - left.length);

    if (oldIds.length) {
        const escapedIds = oldIds.map(id => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
        const referencePattern = new RegExp(`(^|[^A-Za-z0-9_])(${escapedIds.join("|")})(\\d+)(?=$|[^A-Za-z0-9_])`, "g");
        elementContainer.querySelectorAll(".formula-expression, .result-expression").forEach(input => {
            input.value = input.value.replace(referencePattern, (match, prefix, oldAreaId, itemNumber) =>
                `${prefix}${idChanges.get(oldAreaId)}${itemNumber}`
            );
        });
    }

    orderedAreas.forEach((area, index) => {
        const oldId = area.id;
        const newId = idChanges.get(oldId);
        const section = area.container.closest(".calculator-area");
        area.id = newId;
        section.dataset.areaId = newId;
        section.querySelector(".area-identifier").textContent = newId;
        area.countInput.id = `count-area-${index + 1}`;
        if (area.checkboxLimitInput) {
            area.checkboxLimitInput.id = `checkbox-limit-${index + 1}`;
            area.checkboxLimitInput.setAttribute("aria-label", `${newId} 체크박스 최대 선택 개수, 비우면 제한 없음`);
            const limitLabel = section.querySelector(".checkbox-limit-settings > label");
            if (limitLabel) limitLabel.htmlFor = area.checkboxLimitInput.id;
        }
        [...area.container.children].forEach(row => {
            const oldElementId = row.dataset.elementId;
            const suffix = oldElementId.slice(oldId.length);
            const newElementId = `${newId}${suffix}`;
            row.dataset.elementId = newElementId;
            const visibleIdentifier = row.querySelector(".element-id");
            if (visibleIdentifier) visibleIdentifier.textContent = `${newElementId}:`;
            const formulaExpression = row.querySelector(".formula-expression");
            if (formulaExpression) {
                formulaExpression.id = `formula-expression-${newElementId}`;
                const formulaExpressionLabel = row.querySelector(".formula-expression-row label");
                if (formulaExpressionLabel) formulaExpressionLabel.htmlFor = formulaExpression.id;
            }
            const resetButton = row.querySelector(".reset-element-button");
            if (resetButton) resetButton.setAttribute("aria-label", `${newElementId} 항목 내용 초기화`);
            const radio = row.querySelector("input[type='radio']");
            if (radio) radio.name = `radio-${newId}`;
            row.querySelectorAll("input, textarea").forEach(field => {
                const ariaLabel = field.getAttribute("aria-label");
                if (ariaLabel) field.setAttribute("aria-label", ariaLabel.replaceAll(oldElementId, newElementId));
            });
        });
    });
    nextAreaNumber = orderedAreas.length;
    elementContainer.querySelectorAll(".formula-editor-shell").forEach(wrapper => wrapper._refreshHighlight?.());
    refreshFormulaWarnings();
    refreshFormulaKeyboards();
}

function createArea(type, isResult = false, savedArea = null) {
    const area = {
        id: isResult ? "=" : (savedArea?.id ?? makeAreaId(nextAreaNumber++)),
        type,
        name: savedArea?.name ?? typeNames[type],
        colorHue: isResult ? null : (savedArea?.colorHue ?? Math.floor(Math.random() * 360)),
        count: 0,
        container: null,
        isResult,
        initialCount: savedArea?.itemCount ?? (isResult ? RESULT_DEFAULT_COUNT : DEFAULT_AREA_COUNT)
    };
    areas.push(area);

    const section = document.createElement("section");
    section.className = `calculator-area${isResult ? " result-area" : ""}`;
    section.dataset.areaId = area.id;
    if (isResult) section.style.setProperty("--area-color", "#39c5bb");
    else section.style.setProperty("--area-color", `hsl(${area.colorHue} 47.06% 68%)`);

    const header = document.createElement("div");
    header.className = "area-header";

    const heading = document.createElement("div");
    heading.className = "area-heading";
    const identifier = document.createElement("span");
    identifier.className = "area-identifier";
    identifier.textContent = area.id;

    const title = document.createElement("input");
    title.type = "text";
    title.className = "area-name";
    title.value = area.name;
    title.setAttribute("aria-label", `${area.name} 영역 이름`);
    title.addEventListener("input", () => {
        area.name = title.value;
        title.setAttribute("aria-label", `${title.value || "새 영역"} 영역 이름`);
        area.countInput.setAttribute("aria-label", `${title.value || "새 영역"} 항목 개수 직접 입력`);
        area.countSlider.setAttribute("aria-label", `${title.value || "새 영역"} 항목 개수 조절`);
    });
    heading.append(identifier, title);

    const countControl = document.createElement("div");
    countControl.className = "area-count-control";

    const initialCount = area.initialCount;
    const countSlider = document.createElement("input");
    countSlider.type = "range";
    countSlider.min = "1";
    countSlider.max = String(MAX_COUNT);
    countSlider.value = String(initialCount);
    countSlider.setAttribute("aria-label", `${area.name} 항목 개수 조절`);

    const countInput = document.createElement("input");
    countInput.type = "number";
    countInput.id = `count-${isResult ? "result" : `area-${nextAreaNumber}`}`;
    countInput.min = "1";
    countInput.max = String(MAX_COUNT);
    countInput.value = String(initialCount);
    countInput.inputMode = "numeric";
    countInput.setAttribute("aria-label", `${area.name} 항목 개수 직접 입력`);
    countControl.append(countSlider, countInput);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = `delete-area-button${isResult ? " is-fixed" : ""}`;
    deleteButton.textContent = isResult ? "항상 표시" : "영역 삭제";
    deleteButton.setAttribute("aria-label", isResult ? "계산 결과 영역은 항상 표시됩니다" : `${area.id} 영역 삭제`);
    deleteButton.disabled = isResult;
    deleteButton.addEventListener("click", () => {
        if (area.isResult) return;
        if (!window.confirm(`“${area.name}” 영역을 삭제할까요? 이 영역의 항목도 함께 삭제됩니다.`)) return;
        section.remove();
        const areaIndex = areas.indexOf(area);
        if (areaIndex !== -1) areas.splice(areaIndex, 1);
        reindexAreas();
        updateSummary();
    });

    header.append(heading, countControl, deleteButton);

    let checkboxLimitInput = null;
    let checkboxLimitMessage = null;
    if (type === "checkbox") {
        const settings = document.createElement("div");
        settings.className = "area-settings-row checkbox-limit-settings";
        const limitLabel = document.createElement("label");
        limitLabel.textContent = "체크 선택 제한";
        const limitInput = document.createElement("input");
        limitInput.type = "number";
        limitInput.min = "1";
        limitInput.max = String(initialCount);
        limitInput.placeholder = "제한 없음";
        limitInput.inputMode = "numeric";
        limitInput.setAttribute("aria-label", `${area.id} 체크박스 최대 선택 개수, 비우면 제한 없음`);
        const limitHint = document.createElement("span");
        limitHint.className = "checkbox-limit-hint";
        limitHint.textContent = "비우면 제한 없이 선택할 수 있습니다.";
        limitLabel.htmlFor = `checkbox-limit-${nextAreaNumber}`;
        limitInput.id = `checkbox-limit-${nextAreaNumber}`;
        checkboxLimitMessage = document.createElement("span");
        checkboxLimitMessage.className = "checkbox-limit-message";
        checkboxLimitMessage.setAttribute("role", "status");
        settings.append(limitLabel, limitInput, limitHint, checkboxLimitMessage);
        section.appendChild(settings);
        checkboxLimitInput = limitInput;
        area.checkboxLimitInput = limitInput;
        area.checkboxLimitMessage = checkboxLimitMessage;
        limitInput.addEventListener("input", () => {
            const limit = Number(limitInput.value);
            const validLimit = limitInput.value === "" || (Number.isInteger(limit) && limit > 0);
            limitInput.setCustomValidity(validLimit ? "" : "제한 개수는 1 이상의 정수로 입력해주세요.");
            if (limitInput.value && validLimit) {
                limitInput.max = String(area.count);
                const checked = [...area.container.querySelectorAll("input[type='checkbox']:checked")];
                checked.slice(limit).forEach(input => {
                    input.checked = false;
                    markModified(input.closest(".calculator-element"));
                });
            }
            checkboxLimitMessage.textContent = "";
        });
    }

    if (type === "weight") {
        const settings = document.createElement("div");
        settings.className = "area-settings-row weight-settings";
        const chart = document.createElement("div");
        chart.className = "weight-chart";
        chart.setAttribute("aria-label", "가중치 비율 그래프");
        const total = document.createElement("span");
        total.className = "weight-total";
        total.textContent = "합계 0%";
        const note = document.createElement("span");
        note.className = "weight-note";
        note.textContent = "각 항목의 비율을 조절하세요.";
        settings.append(chart, total, note);
        section.appendChild(settings);
        area.weightChart = chart;
        area.weightTotal = total;
    }

    const elements = document.createElement("div");
    elements.className = "area-elements";
    section.append(header, elements);
    area.container = elements;
    area.countInput = countInput;
    area.countSlider = countSlider;
    area.checkboxLimitInput = checkboxLimitInput;
    area.checkboxLimitMessage = checkboxLimitMessage;
    if (checkboxLimitInput && savedArea?.checkboxSelectionLimit != null) {
        checkboxLimitInput.value = String(savedArea.checkboxSelectionLimit);
    }

    const setCount = requested => {
        const parsed = Number(requested);
        if (!Number.isInteger(parsed)) return;
        const minimum = getMinimumCount(area);
        const count = Math.max(minimum, Math.min(MAX_COUNT, parsed));
        updateElements(area, count);
        syncCountControls(area);
        updateSummary();
        refreshFormulaWarnings();
        refreshFormulaKeyboards();
    };

    countInput.addEventListener("input", () => {
        countInput.setCustomValidity("");
        if (countInput.value === "") return;
        const parsed = Number(countInput.value);
        if (Number.isInteger(parsed)) setCount(parsed);
    });
    countInput.addEventListener("change", () => {
        if (countInput.value === "") syncCountControls(area);
        else setCount(countInput.value);
    });
    countSlider.addEventListener("input", () => setCount(countSlider.value));

    updateElements(area, initialCount);
    updateWeightChart(area);
    syncCountControls(area);
    if (isResult) elementContainer.appendChild(section);
    else elementContainer.insertBefore(section, elementContainer.querySelector(".result-area"));
    if (savedArea?.items) restoreAreaItems(area, savedArea.items);
    elementContainer.querySelectorAll(".formula-editor-shell").forEach(wrapper => wrapper._refreshHighlight?.());
    refreshFormulaKeyboards();
    updateSummary();
    return area;
}

function markModified(row) {
    const modified = [...row.querySelectorAll("input, textarea, select")].some(control => {
        if (control.readOnly) return false;
        if (control.type === "checkbox" || control.type === "radio") return control.checked !== control.defaultChecked;
        const defaultValue = control.tagName === "SELECT" ? control.dataset.resetValue : control.defaultValue;
        return control.value !== (defaultValue ?? "");
    });
    row.dataset.modified = String(modified);
    const section = row.closest(".calculator-area");
    if (!section) return;
    const area = areas.find(item => item.id === section.dataset.areaId);
    if (area) syncCountControls(area);
}

function createFormulaInputRows(area, id, { identifier, name, warning, expressionPlaceholder, valueElement, unitElement = null, titleControl = null }) {
    const title = document.createElement("div");
    title.className = area.isResult ? "result-title" : "formula-title";
    if (titleControl) title.classList.add("choice-formula-title");
    title.append(identifier, warning, name);
    if (titleControl) title.appendChild(titleControl);

    const expressionLabel = document.createElement(area.isResult ? "label" : "span");
    expressionLabel.className = "result-expression-label";
    expressionLabel.textContent = "=";
    const expressionEditor = createFormulaEditor(
        area,
        id,
        area.isResult ? "result-expression" : "formula-expression",
        area.isResult ? `${id} 결과 수식` : `${id} 값 또는 계산식`,
        expressionPlaceholder
    );
    if (area.isResult) {
        expressionEditor.textarea.id = `expression-${id.slice(1)}`;
        expressionLabel.htmlFor = expressionEditor.textarea.id;
    }
    const expressionRow = document.createElement("div");
    expressionRow.className = area.isResult ? "result-expression-row" : "formula-expression-row";
    const expressionSpacer = document.createElement("span");
    expressionSpacer.className = "formula-row-id-spacer";
    expressionSpacer.setAttribute("aria-hidden", "true");
    expressionRow.append(expressionSpacer, expressionLabel, expressionEditor.wrapper);

    const valueLabel = document.createElement("span");
    valueLabel.className = "result-expression-label";
    valueLabel.textContent = "=";
    const valueRow = document.createElement("div");
    valueRow.className = area.isResult ? "result-value-row" : "formula-value-row";
    const valueSpacer = document.createElement("span");
    valueSpacer.className = "formula-row-id-spacer";
    valueSpacer.setAttribute("aria-hidden", "true");
    if (unitElement) {
        const fields = document.createElement("div");
        fields.className = "result-value-fields";
        fields.append(valueElement, unitElement);
        valueRow.append(valueSpacer, valueLabel, fields);
    } else {
        valueRow.append(valueSpacer, valueLabel, valueElement);
    }

    name.addEventListener("input", () => {
        const row = name.closest(".calculator-element");
        if (row) markModified(row);
    });
    expressionEditor.textarea.addEventListener("input", () => {
        const row = expressionEditor.textarea.closest(".calculator-element");
        if (row) markModified(row);
    });
    unitElement?.addEventListener("input", () => {
        const row = unitElement.closest(".calculator-element");
        if (row) markModified(row);
    });
    return { title, expressionRow, valueRow, expression: expressionEditor.textarea };
}

function createElement(area, index) {
    const type = area.type;
    const id = area.isResult ? `=${index}` : `${area.id}${index}`;
    const row = document.createElement("div");
    row.className = `calculator-element calculator-${type}`;
    row.dataset.elementId = id;
    row.dataset.modified = "false";

    const content = document.createElement("div");
    content.className = `element-content${area.isResult ? " result-content" : ""}`;
    const identifier = document.createElement("span");
    identifier.className = area.isResult ? "result-index" : "element-id";
    identifier.textContent = area.isResult ? `${index}:` : `${id}:`;
    if (!area.isResult) content.appendChild(identifier);

    if (area.isResult) {
        const resultName = document.createElement("input");
        resultName.type = "text";
        resultName.className = "result-name";
        resultName.placeholder = "결과명";
        resultName.setAttribute("aria-label", `${id} 결과명`);
        const errorIndicator = document.createElement("span");
        errorIndicator.className = "result-error-indicator";
        errorIndicator.hidden = true;
        errorIndicator.setAttribute("role", "img");
        errorIndicator.setAttribute("aria-label", "수식 오류");

        const resultValue = document.createElement("input");
        resultValue.type = "text";
        resultValue.className = "result-value";
        resultValue.value = "0";
        resultValue.readOnly = true;
        resultValue.setAttribute("aria-label", `${id} 계산 결과, 현재 0`);

        const resultUnit = document.createElement("input");
        resultUnit.type = "text";
        resultUnit.className = "result-unit";
        resultUnit.placeholder = "단위";
        resultUnit.setAttribute("aria-label", `${id} 결과 단위명`);
        const resultLayout = createFormulaInputRows(area, id, {
            identifier,
            name: resultName,
            warning: errorIndicator,
            expressionPlaceholder: "항목 ID, 결과 참조(#1) 또는 수식",
            valueElement: resultValue,
            unitElement: resultUnit
        });
        content.append(resultLayout.title, resultLayout.expressionRow, resultLayout.valueRow);
    } else if (type === "label") {
        const labelName = document.createElement("input");
        labelName.type = "text";
        labelName.className = "label-name";
        labelName.placeholder = "항목명";
        labelName.setAttribute("aria-label", `${id} 레이블명`);
        const value = document.createElement("input");
        value.type = "number";
        value.className = "label-default-value";
        value.value = "0";
        value.defaultValue = "0";
        value.placeholder = "기본값";
        value.setAttribute("aria-label", `${id} 값 입력`);
        labelName.addEventListener("input", () => markModified(row));
        value.addEventListener("input", () => markModified(row));
        content.append(labelName, value);
    } else if (type === "color") {
        const name = document.createElement("input");
        name.type = "text";
        name.className = "option-name";
        name.placeholder = "색상 이름";
        name.setAttribute("aria-label", `${id} 색상 이름`);
        const color = document.createElement("input");
        color.type = "color";
        color.className = "color-value";
        color.value = "#39c5bb";
        color.defaultValue = "#39c5bb";
        color.setAttribute("aria-label", `${id} 색상 선택`);
        name.addEventListener("input", () => markModified(row));
        color.addEventListener("input", () => markModified(row));
        const colorField = document.createElement("div");
        colorField.className = "color-value-field";
        colorField.appendChild(color);
        content.classList.add("color-content");
        const colorStack = document.createElement("div");
        colorStack.className = "color-stack";
        const colorNameRow = document.createElement("div");
        colorNameRow.className = "color-name-row";
        const collapseColor = document.createElement("button");
        collapseColor.type = "button";
        collapseColor.className = "color-collapse-button";
        collapseColor.textContent = "축소";
        collapseColor.setAttribute("aria-label", `${id} 색상 선택 필드 축소`);
        collapseColor.addEventListener("click", () => {
            const collapsed = content.classList.toggle("is-color-collapsed");
            collapseColor.textContent = collapsed ? "확대" : "축소";
            collapseColor.setAttribute("aria-label", `${id} 색상 선택 필드 ${collapsed ? "확대" : "축소"}`);
        });
        colorNameRow.append(name, collapseColor);
        colorStack.append(colorNameRow, colorField);
        content.append(colorStack);
    } else if (type === "formula") {
        content.classList.add("formula-content");
        const formulaTitle = document.createElement("div");
        formulaTitle.className = "formula-title";

        const formulaName = document.createElement("input");
        formulaName.type = "text";
        formulaName.className = "formula-name";
        formulaName.placeholder = "계산식 이름";
        formulaName.setAttribute("aria-label", `${id} 계산식 이름`);
        const formulaWarning = document.createElement("span");
        formulaWarning.className = "result-error-indicator formula-error-indicator";
        formulaWarning.hidden = true;
        formulaWarning.setAttribute("role", "img");
        formulaWarning.setAttribute("aria-label", "계산식 오류");

        const expressionLabel = document.createElement("label");
        expressionLabel.className = "result-expression-label";
        expressionLabel.textContent = "=";
        expressionLabel.htmlFor = `formula-expression-${id}`;
        const formulaValue = document.createElement("output");
        formulaValue.className = "formula-value";
        formulaValue.textContent = "0";
        formulaTitle.append(identifier, formulaWarning, formulaName);

        const expressionEditor = createFormulaEditor(area, id, "formula-expression", `${id} 값 또는 수식`, "값 또는 수식 입력");
        const expression = expressionEditor.textarea;
        expression.id = `formula-expression-${id}`;
        expression.addEventListener("input", () => markModified(row));
        formulaName.addEventListener("input", () => markModified(row));
        const expressionRow = document.createElement("div");
        expressionRow.className = "formula-expression-row";
        const expressionIdSpacer = document.createElement("span");
        expressionIdSpacer.className = "formula-row-id-spacer";
        expressionIdSpacer.setAttribute("aria-hidden", "true");
        expressionRow.append(expressionIdSpacer, expressionLabel, expressionEditor.wrapper);
        const valueLabel = document.createElement("span");
        valueLabel.className = "result-expression-label";
        valueLabel.textContent = "=";
        const valueRow = document.createElement("div");
        valueRow.className = "formula-value-row";
        const valueIdSpacer = document.createElement("span");
        valueIdSpacer.className = "formula-row-id-spacer";
        valueIdSpacer.setAttribute("aria-hidden", "true");
        valueRow.append(valueIdSpacer, valueLabel, formulaValue);
        content.append(formulaTitle, expressionRow, valueRow);
    } else if (type === "slider") {
        const name = document.createElement("input");
        name.type = "text";
        name.className = "option-name";
        name.placeholder = "항목 이름";
        name.setAttribute("aria-label", `${id} 슬라이더 이름`);

        const rangeSettings = document.createElement("div");
        rangeSettings.className = "range-settings";
        const min = document.createElement("input");
        min.type = "number";
        min.className = "range-min";
        min.value = "0";
        min.defaultValue = "0";
        min.setAttribute("aria-label", `${id} 슬라이더 최솟값`);
        const slider = document.createElement("input");
        slider.type = "range";
        slider.className = "range-value";
        slider.min = "0";
        slider.max = "100";
        slider.value = "0";
        slider.defaultValue = "0";
        slider.setAttribute("aria-label", `${id} 슬라이더 기본값`);
        const max = document.createElement("input");
        max.type = "number";
        max.className = "range-max";
        max.value = "100";
        max.defaultValue = "100";
        max.setAttribute("aria-label", `${id} 슬라이더 최댓값`);
        const syncRange = () => {
            const minValue = Number(min.value);
            const maxValue = Number(max.value);
            if (Number.isFinite(minValue) && Number.isFinite(maxValue) && minValue < maxValue) {
                slider.min = String(minValue);
                slider.max = String(maxValue);
                slider.value = String(Math.max(minValue, Math.min(maxValue, Number(slider.value))));
            }
            markModified(row);
        };
        min.addEventListener("input", syncRange);
        max.addEventListener("input", syncRange);
        slider.addEventListener("input", () => markModified(row));
        name.addEventListener("input", () => markModified(row));
        rangeSettings.append(min, slider, max);
        content.append(name, rangeSettings);
    } else if (type === "toggle") {
        const name = document.createElement("input");
        name.type = "text";
        name.className = "option-name";
        name.placeholder = "항목 이름";
        name.setAttribute("aria-label", `${id} 토글 이름`);
        const toggleLabel = document.createElement("label");
        toggleLabel.className = "toggle-control";
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.className = "toggle-input";
        toggle.defaultChecked = false;
        const toggleTrack = document.createElement("span");
        toggleTrack.className = "toggle-track";
        toggleLabel.append(toggle, toggleTrack);
        name.addEventListener("input", () => markModified(row));
        toggle.addEventListener("change", () => markModified(row));
        content.append(name, toggleLabel);
    } else if (type === "weight") {
        const name = document.createElement("input");
        name.type = "text";
        name.className = "option-name";
        name.placeholder = "항목 이름";
        name.setAttribute("aria-label", `${id} 가중치 항목 이름`);
        const weightRange = document.createElement("input");
        weightRange.type = "range";
        weightRange.className = "weight-range";
        weightRange.min = "0";
        weightRange.max = "100";
        const initialWeight = index <= area.initialCount ? String(Math.round(100 / area.initialCount)) : "0";
        weightRange.value = initialWeight;
        weightRange.defaultValue = initialWeight;
        weightRange.setAttribute("aria-label", `${id} 가중치 비율 조절`);
        const weightValue = document.createElement("input");
        weightValue.type = "number";
        weightValue.className = "weight-value";
        weightValue.min = "0";
        weightValue.max = "100";
        weightValue.value = initialWeight;
        weightValue.defaultValue = initialWeight;
        weightValue.setAttribute("aria-label", `${id} 가중치 비율 직접 입력`);
        weightRange.addEventListener("input", () => {
            weightValue.value = weightRange.value;
            updateWeightChart(area);
            markModified(row);
        });
        weightValue.addEventListener("input", () => {
            const value = Math.max(0, Math.min(100, Number(weightValue.value) || 0));
            weightRange.value = String(value);
            updateWeightChart(area);
            markModified(row);
        });
        name.addEventListener("input", () => markModified(row));
        content.append(name, weightRange, weightValue, document.createTextNode("%"));
    } else {
        content.classList.add("formula-content");
        const name = document.createElement("input");
        name.type = "text";
        name.className = "option-name";
        name.placeholder = type === "radio" ? "선택지 이름" : "체크 항목 이름";
        name.setAttribute("aria-label", `${id} ${type === "radio" ? "라디오" : "체크박스"} 항목 이름`);
        name.addEventListener("input", () => markModified(row));

        const warning = document.createElement("span");
        warning.className = "result-error-indicator formula-error-indicator";
        warning.hidden = true;
        warning.setAttribute("role", "img");
        warning.setAttribute("aria-label", "선택값 수식 오류");
        const choiceLabel = document.createElement("label");
        choiceLabel.className = "choice-control";
        const input = document.createElement("input");
        input.type = type;
        input.defaultChecked = false;
        if (type === "radio") input.name = `radio-${area.id}`;
        const choiceText = document.createElement("span");
        choiceText.textContent = type === "radio" ? "선택" : "체크";
        input.addEventListener("change", () => {
            if (type === "checkbox" && input.checked) {
                const rawLimit = area.checkboxLimitInput.value;
                const parsedLimit = Number(rawLimit);
                const validLimit = rawLimit === "" || (Number.isInteger(parsedLimit) && parsedLimit > 0);
                const limit = rawLimit === "" ? Infinity : parsedLimit;
                const selectedCount = area.container.querySelectorAll("input[type='checkbox']:checked").length;
                if (!validLimit || selectedCount > limit) {
                    input.checked = false;
                    area.checkboxLimitMessage.textContent = validLimit
                        ? `최대 ${limit}개까지 선택할 수 있습니다.`
                        : "체크 제한을 1 이상의 정수로 입력해주세요.";
                } else {
                    area.checkboxLimitMessage.textContent = "";
                }
            }
            markModified(row);
        });
        choiceLabel.append(input, choiceText);
        const value = document.createElement("output");
        value.className = "formula-value";
        value.textContent = "0";
        const layout = createFormulaInputRows(area, id, {
            identifier,
            name,
            warning,
            expressionPlaceholder: "값 또는 수식 입력",
            valueElement: value,
            titleControl: choiceLabel
        });
        layout.expression.value = "0";
        layout.expression.defaultValue = "0";
        layout.expression.closest(".formula-editor-shell")?._syncText?.();
        content.append(layout.title, layout.expressionRow, layout.valueRow);
    }

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.className = "reset-element-button";
    resetButton.textContent = "초기화";
    resetButton.setAttribute("aria-label", `${id} 항목 내용 초기화`);
    resetButton.addEventListener("click", () => {
        if (!window.confirm(`${id} 항목의 입력 내용과 선택 상태를 초기화할까요?`)) return;
        row.querySelectorAll("input, textarea").forEach(input => {
            if (input.type === "checkbox" || input.type === "radio") input.checked = input.defaultChecked;
            else if (!input.readOnly) input.value = input.defaultValue ?? "";
            const eventName = input.type === "checkbox" || input.type === "radio" ? "change" : "input";
            input.dispatchEvent(new Event(eventName, { bubbles: true }));
        });
        const select = row.querySelector("select");
        if (select) {
            select.value = select.dataset.resetValue || "";
            select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        identifier.textContent = area.isResult ? `${index}:` : `${id}:`;
        updateWeightChart(area);
        markModified(row);
    });

    row.append(content, resetButton);
    return row;
}

function updateElements(area, count) {
    while (area.container.children.length < count) {
        const nextIndex = area.container.children.length + 1;
        area.container.appendChild(createElement(area, nextIndex));
    }
    while (area.container.children.length > count) {
        area.container.lastElementChild.remove();
    }
    area.count = count;
    if (area.checkboxLimitInput) area.checkboxLimitInput.max = String(count);
    updateWeightChart(area);
}

function updateWeightChart(area) {
    if (!area.weightChart || !area.weightTotal || !area.container) return;
    const values = [...area.container.querySelectorAll(".weight-value")]
        .map(input => Math.max(0, Number(input.value) || 0));
    const total = values.reduce((sum, value) => sum + value, 0);
    area.weightTotal.textContent = `합계 ${Number.isInteger(total) ? total : total.toFixed(1)}%`;

    if (total === 0) {
        area.weightChart.style.background = "conic-gradient(#e8e9ef 0deg 360deg)";
        area.weightChart.setAttribute("aria-label", "가중치가 아직 지정되지 않았습니다");
        return;
    }

    const colors = ["#6558e8", "#f29a65", "#52b7a5", "#e5c34c", "#d66d8b", "#6c9fe2", "#9c75c5"];
    let angle = 0;
    const segments = values.map((value, index) => {
        const start = angle;
        angle += value / total * 360;
        return `${colors[index % colors.length]} ${start}deg ${angle}deg`;
    });
    area.weightChart.style.background = `conic-gradient(${segments.join(", ")})`;
    area.weightChart.setAttribute("aria-label", `가중치 총 ${Number.isInteger(total) ? total : total.toFixed(1)}퍼센트`);
}

function updateSummary() {
    const total = areas.reduce((sum, area) => sum + area.count, 0);
    elementSummary.textContent = `총 ${total}개 항목이 준비되어 있습니다`;
    areaSummary.textContent = `${areas.length}개 영역`;
}

addButton.addEventListener("click", () => {
    createArea(elementType.value);
    emptyState.hidden = true;
    refreshFormulaWarnings();
    refreshFormulaKeyboards();
});

function readSavedCalculators() {
    return window.CalculatorStore.load();
}

function getAreaSnapshot(area) {
    return {
        id: area.id,
        type: area.type,
        name: area.name,
        colorHue: area.colorHue,
        itemCount: area.count,
        checkboxSelectionLimit: area.checkboxLimitInput?.value
            ? Number(area.checkboxLimitInput.value)
            : null,
        items: [...area.container.children].map(row => ({
            id: row.dataset.elementId,
            modified: row.dataset.modified === "true",
            fields: [...row.querySelectorAll("input, textarea, select")].map(field => ({
                name: field.className,
                type: field.type,
                value: field.value,
                checked: field.type === "checkbox" || field.type === "radio" ? field.checked : undefined
            }))
        }))
    };
}

function saveCurrentCalculator() {
    const title = calculatorNameInput.value.trim() || "나만의 계산기 만들기";
    if (!window.confirm(`“${title}” 계산기를 저장할까요?`)) return;
    const calculators = readSavedCalculators();
    const existingIndex = calculators.findIndex(calculator => calculator.id === currentCalculatorId);
    const calculator = {
        id: currentCalculatorId || `calc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title,
        updatedAt: new Date().toISOString(),
        nextAreaNumber,
        areas: areas.map(getAreaSnapshot)
    };
    if (existingIndex >= 0) calculators[existingIndex] = calculator;
    else calculators.unshift(calculator);
    try {
        window.CalculatorStore.save(calculators);
        currentCalculatorId = calculator.id;
        saveStatus.textContent = `“${title}” 계산기를 저장했습니다.`;
        window.location.href = "index.html";
    } catch {
        saveStatus.textContent = "계산기를 저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.";
    }
}

function clearEditor() {
    elementContainer.querySelectorAll(".calculator-area").forEach(section => section.remove());
    areas.splice(0, areas.length);
    nextAreaNumber = 0;
    emptyState.hidden = true;
    saveStatus.textContent = "";
}

function openCalculatorEditor(calculator) {
    clearEditor();
    currentCalculatorId = calculator.id;
    calculatorNameInput.value = calculator.title || "나만의 계산기 만들기";
    const savedAreas = calculator.areas || [];
    const savedInputAreas = savedAreas.filter(area => area.type !== "result");
    if (savedInputAreas.length) {
    savedInputAreas.forEach(area => {
        const hasStoredFormula = area.type === "label" && (area.items || []).some(item =>
            (item.fields || []).some(field => field.name === "formula-expression")
        );
        const type = hasStoredFormula ? "formula" : area.type;
        createArea(type, false, { ...area, type });
    });
    } else {
        createArea("label", false, { itemCount: 3 });
    }
    const result = savedAreas.find(area => area.type === "result");
    if (result) createArea("result", true, result);
    else createArea("result", true);
    nextAreaNumber = calculator.nextAreaNumber ?? areas.filter(area => !area.isResult).length;
    reindexAreas();
    refreshFormulaWarnings();
}

function restoreAreaItems(area, savedItems) {
    savedItems.forEach((savedItem, itemIndex) => {
        const row = area.container.children[itemIndex];
        if (!row) return;
        const fields = [...row.querySelectorAll("input, textarea, select")];
        const usedFields = new Set();
        const restoredFields = (savedItem.fields || []).map((sourceField, fieldIndex) => {
            const savedField = sourceField.name === "label-default-value"
                ? sourceField
                : sourceField.name === "label-name" && area.type === "formula"
                    ? { ...sourceField, name: "formula-name" }
                    : sourceField.name === "formula-name" && area.type === "label"
                        ? { ...sourceField, name: "label-name" }
                        : sourceField;
            const field = fields.find(candidate =>
                !usedFields.has(candidate) &&
                candidate.className === savedField.name &&
                (!savedField.type || candidate.type === savedField.type)
            ) || fields[fieldIndex];
            if (field) usedFields.add(field);
            return { field, savedField };
        }).filter(entry => entry.field);

        restoredFields.forEach(({ field, savedField }) => {
            if (field.type === "checkbox" || field.type === "radio") field.checked = Boolean(savedField.checked);
            else if (field.tagName !== "SELECT") {
                const emptyNumericDefault = field.matches(".label-default-value, .percent-value, .weight-value") &&
                    String(savedField.value ?? "").trim() === "";
                field.value = emptyNumericDefault ? "0" : (savedField.value ?? "");
            }
            if (field.matches(".formula-expression, .result-expression")) {
                field.closest(".formula-editor-shell")?._syncText?.();
            }
        });

        const options = row.querySelector(".select-options");
        if (options) options.dispatchEvent(new Event("input"));
        restoredFields.forEach(({ field, savedField }) => {
            if (field.tagName === "SELECT") field.value = savedField.value;
        });

        const min = row.querySelector(".range-min");
        const max = row.querySelector(".range-max");
        const slider = row.querySelector(".range-value");
        if (min && max && slider) {
            slider.min = min.value;
            slider.max = max.value;
        }
        const weightValue = row.querySelector(".weight-value");
        const weightRange = row.querySelector(".weight-range");
        if (weightValue && weightRange) weightRange.value = weightValue.value;
        row.querySelector(".formula-editor-shell")?._syncText?.();
        row.dataset.modified = String(Boolean(savedItem.modified));
    });
    syncCountControls(area);
    updateWeightChart(area);
}

saveCalculatorButton.addEventListener("click", saveCurrentCalculator);

function updateInputValidation(input) {
    if (!(input instanceof HTMLElement) || !input.matches("input, textarea, select")) return;
    const invalid = window.CalculatorFormula.isInputInvalid(input);
    input.classList.toggle("input-invalid", invalid);
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");

    if (input.matches(".range-min, .range-max")) {
        const row = input.closest(".calculator-element");
        row?.querySelectorAll(".range-min, .range-max").forEach(field => {
            const fieldIsInvalid = window.CalculatorFormula.isInputInvalid(field);
            field.classList.toggle("input-invalid", fieldIsInvalid);
            if (fieldIsInvalid) field.setAttribute("aria-invalid", "true");
            else field.removeAttribute("aria-invalid");
        });
    }
}

function handleEditorInput(event) {
    const input = event.target;
    if (input.matches(".area-count-control input[type='number']")) input.setCustomValidity("");
    updateInputValidation(input);
    refreshFormulaWarnings();
    refreshFormulaKeyboards();
}

elementContainer.addEventListener("input", handleEditorInput);
elementContainer.addEventListener("change", handleEditorInput);

const requestedCalculatorId = new URLSearchParams(window.location.search).get("id");
const requestedCalculator = requestedCalculatorId ? window.CalculatorStore.get(requestedCalculatorId) : null;
if (requestedCalculator) {
    openCalculatorEditor(requestedCalculator);
} else {
    emptyState.remove();
    if (!areas.length) {
        createArea("label", false, { itemCount: 3 });
        createArea("result", true);
    }
    refreshFormulaWarnings();
}
