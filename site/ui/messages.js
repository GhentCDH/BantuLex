import en from "./locales/en.js";
import nl from "./locales/nl.js";

import fr from "./locales/fr.js";
import pt from "./locales/pt.js";
import es from "./locales/es.js";
import sw from "./locales/sw.js";

export const catalogs = { en, nl, fr, pt, es, sw };
export const names = { en: "English", nl: "Nederlands", fr: "Français", pt: "Português", es: "Español", sw: "Kiswahili" };
export const LANGUAGES = Object.keys(names);

export function chooseLanguage(saved, preferences) {
    if (LANGUAGES.includes(saved)) return saved;
    return preferences.map(tag => tag.toLowerCase().split("-")[0])
        .find(code => LANGUAGES.includes(code)) ?? "en";
}

export function translator(code) {
    const lang = LANGUAGES.includes(code) ? code : "en";
    const strings = catalogs[lang];
    const numbers = new Intl.NumberFormat(lang);
    const plurals = new Intl.PluralRules(lang);
    const get = key => strings[key] ?? en[key] ?? key;
    const fill = (key, values) => get(key).replace(/\{(\w+)\}/g, (_, name) => values[name]);
    const counted = (key, n, top) => {
        const form = plurals.select(n) === "one" ? "one" : "other";
        return fill(key + "." + form, { count: numbers.format(n), top });
    };
    const meaningHint = {};
    for (const level of ["reflex", "blr"]) {
        meaningHint[level] = { en: get(`meaningHint.${level}.en`), fr: get(`meaningHint.${level}.fr`) };
    }
    const feedbackForm = {};
    for (const kind of ["issue", "suggestion", "reflex", "blr-proposal"]) {
        const prefix = "feedbackForm." + kind + ".";
        feedbackForm[kind] = Object.fromEntries(["link", "title", "goal", "problem"].map(field => [field, get(prefix + field)]));
    }
    Object.assign(feedbackForm.reflex, {
        title: ({ id, term }) => fill("feedbackForm.reflex.title", { id, details: term ? ` (${term})` : "" }),
        goal: ({ id }) => fill("feedbackForm.reflex.goal", { id }),
        problem: ({ id, term, variety, guthrie, blr }) => fill("feedbackForm.reflex.problem", {
            id, details: [term, [variety, guthrie].filter(Boolean).join(", "), blr && `BLR ${blr}`].filter(Boolean).join(" · "),
        }),
    });

    function t(key, a, b, c) {
        switch (key) {
            case "meaningHint": return meaningHint;
            case "feedbackForm": return feedbackForm;
            case "download": return fill(key, { mb: a });
            case "page": return fill(key, { page: numbers.format(a), total: numbers.format(b) });
            case "blrTitle": return fill(key, { index: a });
            case "other": return fill(key, { types: numbers.format(a) });
            case "results": case "blrResults": case "moreWords": case "moreValues":
                return counted(key, a);
            case "legendOther": case "legendOtherHint": case "legendNone": case "legendNoneHint": {
                const column = ["blr_label", "zone", "branch"].includes(a) ? a : "default";
                const field = key + "." + column;
                return key === "legendOtherHint" ? counted(field, b, c) : fill(field, { count: numbers.format(b) });
            }
            default: return get(key);
        }
    }
    return Object.assign(t, { lang, label: name => strings["label." + name] ?? en["label." + name] ?? name });
}
