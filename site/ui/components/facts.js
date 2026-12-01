// @ts-check
import { h } from "preact";
import { useT } from "../i18n.js";

const isEmpty = (value) => value == null || value === "";

/**
 * Definition list of `fields` of `row`; values may be vnodes. Empty fields
 * are left out, or with `showEmpty` listed with a muted "—", so readers see
 * which information is missing.
 */
export function Facts({ row, fields, showEmpty = false }) {
    const t = useT();
    const shown = showEmpty ? fields : fields.filter((field) => !isEmpty(row?.[field]));
    if (!shown.length) return h("p", { class: "muted" }, "—");
    return h("dl", { class: "facts" },
        shown.map((field) => {
            const empty = isEmpty(row?.[field]);
            return [
                h("dt", { key: `${field}-t` }, t.label(field)),
                h("dd", { key: `${field}-d`, class: empty ? "muted" : null }, empty ? "—" : row[field]),
            ];
        }));
}
