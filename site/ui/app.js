// @ts-check
import { h } from "preact";
import { useState } from "preact/hooks";
import { AppContext } from "./context.js";
import { LANGUAGES, names } from "./messages.js";
import { LangContext, useT } from "./i18n.js";
import { href, match, useRoute } from "./route.js";
import { SearchView } from "./views/search.js";
import { BlrView } from "./views/blr.js";
import { ReflexView } from "./views/reflex.js";
import { SourceView } from "./views/source.js";
import { FeedbackLink } from "./components/feedback.js";

const LOGO = new URL("../core/assets/logo/ghentcdh_logo_blue_text_transparent_bg_square.svg", import.meta.url).href;

export function App({ store, config, initialLanguage }) {
    const [lang, setLang] = useState(initialLanguage);
    const changeLang = (next) => {
        setLang(next);
        document.documentElement.lang = next;
        try {
            localStorage.setItem("bantulex-lang", next);
        } catch {}
    };
    return h(AppContext.Provider, { value: { store, config } },
        h(LangContext.Provider, { value: lang },
            h(Shell, { lang, changeLang })));
}

function Shell({ lang, changeLang }) {
    const t = useT();
    const { path, params } = useRoute();
    let blr, reflex, source;
    const page = (blr = match("/blr/:index", path))
        ? h(BlrView, { key: path, index: blr.index, params })
        : (reflex = match("/reflex/:id", path))
          ? h(ReflexView, { key: path, id: Number(reflex.id) })
          : (source = match("/source/:id", path))
            ? h(SourceView, { key: path, id: Number(source.id), params })
            : h(SearchView, { params });
    // On large screens the search, BLR and source pages fill the screen and
    // scroll inside their results; the reflex page is a document.
    const fill = reflex ? "" : blr || source ? "fill-split" : "fill-search";

    return h("div", { class: `shell ${fill}` },
        h(Header, { lang, changeLang }),
        h("main", { class: "site-main" }, page),
        h("footer", { class: "site-footer" },
            h("p", null, t("aboutText")),
            h("nav", { class: "feedback-links" },
                h(FeedbackLink, { kind: "issue" }),
                h(FeedbackLink, { kind: "suggestion" })),
            h("a", { href: "https://www.ghentcdh.ugent.be", target: "_blank", rel: "noopener noreferrer" },
                h("img", { src: LOGO, alt: "Ghent Centre for Digital Humanities", width: 36, height: 36 }))),
    );
}

function Header({ lang, changeLang }) {
    const t = useT();
    return h("header", { class: "site-header" },
        h("a", { class: "brand", href: href("/") },
            h("span", { class: "brand-mark", "aria-hidden": "true" }, "BL"),
            h("span", null, "BantuLex")),
        h("nav", { class: "header-tools" },
            h(LanguageSlider, { lang, changeLang }),
            h("button", { type: "button", class: "icon-button", title: t("theme"), "aria-label": t("theme"), onClick: toggleTheme },
                h("svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" },
                    h("circle", { cx: 8, cy: 8, r: 6.5, fill: "none", stroke: "currentColor", "stroke-width": 1.5 }),
                    h("path", { d: "M8 1.5a6.5 6.5 0 0 1 0 13z", fill: "currentColor" })))));
}

function LanguageSlider({ lang, changeLang }) {
    const t = useT();
    const [preview, setPreview] = useState(null);
    const index = preview ?? LANGUAGES.indexOf(lang);
    function position(event) {
        const { left, width } = event.currentTarget.getBoundingClientRect();
        const slot = Math.floor((event.clientX - left) * LANGUAGES.length / width);
        return Math.max(0, Math.min(LANGUAGES.length - 1, slot));
    }
    return h("div", {
        class: "language-slider", role: "radiogroup", "aria-label": t("language"),
        style: { "--slot": index, "--slots": LANGUAGES.length },
        onPointerDown(event) {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            setPreview(position(event));
        },
        onPointerMove(event) {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) setPreview(position(event));
        },
        onPointerUp(event) {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const selected = position(event);
            changeLang(LANGUAGES[selected]);
            event.currentTarget.querySelectorAll("input")[selected].focus({ preventScroll: true });
            setPreview(null);
        },
        onLostPointerCapture: () => setPreview(null),
        onPointerCancel: () => setPreview(null),
    }, LANGUAGES.map((code, i) => h("label", {
        key: code, lang: code, title: names[code], class: i === index ? "active" : "",
    }, h("input", {
        type: "radio", name: "interface-language", value: code, checked: code === lang,
        "aria-label": code.toUpperCase() + " · " + names[code], onChange: () => changeLang(code),
    }), code.toUpperCase())));
}

function toggleTheme() {
    const root = document.documentElement;
    const dark = root.dataset.theme
        ? root.dataset.theme === "dark"
        : window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try {
        localStorage.setItem("bantulex-theme", root.dataset.theme);
    } catch {}
}
