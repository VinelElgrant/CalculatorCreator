const calculatorGrid = document.getElementById("calculatorGrid");
const dashboardStatus = document.getElementById("dashboardStatus");
const SAMPLE_CALCULATOR_ID = "sample-final-skill-damage";
const TEMPLATE_FORMAT = "calc-creator-template";
const TEMPLATE_VERSION = 1;
const templateFileInput = document.getElementById("templateFileInput");

function templateFileName(title) {
    const safe = String(title || "계산기").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, 80) || "계산기";

    return `${safe}.calc-template.json`;
}

function downloadTemplate(calculatorId) {
    const calculator = window.CalculatorStore.get(calculatorId);

    if (!calculator) {
        dashboardStatus.textContent = "계산기를 찾을 수 없어 템플릿을 내려받지 못했습니다.";
        return;
    }

    const { id, sampleVersion, ...definition } = calculator;
    definition.areas = (definition.areas || []).filter(area => area.type !== "checkbox");

    const template = {
        format: TEMPLATE_FORMAT,
        version: TEMPLATE_VERSION,
        exportedAt: new Date().toISOString(),
        calculator: definition
    };

    const blob = new Blob([JSON.stringify(template, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = templateFileName(calculator.title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);

    dashboardStatus.textContent = `“${calculator.title}” 템플릿을 내려받았습니다.`;
}

function parseTemplate(text) {
    let data;

    try {
        data = JSON.parse(text);
    } catch {
        throw new Error("JSON 형식이 아닌 파일입니다.");
    }
    if (
        !data ||
        data.format !== TEMPLATE_FORMAT ||
        !data.calculator ||
        typeof data.calculator !== "object" ||
        Array.isArray(data.calculator)
    ) {
        throw new Error("계산기 템플릿 파일이 아닙니다.");
    }
    if (!Number.isInteger(data.version) || data.version < 1 || data.version > TEMPLATE_VERSION) {
        throw new Error("지원하지 않는 템플릿 버전입니다.");
    }
    const source = data.calculator;

    const validArea = area => area && typeof area === "object" &&
        typeof area.id === "string" && typeof area.type === "string" && Array.isArray(area.items) &&
        area.items.every(item => item && typeof item === "object" && typeof item.id === "string" &&
            Array.isArray(item.fields) && item.fields.every(field => field && typeof field === "object" && typeof field.name === "string"));

    if (!Array.isArray(source.areas) || !source.areas.every(validArea)) {
        throw new Error("템플릿의 영역 정보가 올바르지 않습니다.");
    }

    return {
        ...source,
        id: `calc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: String(source.title || "").trim() || "불러온 계산기",
        updatedAt: new Date().toISOString(),
        areas: source.areas.filter(area => area.type !== "checkbox")
    };
}

templateFileInput.addEventListener("change", async () => {
    const file = templateFileInput.files?.[0];
    templateFileInput.value = "";

    if (!file) return;

    try {
        const calculator = parseTemplate(await file.text());
        const calculators = window.CalculatorStore.load();
        calculators.unshift(calculator);
        window.CalculatorStore.save(calculators);
        dashboardStatus.textContent = `“${calculator.title}” 템플릿을 불러왔습니다.`;

        renderCalculatorList();
    } catch (error) {
        dashboardStatus.textContent = `템플릿을 불러오지 못했습니다: ${error.message || "알 수 없는 오류"}`;
    }
});

function createSampleCalculator() {
    const textField = (name, value) => ({ name, type: "text", value });
    const valueArea = (id, name, colorHue, fields) => ({
        id, type: "label", name, colorHue, itemCount: fields.length,
        items: fields.map(([label, value], index) => ({
            id: `${id}${index + 1}`, modified: false,
            fields: [textField("label-name", label), { name: "label-default-value", type: "number", value: String(value) }]
        }))
    });
    const formulaArea = (id, name, colorHue, fields) => ({
        id, type: "formula", name, colorHue, itemCount: fields.length,
        items: fields.map(([label, expression], index) => ({
            id: `${id}${index + 1}`, modified: false,
            fields: [textField("formula-name", label), { name: "formula-expression", value: expression }]
        }))
    });
    const percentFields = (labels, defaults = []) => labels.map((label, index) => [label, defaults[index] ?? 0]);

    return {
        id: SAMPLE_CALCULATOR_ID,
        sampleVersion: 4,
        title: "최종 스킬 피해량 계산기 (샘플)",
        updatedAt: new Date().toISOString(),
        nextAreaNumber: 21,
        areas: [
            valueArea("A", "힘·민첩·지능", 6, [["힘", 100], ["민첩", 100], ["지능", 100]]),
            valueArea(
                "B",
                "힘·민첩·지능 증가율 (소수 입력)",
                23,
                percentFields(
                    ["힘 증가율 (0.1 = 10%)", "민첩 증가율 (0.1 = 10%)", "지능 증가율 (0.1 = 10%)"],
                    [0.1, 0.1, 0.1]
                )
            ),
            formulaArea("C", "증가 적용 스탯", 40, [["증가 적용 힘", "A1*(1+B1)"], ["증가 적용 민첩", "A2*(1+B2)"], ["증가 적용 지능", "A3*(1+B3)"]]),
            valueArea("D", "무기 공격력 입력", 57, [["무기 공격력", 2000], ["무기 공격력 증가율 (소수)", 0.1]]),
            formulaArea("E", "무기 공격력", 74, [["증가 적용 무기 공격력", "D1*(1+D2)"]]),
            formulaArea("F", "순수 공격력", 91, [["순수 공격력", "sqrt((C1+C2+C3)*E1/6)"]]),
            valueArea("G", "기본 공격력 증가율 (소수)", 108, [["보석 기본 공격력 증가율", 0.1], ["어빌리티 스톤 기본 공격력 증가율", 0.05]]),
            formulaArea("H", "기본 공격력", 125, [["기본 공격력", "F1*(1+G1+G2)"]]),
            valueArea("I", "최종 공격력 보정 입력 (증가율은 소수)", 142, [
                ["공격력 추가 합계", 0],
                ["서폿 공증 스킬 증가율", 0],
                ["공격력 증가율 총합", 0.1],
                ["서폿 공증 오라 증가율", 0.05],
                ["투지 강화: 스카우터 증가율", 0.05],
                ["투지 강화: 기공사 증가율", 0.05]
            ]),
            formulaArea("J", "최종 공격력", 159, [["최종 공격력", "(H1+I1)*(1+I2)*(1+I3)*(1+I4)*(1+I5+I6)"]]),
            valueArea("K", "스킬 계수 입력", 176, [["1타 스킬 계수", 1.2], ["1타 스킬 레벨 배율", 1.5], ["2타 스킬 계수", 0.8], ["2타 스킬 레벨 배율", 1.4]]),
            formulaArea("L", "기본 스킬 데미지", 193, [["기본 스킬 데미지", "(J1*K1*K2)+(J1*K3*K4)"]]),
            valueArea("M", "치명타 보정 입력 (비율은 소수)", 210, [
                ["치명타 적중률 (%)", 0.2],
                ["치명타 피해 배율", 2],
                ["치명타 피해 증가 α (%)", 0.1],
                ["치명타 피해 증가 β (%)", 0.1],
                ["약점공략 총합 (%)", 0]
            ]),
            formulaArea("N", "치명타 배율", 227, [["평균 치명타 배율", "(1-M1)+(M1*M2*(1+M3)*(1+M4)*(1+M5))"]]),
            valueArea("O", "주는 피해 증가 입력 (비율은 소수)", 244, percentFields([
                "추가 피해 증가 (%)",
                "진화형 피해 증가 (%)",
                "주는 피해 증가 α (%)",
                "주는 피해 증가 β (%)",
                "스킬 피해 증가 α (%)",
                "스킬 피해 증가 β (%)",
                "속성 피해 증가 (%)",
                "계열 피해 증가 (%)",
                "행동불능 적에 대한 피해 증가율 (%)",
                "무력화 대상 피해 증가율 (%)"
            ])),
            formulaArea("P", "주는 피해 배율", 261, [["주는 피해 배율", "(1+O1)*(1+O2)*(1+O3)*(1+O4)*(1+O5)*(1+O6)*(1+O7)*(1+O8)*(1+O9)*(1+O10)"]]),
            valueArea("Q", "받는 피해 보정 입력 (비율은 소수)", 278, [
                ["데미지 감소량 (%)", 0],
                ["피해증폭 총합 (%)", 0.1],
                ["약점노출 총합 (%)", 0.05],
                ["서폿 낙인 트포 피해 증가율 (%)", 0],
                ["무력화 대상 피해 증가율 (%)", 0]
            ]),
            formulaArea("R", "받는 피해 배율", 295, [["받는 피해 배율", "(1-Q1)*(1+Q2)*(1+Q3)*(1+Q4)*(1+Q5)"]]),
            valueArea("S", "방어력 입력 (감소율은 소수)", 312, [
                ["적 방어력", 6500],
                ["암흑 수류탄 방어력 감소 (%)", 0],
                ["팔찌 방어력 감소 (%)", 0],
                ["방어력 감소 (서머너, %)", 0.1],
                ["부식화 (리퍼, %)", 0.05],
                ["갑옷파괴 (워로드, %)", 0.05]
            ]),
            formulaArea("T", "방어력 배율", 329, [["방어력 배율", "6500/(6500+(S1*(1-S2)*(1-S3)))*(1-S4-S5-S6)"]]),
            formulaArea("U", "최종 계산", 346, [["최종 스킬 데미지", "L1*N1*P1*R1*T1"]]),
            {
                id: "=", type: "result", name: "계산 결과", colorHue: null, itemCount: 6,
                items: [
                    ["최종 스킬 데미지", "U1"],
                    ["기본 스킬 데미지", "L1"],
                    ["치명타 배율", "N1"],
                    ["주는 피해 배율", "P1"],
                    ["받는 피해 배율", "R1"],
                    ["방어력 배율", "T1"]
                ].map(([name, expression], index) => ({
                    id: `=${index + 1}`, modified: false,
                    fields: [
                        textField("result-name", name),
                        { name: "result-expression", value: expression },
                        textField("result-value", "0"), textField("result-unit", "")
                    ]
                }))
            }
        ]
    };
}

function updateSavedSample() {
    const calculators = window.CalculatorStore.load();
    const index = calculators.findIndex(calculator => calculator.id === SAMPLE_CALCULATOR_ID);

    if (index < 0 || calculators[index].sampleVersion >= 4) return;

    const previous = calculators[index];
    const previousVersion = previous.sampleVersion || 1;
    const updated = createSampleCalculator();
    const oldAreas = new Map((previous.areas || []).map(area => [area.id, area]));

    updated.areas.forEach(area => {
        const oldArea = oldAreas.get(area.id);
        if (!oldArea || ["N", "R", "T"].includes(area.id)) return;
        area.items.forEach((item, itemIndex) => {
            if (area.id === "O" && itemIndex === 8 && previousVersion < 2) return;
            let oldItemIndex = itemIndex;
            if (area.id === "Q" && previousVersion < 2) oldItemIndex = itemIndex === 1 ? 0 : itemIndex === 2 ? 1 : -1;
            if (area.id === "S") {
                oldItemIndex = previousVersion >= 3
                    ? itemIndex
                    : previousVersion === 2
                    ? [0, -1, -1, 1, 2, 3][itemIndex]
                    : [0, -1, -1, 3, 4, -1][itemIndex];
            }
            const oldItem = oldArea.items?.[oldItemIndex];
            if (!oldItem) return;
            item.fields.forEach(field => {
                const oldField = (oldItem.fields || []).find(candidate => candidate.name === field.name);
                if (oldField && oldField.name !== "label-name") field.value = oldField.value ?? field.value;
            });
        });
    });
    updated.title = previous.title || updated.title;
    updated.updatedAt = new Date().toISOString();
    calculators[index] = updated;
    window.CalculatorStore.save(calculators);
}

function renderCalculatorList() {
    calculatorGrid.replaceChildren();
    updateSavedSample();

    window.CalculatorStore.load().forEach(calculator => {
        const card = document.createElement("article");
        card.className = "calculator-card";

        const preview = document.createElement("div");
        preview.className = "calculator-card-preview";

        const display = document.createElement("div");
        display.className = "calculator-preview-display";

        const keys = document.createElement("div");
        keys.className = "calculator-preview-keys";
        Array.from({ length: 12 }).forEach(() => {
            const key = document.createElement("span");
            keys.appendChild(key);
        });
        preview.append(display, keys);

        const details = document.createElement("div");
        details.className = "calculator-card-details";

        const cardHeading = document.createElement("div");
        cardHeading.className = "calculator-card-heading";

        const title = document.createElement("h2");
        title.textContent = calculator.title;

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "card-delete-button";
        deleteButton.textContent = "삭제";
        deleteButton.setAttribute("aria-label", `${calculator.title} 계산기 삭제`);
        deleteButton.addEventListener("click", () => {
            if (!window.confirm(`“${calculator.title}” 계산기를 삭제할까요? 삭제한 계산기는 복구할 수 없습니다.`)) return;
            const remaining = window.CalculatorStore.load().filter(item => item.id !== calculator.id);
            window.CalculatorStore.save(remaining);
            dashboardStatus.textContent = `“${calculator.title}” 계산기를 삭제했습니다.`;
            renderCalculatorList();
        });
        cardHeading.append(title, deleteButton);

        const summary = document.createElement("p");
        const areas = calculator.areas || [];
        const itemCount = areas.reduce((sum, area) => sum + (area.itemCount || 0), 0);
        summary.textContent = `${areas.length}개 영역 · ${itemCount}개 항목`;

        const actions = document.createElement("div");
        actions.className = "calculator-card-actions";

        const editLink = document.createElement("a");
        editLink.className = "card-edit-button";
        editLink.href = `editor.html?id=${encodeURIComponent(calculator.id)}`;
        editLink.textContent = "계산기 수정";

        const templateButton = document.createElement("button");
        templateButton.type = "button";
        templateButton.className = "card-template-button";
        templateButton.textContent = "템플릿 내려받기";
        templateButton.setAttribute("aria-label", `${calculator.title} 템플릿 내려받기`);
        templateButton.addEventListener("click", () => downloadTemplate(calculator.id));

        const runLink = document.createElement("a");
        runLink.className = "card-run-button";
        runLink.href = `run.html?id=${encodeURIComponent(calculator.id)}`;
        runLink.textContent = "계산기 실행";

        actions.append(editLink, templateButton, runLink);
        details.append(cardHeading, summary, actions);
        card.append(preview, details);
        calculatorGrid.appendChild(card);
    });

    if (!window.CalculatorStore.get(SAMPLE_CALCULATOR_ID)) {
        const sampleCard = document.createElement("button");
        sampleCard.type = "button";
        sampleCard.className = "sample-calculator-card";
        sampleCard.innerHTML =
            '<span class="sample-card-icon" aria-hidden="true">Σ</span>' +
            '<strong>최종 스킬 데미지 샘플 추가</strong>' +
            '<span>스탯·무기 공격력부터 치명타, 피해 배율, 방어력까지 계산합니다.</span>' +
            '<code>A1~U1 → 최종 스킬 데미지</code>';

        sampleCard.addEventListener("click", () => {
            const calculators = window.CalculatorStore.load();

            if (!calculators.some(item => item.id === SAMPLE_CALCULATOR_ID)) {
                calculators.unshift(createSampleCalculator());
                window.CalculatorStore.save(calculators);
            }
            dashboardStatus.textContent = "최종 스킬 데미지 샘플 계산기를 추가했습니다. 수정 또는 실행을 눌러 확인할 수 있어요.";

            renderCalculatorList();
        });

        calculatorGrid.appendChild(sampleCard);
    }

    const importCard = document.createElement("button");
    importCard.type = "button";
    importCard.className = "add-calculator-card import-template-card";
    importCard.innerHTML =
        '<span class="add-card-icon" aria-hidden="true">⇪</span>' +
        '<strong>템플릿 불러오기</strong>' +
        '<span>내려받은 템플릿 파일(.json)로 계산기 추가</span>';
    importCard.addEventListener("click", () => templateFileInput.click());
    calculatorGrid.appendChild(importCard);

    const addCard = document.createElement("a");
    addCard.className = "add-calculator-card";
    addCard.href = "editor.html";
    addCard.innerHTML = '<span class="add-card-icon" aria-hidden="true">＋</span><strong>계산기 추가</strong><span>새 계산기 템플릿 만들기</span>';
    calculatorGrid.appendChild(addCard);
}

renderCalculatorList();
