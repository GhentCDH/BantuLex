// @ts-check
import { createContext } from "preact";
import { useContext } from "preact/hooks";

export const LANGUAGES = ["en", "nl"];

// Words for the map legend, per colour column (blr_label, zone, branch).
const OTHER_EN = { blr_label: "other BLRs", zone: "other zones", branch: "other branches" };
const ONE_EN = { blr_label: "BLR index", zone: "Guthrie zone", branch: "branch" };
const MANY_EN = { blr_label: "BLR indices", zone: "Guthrie zones", branch: "branches" };
const NONE_EN = { blr_label: "no BLR", zone: "no zone", branch: "no branch" };
const NONE_HINT_EN = {
    blr_label: "Reflexes without a BLR index",
    zone: "Reflexes of a variety without a Guthrie zone",
    branch: "Reflexes of a variety without a branch",
};
const OTHER_NL = { blr_label: "overige BLR's", zone: "overige zones", branch: "overige takken" };
const ONE_NL = { blr_label: "BLR-index", zone: "Guthrie-zone", branch: "tak" };
const MANY_NL = { blr_label: "BLR-indexen", zone: "Guthrie-zones", branch: "takken" };
const NONE_NL = { blr_label: "geen BLR", zone: "geen zone", branch: "geen tak" };
const NONE_HINT_NL = {
    blr_label: "Reflexen zonder BLR-index",
    zone: "Reflexen van een variëteit zonder Guthrie-zone",
    branch: "Reflexen van een variëteit zonder tak",
};

const STRINGS = {
    en: {
        search: "Search",
        about: "About",
        loading: "Loading…",
        error: "Something went wrong",
        theme: "Toggle dark mode",
        soundStructure: "Sound structure",
        soundStructureHint: "Empty cells match anything. ∅ means the position must be empty.",
        meaning: "Meaning",
        meaningPlaceholder: "e.g. sheep",
        literal: "Literal",
        semantic: "Semantic (soon)",
        english: "English",
        french: "French",
        levelBlr: "BLR",
        levelReflex: "Reflex",
        meaningHint: {
            reflex: { en: "Whole words in the reflex meaning.", fr: "Whole words in the reflex translation (source gloss)." },
            blr: { en: "Whole words in the English BLR gloss.", fr: "Whole words in the French BLR gloss." },
        },
        clear: "Clear",
        clearAll: "Clear all filters",
        downloadCsv: "Download CSV",
        downloadCsvHint: "All rows of this result, with the table columns",
        results: (n) => `${n.toLocaleString("en")} reflex${n === 1 ? "" : "es"}`,
        blrResults: (n) => `${n.toLocaleString("en")} BLR${n === 1 ? "" : "s"}`,
        show: "Show",
        showReflexes: "Reflexes",
        showBlrs: "BLRs",
        table: "Table",
        map: "Map",
        words: "Words",
        wordsOf: "Show",
        wordTerm: "Reflex term",
        wordBlr: "BLR form",
        moreWords: (n) => `${n.toLocaleString("en")} more words`,
        colorBy: "Colour by",
        colorBlr: "BLR index",
        colorZone: "Guthrie zone",
        colorBranch: "Branch",
        guthrieZones: "Guthrie zones",
        noResults: "No reflexes match these filters.",
        noBlrResults: "No BLRs match these filters.",
        noLocation: "None of these reflexes has a location.",
        previous: "Previous",
        next: "Next",
        page: (page, total) => `Page ${page} of ${total}`,
        filter: "Filter",
        contains: "Contains…",
        findValue: "Find a value…",
        empty: "(empty)",
        moreValues: (n) => `${n.toLocaleString("en")} more, refine the search`,
        sortBy: "Sort by",
        other: (types) => `other (${types} types)`,
        // Map legend, per colour column: the grey entry that groups the values
        // beyond the palette, and the entry for rows without a value.
        legendOther: (column, n) => `${OTHER_EN[column] ?? "other"} (${n})`,
        legendOtherHint: (column, n, top) =>
            `${n} ${(n === 1 ? ONE_EN : MANY_EN)[column] ?? "values"} outside the ${top} most frequent in this result. ` +
            `The map has ${top} colours, so all others share this grey.`,
        legendNone: (column) => NONE_EN[column] ?? "none",
        legendNoneHint: (column) => NONE_HINT_EN[column] ?? "",
        details: "Details",
        back: "Back to search",
        blrTitle: (index) => `BLR ${index}`,
        noReconstruction: "There is no reconstruction with this BLR index.",
        reflexesOfBlr: "Reflexes",
        reflexTitle: "Reflex",
        notFound: "Not found",
        reflexNotFound: "There is no reflex with this id.",
        variety: "Variety",
        location: "Location",
        fieldwork: "Fieldwork",
        sources: "Sources",
        reconstruction: "Reconstruction",
        noBlr: "This reflex has no BLR index.",
        blrPending: "BLR pending",
        blrPendingText: "The reconstruction of this reflex is not published yet.",
        noBlrRow: "No reconstruction exists for this BLR index.",
        openBlr: "All reflexes of this BLR",
        sourceTitle: "Source",
        sourceNotFound: "There is no source with this id.",
        reflexesOfSource: "Reflexes citing this source",
        yearUncertainText: "The year of this source is uncertain.",
        yes: "yes",
        no: "no",
        feedbackHint: "Opens a form on GitHub (needs a GitHub account; what you write is public)",
        feedbackForm: {
            issue: {
                link: "Report a problem",
                title: "Problem on the BantuLex site",
                goal: "",
                problem: "",
            },
            suggestion: {
                link: "Suggestion",
                title: "Suggestion for BantuLex",
                goal: "Make a suggestion.",
                problem: "My suggestion: ",
            },
            reflex: {
                link: "Suggest a correction or reconstruction",
                title: ({ id, term }) => `Suggestion for reflex ${id}${term ? ` (${term})` : ""}`,
                goal: ({ id }) => `Suggest a correction or reconstruction for reflex ${id}.`,
                problem: ({ id, term, variety, guthrie, blr }) =>
                    `Reflex ${id}: ${[term, [variety, guthrie].filter(Boolean).join(", "), blr && `BLR ${blr}`].filter(Boolean).join(" · ")}\n\nMy suggestion (correction, reconstruction or addition): `,
            },
            "blr-proposal": {
                link: "Propose a BLR for this result",
                title: "BLR proposal based on a map",
                goal: "Propose a BLR index (or a new reconstruction) based on this map.",
                problem: "Proposed BLR index or reconstruction: \n\nReflexes it covers: \n\nArgument: ",
            },
        },
        aboutText:
            "BantuLex is a lexical database of Bantu languages, published by the Ghent Centre for Digital Humanities. The whole database runs in your browser.",
    },
    nl: {
        search: "Zoeken",
        about: "Over",
        loading: "Laden…",
        error: "Er ging iets mis",
        theme: "Donkere modus aan/uit",
        soundStructure: "Klankstructuur",
        soundStructureHint: "Lege vakken passen op alles. ∅ betekent dat de positie leeg moet zijn.",
        meaning: "Betekenis",
        meaningPlaceholder: "bv. sheep",
        literal: "Letterlijk",
        semantic: "Semantisch (binnenkort)",
        english: "Engels",
        french: "Frans",
        levelBlr: "BLR",
        levelReflex: "Reflex",
        meaningHint: {
            reflex: { en: "Hele woorden in de betekenis van de reflex.", fr: "Hele woorden in de vertaling van de reflex (brontekst)." },
            blr: { en: "Hele woorden in de Engelse BLR-glosse.", fr: "Hele woorden in de Franse BLR-glosse." },
        },
        clear: "Wis",
        clearAll: "Wis alle filters",
        downloadCsv: "Download CSV",
        downloadCsvHint: "Alle rijen van dit resultaat, met de kolommen van de tabel",
        results: (n) => `${n.toLocaleString("nl")} reflex${n === 1 ? "" : "en"}`,
        blrResults: (n) => `${n.toLocaleString("nl")} BLR${n === 1 ? "" : "'s"}`,
        show: "Toon",
        showReflexes: "Reflexen",
        showBlrs: "BLR's",
        table: "Tabel",
        map: "Kaart",
        words: "Woorden",
        wordsOf: "Toon",
        wordTerm: "Reflexterm",
        wordBlr: "BLR-vorm",
        moreWords: (n) => `nog ${n.toLocaleString("nl")} woorden`,
        colorBy: "Kleur volgens",
        colorBlr: "BLR-index",
        colorZone: "Guthrie-zone",
        colorBranch: "Tak",
        guthrieZones: "Guthrie-zones",
        noResults: "Geen reflexen voor deze filters.",
        noBlrResults: "Geen BLR's voor deze filters.",
        noLocation: "Geen van deze reflexen heeft een locatie.",
        previous: "Vorige",
        next: "Volgende",
        page: (page, total) => `Pagina ${page} van ${total}`,
        filter: "Filter",
        contains: "Bevat…",
        findValue: "Zoek een waarde…",
        empty: "(leeg)",
        moreValues: (n) => `nog ${n.toLocaleString("nl")}, verfijn de zoekterm`,
        sortBy: "Sorteer op",
        other: (types) => `overige (${types} types)`,
        legendOther: (column, n) => `${OTHER_NL[column] ?? "overige"} (${n})`,
        legendOtherHint: (column, n, top) =>
            `${n} ${(n === 1 ? ONE_NL : MANY_NL)[column] ?? "waarden"} buiten de ${top} meest voorkomende in dit resultaat. ` +
            `De kaart heeft ${top} kleuren, dus alle andere delen dit grijs.`,
        legendNone: (column) => NONE_NL[column] ?? "geen",
        legendNoneHint: (column) => NONE_HINT_NL[column] ?? "",
        details: "Details",
        back: "Terug naar zoeken",
        blrTitle: (index) => `BLR ${index}`,
        noReconstruction: "Er is geen reconstructie met deze BLR-index.",
        reflexesOfBlr: "Reflexen",
        reflexTitle: "Reflex",
        notFound: "Niet gevonden",
        reflexNotFound: "Er is geen reflex met dit id.",
        variety: "Variëteit",
        location: "Locatie",
        fieldwork: "Veldwerk",
        sources: "Bronnen",
        reconstruction: "Reconstructie",
        noBlr: "Deze reflex heeft geen BLR-index.",
        blrPending: "BLR in behandeling",
        blrPendingText: "De reconstructie van deze reflex is nog niet gepubliceerd.",
        noBlrRow: "Er bestaat geen reconstructie voor deze BLR-index.",
        openBlr: "Alle reflexen van deze BLR",
        sourceTitle: "Bron",
        sourceNotFound: "Er is geen bron met dit id.",
        reflexesOfSource: "Reflexen die deze bron vermelden",
        yearUncertainText: "Het jaar van deze bron is onzeker.",
        yes: "ja",
        no: "nee",
        feedbackHint: "Opent een formulier op GitHub (een GitHub-account is nodig; wat je schrijft is openbaar)",
        feedbackForm: {
            issue: {
                link: "Probleem melden",
                title: "Probleem op de BantuLex-site",
                goal: "",
                problem: "",
            },
            suggestion: {
                link: "Suggestie",
                title: "Suggestie voor BantuLex",
                goal: "Een suggestie doen.",
                problem: "Mijn suggestie: ",
            },
            reflex: {
                link: "Stel een correctie of reconstructie voor",
                title: ({ id, term }) => `Suggestie voor reflex ${id}${term ? ` (${term})` : ""}`,
                goal: ({ id }) => `Een correctie of reconstructie voorstellen voor reflex ${id}.`,
                problem: ({ id, term, variety, guthrie, blr }) =>
                    `Reflex ${id}: ${[term, [variety, guthrie].filter(Boolean).join(", "), blr && `BLR ${blr}`].filter(Boolean).join(" · ")}\n\nMijn voorstel (correctie, reconstructie of aanvulling): `,
            },
            "blr-proposal": {
                link: "Stel een BLR voor bij dit resultaat",
                title: "Voorstel BLR-index op basis van een kaart",
                goal: "Een BLR-index (of een nieuwe reconstructie) voorstellen op basis van deze kaart.",
                problem: "Voorgestelde BLR-index of reconstructie: \n\nReflexen die eronder vallen: \n\nArgumentatie: ",
            },
        },
        aboutText:
            "BantuLex is een lexicale databank van Bantoetalen, gepubliceerd door het Ghent Centre for Digital Humanities. De hele databank draait in je browser.",
    },
};

// Column and field labels shared by tables and detail pages.
const LABELS = {
    term: { en: "Term", nl: "Term" },
    meaning: { en: "Meaning", nl: "Betekenis" },
    translation: { en: "Translation", nl: "Vertaling" },
    blr_index: { en: "BLR", nl: "BLR" },
    blr_word: { en: "BLR form", nl: "BLR-vorm" },
    blr_english: { en: "BLR meaning", nl: "BLR-betekenis" },
    variety: { en: "Variety", nl: "Variëteit" },
    guthrie: { en: "Guthrie", nl: "Guthrie" },
    zone: { en: "Zone", nl: "Zone" },
    semantic_field: { en: "Semantic field", nl: "Semantisch veld" },
    part_of_speech: { en: "Part of speech", nl: "Woordsoort" },
    ipa: { en: "IPA", nl: "IPA" },
    term_morph_analysis: { en: "Morphological analysis", nl: "Morfologische analyse" },
    scientific_name: { en: "Scientific name", nl: "Wetenschappelijke naam" },
    notes: { en: "Notes", nl: "Opmerkingen" },
    word: { en: "Reconstruction", nl: "Reconstructie" },
    word_tone: { en: "With tone", nl: "Met toon" },
    english: { en: "English", nl: "Engels" },
    french: { en: "French", nl: "Frans" },
    noun_class: { en: "Noun class", nl: "Naamwoordklasse" },
    distribution: { en: "Distribution", nl: "Verspreiding" },
    proto_kk: { en: "Proto-KK", nl: "Proto-KK" },
    note: { en: "Note", nl: "Opmerking" },
    reliability: { en: "Reliability", nl: "Betrouwbaarheid" },
    contributor: { en: "Contributor", nl: "Bijdrager" },
    reflexes: { en: "Reflexes", nl: "Reflexen" },
    name_english: { en: "English name", nl: "Engelse naam" },
    name_french: { en: "French name", nl: "Franse naam" },
    name_bantu: { en: "Bantu name", nl: "Bantoenaam" },
    name_bastin: { en: "Bastin name", nl: "Bastin-naam" },
    branch: { en: "Branch", nl: "Tak" },
    bastin_index: { en: "Bastin index", nl: "Bastin-index" },
    guthrie_index: { en: "Guthrie index", nl: "Guthrie-index" },
    guthrie_plus: { en: "Guthrie+", nl: "Guthrie+" },
    place: { en: "Place", nl: "Plaats" },
    region: { en: "Region", nl: "Regio" },
    country: { en: "Country", nl: "Land" },
    coordinates: { en: "Coordinates", nl: "Coördinaten" },
    project: { en: "Project", nl: "Project" },
    collection_year: { en: "Collection year", nl: "Verzameljaar" },
    consultants: { en: "Consultants", nl: "Informanten" },
    archive: { en: "Archive", nl: "Archief" },
    data_collectors: { en: "Data collectors", nl: "Dataverzamelaars" },
    author_year: { en: "Author and year", nl: "Auteur en jaar" },
    title: { en: "Title", nl: "Titel" },
    year_uncertain: { en: "Year uncertain", nl: "Jaar onzeker" },
    role_primary: { en: "Primary source of", nl: "Primaire bron van" },
    role_cited: { en: "Cited (via another source) for", nl: "Geciteerd (via een andere bron) voor" },
};

export const LangContext = createContext("en");

/** Translation function for the current language. */
export function useT() {
    const lang = useContext(LangContext);
    const strings = STRINGS[lang] ?? STRINGS.en;
    return Object.assign((key, ...args) => {
        const value = strings[key] ?? STRINGS.en[key] ?? key;
        return typeof value === "function" ? value(...args) : value;
    }, { lang, label: (name) => LABELS[name]?.[lang] ?? LABELS[name]?.en ?? name });
}

export function initialLang() {
    try {
        const saved = localStorage.getItem("bantulex-lang");
        if (saved && LANGUAGES.includes(saved)) return saved;
    } catch {}
    return navigator.language?.toLowerCase().startsWith("nl") ? "nl" : "en";
}
