(function () {
    const key = "calc-creator-calculators-v1";

    function load() {
        try {
            const saved = JSON.parse(localStorage.getItem(key) || "[]");
            return Array.isArray(saved) ? saved : [];
        } catch {
            return [];
        }
    }

    function save(calculators) {
        localStorage.setItem(key, JSON.stringify(calculators));
    }

    window.CalculatorStore = {
        load,
        save,
        get(id) {
            return load().find(calculator => calculator.id === id) || null;
        }
    };
})();
