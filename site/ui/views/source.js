// @ts-check
import { h } from "preact";
import { useApp } from "../context.js";
import { useT } from "../i18n.js";
import { href, navigate } from "../route.js";
import { useQuery } from "../use-query.js";
import { readState, writeState } from "../search-state.js";
import { Results } from "../components/results.js";
import { Facts } from "../components/facts.js";

// The roles of a source entry (see SourceEntries in model.py): "primary" for
// the source of the reflex, "cited" for an older source that it quotes.
const ROLES = ["primary", "cited"];

/** The source row, and per role the number of reflexes that cite it so. */
async function loadSource(store, id) {
    const { row } = await store.queryRow("source", id);
    if (!row) return null;
    const count = (role) =>
        store
            .queryTable("reflex_search", { filters: { source: { type: "source", source: id, role } }, pageSize: 1 })
            .then((result) => result.totalRows);
    const counts = await Promise.all(ROLES.map(count));
    return { source: row, roles: ROLES.map((role, i) => ({ role, count: counts[i] })).filter((entry) => entry.count > 0) };
}

/** One source: what the database stores about it and the reflexes that cite it. */
export function SourceView({ id, params }) {
    const t = useT();
    const { store } = useApp();
    const state = readState(params, "reflex");
    const update = (changes, options) => navigate(`/source/${id}`, writeState({ ...state, ...changes }), options);
    const valid = Number.isInteger(id);
    const { data, loading, error } = useQuery(() => (valid ? loadSource(store, id) : null), String(id));

    const back = h("a", { class: "back-link", href: href("/") }, `← ${t("back")}`);
    if (loading && !data) return h("article", { class: "detail" }, back, h("p", { class: "muted" }, h("span", { class: "spinner" }), t("loading")));
    if (error) return h("article", { class: "detail" }, back, h("p", { class: "notice notice-error" }, t("error")));
    if (!data) return h("article", { class: "detail" }, back, h("h1", null, t("notFound")), h("p", null, t("sourceNotFound")));

    const { source, roles } = data;
    const facts = {
        ...source,
        year_uncertain: source.year_uncertain ? t("yes") : t("no"),
        ...Object.fromEntries(roles.map(({ role, count }) => [`role_${role}`, t("results", count)])),
    };

    return h("article", { class: "blr-layout" },
        h("div", { class: "detail blr-side" },
            back,
            h("header", { class: "detail-head" },
                h("p", { class: "eyebrow" }, t("sourceTitle")),
                h("h1", null, source.author_year || t("sourceTitle")),
                source.title && h("p", { class: "source-title" }, source.title),
                source.year_uncertain ? h("p", { class: "muted" }, t("yearUncertainText")) : null),
            h("div", { class: "detail-grid" },
                h("section", { class: "card" },
                    h("h2", null, t("sourceTitle")),
                    h(Facts, {
                        row: facts,
                        fields: ["author_year", "title", "year_uncertain", ...roles.map(({ role }) => `role_${role}`)],
                        showEmpty: true,
                    })))),
        h("section", { class: "blr-results" },
            h("h2", { class: "section-title" }, t("reflexesOfSource")),
            h(Results, {
                state,
                update,
                baseFilters: { source: { type: "source", source: id } },
            })),
    );
}
