// @ts-check
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { chooseLanguage, LANGUAGES, translator } from "./messages.js";

export const LangContext = createContext("en");
const translations = Object.fromEntries(LANGUAGES.map(code => [code, translator(code)]));

export function useT() {
    return translations[useContext(LangContext)];
}

export function initialLang() {
    let saved;
    try {
        saved = localStorage.getItem("bantulex-lang");
    } catch {}
    return chooseLanguage(saved, navigator.languages?.length ? navigator.languages : [navigator.language || "en"]);
}
