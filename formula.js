function tokenizeFormula(source) {
    const tokens = [];
    let index = 0;

    while (index < source.length) {
        const rest = source.slice(index);
        if (/^\s+/.test(rest)) {
            index += rest.match(/^\s+/)[0].length;
            continue;
        }
        const match = rest.match(/^(#\d+|[A-Z]+\d+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][A-Za-z0-9_]*|[()+\-*/%^,])/);
        if (!match) throw new SyntaxError(`수식에 사용할 수 없는 문자입니다: “${source[index]}”`);
        tokens.push(match[0]);
        index += match[0].length;
    }
    tokens.push("<eof>");
    return tokens;
}

function parseFormula(source) {
    try {
        if (typeof source !== "string" || !source.trim()) throw new SyntaxError("수식이 비어 있습니다.");
        const tokens = tokenizeFormula(source);
        let position = 0;
        const peek = () => tokens[position];
        const take = expected => {
            const token = peek();
            if (expected && token !== expected) throw new SyntaxError(`“${expected}”가 필요합니다.`);
            position++;
            return token;
        };

        const parsePrimary = () => {
            const token = peek();
            if (token === "(") {
                take("(");
                const expression = parseAdditive();
                take(")");
                return expression;
            }
            if (/^(?:#\d+|[A-Z]+\d+)$/.test(token)) {
                take();
                return { type: "reference", name: token };
            }
            if (/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)) {
                take();
                return { type: "number", value: Number(token) };
            }
            if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(token)) {
                take();
                if (peek() !== "(") {
                    const constants = new Set(["pi", "e", "tau", "nan", "infinity"]);
                    if (!constants.has(token.toLowerCase())) throw new SyntaxError(`알 수 없는 상수입니다: ${token}`);
                    return { type: "constant", name: token };
                }
                take("(");
                const args = [];
                if (peek() !== ")") {
                    args.push(parseAdditive());
                    while (peek() === ",") {
                        take(",");
                        args.push(parseAdditive());
                    }
                }
                take(")");
                const name = token.toLowerCase();
                const arities = { sqrt: 1, pow: 2, exp: 1, abs: 1, min: 2, max: 2, avg: 2, log: 2, log10: 1, log2: 1, ln: 1 };
                if (!Object.prototype.hasOwnProperty.call(arities, name)) {
                    throw new SyntaxError(`지원하지 않는 함수입니다: ${token}`);
                }
                if (args.length !== arities[name]) {
                    throw new SyntaxError(`${name} 함수에는 인수 ${arities[name]}개가 필요합니다.`);
                }
                return { type: "call", name, args };
            }
            throw new SyntaxError(token === "<eof>" ? "수식이 완성되지 않았습니다." : `“${token}” 앞에 값이 필요합니다.`);
        };
        const parsePower = () => {
            const left = parsePrimary();
            if (peek() === "^") {
                take("^");
                return { type: "binary", operator: "^", left, right: parseUnary() };
            }
            return left;
        };
        const parseUnary = () => {
            if (peek() === "+" || peek() === "-") {
                const operator = take();
                return { type: "unary", operator, value: parseUnary() };
            }
            return parsePower();
        };
        const parseMultiplicative = () => {
            let expression = parseUnary();
            while (["*", "/", "%"].includes(peek())) {
                const operator = take();
                expression = { type: "binary", operator, left: expression, right: parseUnary() };
            }
            return expression;
        };
        const parseAdditive = () => {
            let expression = parseMultiplicative();
            while (["+", "-"].includes(peek())) {
                const operator = take();
                expression = { type: "binary", operator, left: expression, right: parseMultiplicative() };
            }
            return expression;
        };

        const ast = parseAdditive();
        if (peek() !== "<eof>") throw new SyntaxError(`수식 뒤에 불필요한 값이 있습니다: “${peek()}”`);
        return { ast, syntaxError: false, error: "" };
    } catch (error) {
        return { ast: null, syntaxError: true, error: error.message || "수식 문법 오류" };
    }
}

function calculateFormula(parsedFormula, resolveReference = () => undefined) {
    if (!parsedFormula || parsedFormula.syntaxError || !parsedFormula.ast) {
        return { value: NaN, syntaxError: true, error: parsedFormula?.error || "수식 문법 오류" };
    }

    try {
        const evaluate = node => {
            if (node.type === "number") return node.value;
            if (node.type === "constant") {
                const constant = node.name.toLowerCase();
                if (constant === "pi") return Math.PI;
                if (constant === "e") return Math.E;
                if (constant === "tau") return Math.PI * 2;
                if (constant === "nan") return NaN;
                if (constant === "infinity") return Infinity;
                throw new ReferenceError(`알 수 없는 상수입니다: ${node.name}`);
            }
            if (node.type === "reference") {
                const value = resolveReference(node.name);
                if (value === undefined || value === null || value === "") {
                    throw new ReferenceError(`참조 항목을 찾을 수 없습니다: ${node.name}`);
                }
                const number = Number(value);
                if (!Number.isFinite(number)) throw new TypeError(`${node.name} 참조값이 유효한 숫자가 아닙니다.`);
                return number;
            }
            if (node.type === "unary") {
                const value = evaluate(node.value);
                return node.operator === "-" ? -value : value;
            }
            if (node.type === "binary") {
                const left = evaluate(node.left);
                const right = evaluate(node.right);
                switch (node.operator) {
                    case "+": return left + right;
                    case "-": return left - right;
                    case "*": return left * right;
                    case "/": return left / right;
                    case "%": return left % right;
                    case "^": return left ** right;
                    default: throw new SyntaxError(`지원하지 않는 연산자입니다: ${node.operator}`);
                }
            }
            if (node.type === "call") {
                const args = node.args.map(evaluate);
                const requireArity = count => {
                    if (args.length !== count) throw new SyntaxError(`${node.name} 함수에는 인수 ${count}개가 필요합니다.`);
                };
                switch (node.name) {
                    case "sqrt": requireArity(1); return Math.sqrt(args[0]);
                    case "pow": requireArity(2); return args[0] ** args[1];
                    case "exp": requireArity(1); return Math.exp(args[0]);
                    case "abs": requireArity(1); return Math.abs(args[0]);
                    case "min": requireArity(2); return Math.min(args[0], args[1]);
                    case "max": requireArity(2); return Math.max(args[0], args[1]);
                    case "avg": requireArity(2); return (args[0] + args[1]) / 2;
                    case "log":
                        requireArity(2);
                        if (args[0] <= 0 || args[0] === 1 || args[1] <= 0) {
                            throw new RangeError("log의 밑은 0보다 크고 1이 아니어야 하며, 값은 0보다 커야 합니다.");
                        }
                        return Math.log(args[1]) / Math.log(args[0]);
                    case "log10": requireArity(1); return Math.log10(args[0]);
                    case "log2": requireArity(1); return Math.log2(args[0]);
                    case "ln": requireArity(1); return Math.log(args[0]);
                    default: throw new ReferenceError(`지원하지 않는 함수입니다: ${node.name}`);
                }
            }
            throw new SyntaxError("계산할 수 없는 수식입니다.");
        };
        const value = evaluate(parsedFormula.ast);
        if (!Number.isFinite(value)) {
            return { value, syntaxError: true, error: "계산 결과가 유효한 숫자가 아닙니다." };
        }
        return { value, syntaxError: false, error: "" };
    } catch (error) {
        return { value: NaN, syntaxError: true, error: error.message || "수식 계산 오류" };
    }
}

function calculateCalculator(definition) {
    const nodes = new Map();
    (definition?.areas || []).forEach(area => (area.items || []).forEach(item => {
        nodes.set(item.id, { area, item });
    }));

    (definition?.areas || []).filter(area => area.type === "radio").forEach(area => {
        nodes.set(`${area.id}0`, { area: { ...area, type: "choice-total" }, item: { id: `${area.id}0`, source: area } });
    });

    const state = new Map();
    const results = new Map();
    const stack = [];
    const cycleIds = new Set();
    const field = (item, name) => (item.fields || []).find(entry => entry.name === name) || {};

    const inputNumber = node => {
        const { area, item } = node;
        let value;
        if (area.type === "label") value = field(item, "label-default-value").value;
        else if (area.type === "slider") value = field(item, "range-value").value;
        else if (area.type === "percent") value = field(item, "percent-value").value;
        else if (area.type === "weight") {
            const rawWeight = Number(field(item, "weight-value").value || 0);
            const totalWeight = (area.items || []).reduce((sum, weightItem) => {
                const value = Number(field(weightItem, "weight-value").value || 0);
                return sum + (Number.isFinite(value) ? Math.max(0, value) : 0);
            }, 0);
            value = totalWeight > 0 && Number.isFinite(rawWeight)
                ? Math.max(0, rawWeight) / totalWeight
                : 0;
        }
        else if (area.type === "select") value = field(item, "select-default").value;
        else {
            throw new TypeError(`${item.id} 항목은 숫자로 계산할 수 없습니다.`);
        }
        if (value === undefined || String(value).trim() === "") return 0;
        const number = Number(value);
        if (!Number.isFinite(number)) throw new TypeError(`${item.id} 항목 값이 유효한 숫자가 아닙니다.`);
        return number;
    };

    const evaluateNode = id => {
        if (!nodes.has(id)) throw new ReferenceError(`참조 항목을 찾을 수 없습니다: ${id}`);
        if (state.get(id) === "done") return results.get(id);
        if (state.get(id) === "active") {
            const cycleStart = stack.indexOf(id);
            stack.slice(Math.max(0, cycleStart)).forEach(cycleId => cycleIds.add(cycleId));
            cycleIds.add(id);
            throw Object.assign(new Error("순환 참조가 있습니다."), { isCycle: true });
        }
        state.set(id, "active");
        stack.push(id);
        const node = nodes.get(id);
        const { area, item } = node;
        let result;

        try {
            if (area.type === "choice-total") {
                const choices = item.source.items.filter(choice => {
                    const control = (choice.fields || []).find(entry => entry.type === item.source.type);
                    return Boolean(control?.checked);
                });
                if (item.source.type === "radio" && choices.length > 1) throw new TypeError(`${id} 라디오 선택 상태가 올바르지 않습니다.`);
                const total = choices.reduce((sum, choice) => {
                    const choiceResult = evaluateNode(choice.id);
                    if (choiceResult.syntaxError) throw new Error(choiceResult.error);
                    return sum + choiceResult.value;
                }, 0);
                result = { value: total, syntaxError: false, error: "", cycle: false };
            }
            else if (area.type === "radio") {
                const control = (item.fields || []).find(entry => entry.type === area.type);
                if (!control?.checked) result = { value: 0, syntaxError: false, error: "", cycle: false };
                else {
                    const parsed = parseFormula(field(item, "formula-expression").value || "0");
                    result = calculateFormula(parsed, reference => {
                        const targetId = reference.startsWith("#") ? `=${reference.slice(1)}` : reference;
                        const dependency = evaluateNode(targetId);
                        if (dependency.syntaxError) throw new Error(dependency.error);
                        return dependency.value;
                    });
                }
            }
            else if (["formula", "result", "toggle", "individual-toggle"].includes(area.type)) {
                const expressionName = area.type === "result"
                    ? "result-expression"
                    : ["toggle", "individual-toggle"].includes(area.type)
                        ? ((area.type === "individual-toggle" ? item.toggleEnabled : area.toggleEnabled)
                            ? "toggle-on-expression"
                            : "toggle-off-expression")
                        : "formula-expression";
                const expression = field(item, expressionName).value || "";
                if (!expression.trim()) {
                    result = { value: 0, syntaxError: false, error: "", cycle: false };
                } else {
                    const parsed = parseFormula(expression);
                    result = calculateFormula(parsed, reference => {
                        const targetId = reference.startsWith("#") ? `=${reference.slice(1)}` : reference;
                        const target = nodes.get(targetId);
                        if (!target) throw new ReferenceError(`참조 항목을 찾을 수 없습니다: ${reference}`);
                        if (["formula", "result", "radio", "toggle", "individual-toggle", "choice-total"].includes(target.area.type)) {
                            const dependency = evaluateNode(targetId);
                            if (dependency.syntaxError) throw Object.assign(new Error(dependency.error), { isCycle: dependency.cycle });
                            return dependency.value;
                        }
                        return inputNumber(target);
                    });
                    if (result.syntaxError && stack.length && result.error.includes("순환 참조")) {
                        cycleIds.add(id);
                        result.cycle = true;
                    }
                }
            } else {
                result = { value: inputNumber(node), syntaxError: false, error: "", cycle: false };
            }
        } catch (error) {
            result = { value: NaN, syntaxError: true, error: error.message || "수식 계산 오류", cycle: Boolean(error.isCycle) };
            if (error.isCycle) cycleIds.add(id);
        }
        stack.pop();
        state.set(id, "done");
        if (cycleIds.has(id)) result.cycle = true;
        results.set(id, result);
        return result;
    };

    nodes.forEach((_, id) => {
        try { evaluateNode(id); } catch { /* Each node retains its own error result. */ }
    });

    const values = {};
    const errors = {};
    results.forEach((result, id) => {
        values[id] = result.value;
        if (id.startsWith("=")) values[`#${id.slice(1)}`] = result.value;
        if (result.syntaxError) errors[id] = { message: result.error, cycle: Boolean(result.cycle), syntaxError: true };
    });
    cycleIds.forEach(id => {
        if (!errors[id]) errors[id] = { message: "순환 참조가 있습니다.", cycle: true, syntaxError: true };
    });
    return { values, errors, cycleIds: [...cycleIds] };
}

function isFormulaInvalid(parsedValue) {
    return !parsedValue || parsedValue.syntaxError === true ||
        (Object.prototype.hasOwnProperty.call(parsedValue, "value") && !Number.isFinite(parsedValue.value));
}

function isInputInvalid(input) {
    if (!input || !input.validity) return false;
    if (input.matches(".range-min, .range-max")) {
        const row = input.closest(".calculator-element");
        const min = Number(row?.querySelector(".range-min")?.value);
        const max = Number(row?.querySelector(".range-max")?.value);
        return !Number.isFinite(min) || !Number.isFinite(max) || min >= max;
    }
    return !input.validity.valid;
}

window.CalculatorFormula = Object.freeze({
    parseFormula,
    calculateFormula,
    calculateCalculator,
    isFormulaInvalid,
    isInputInvalid
});
