// @ts-check
/**
 * Links to the feedback issue form on GitHub (`feedback` in config.json),
 * prefilled through the form's field ids. The site has no backend, so this
 * is the only channel; reporters need a GitHub account and their issue is
 * public. `page` is always the current URL, which holds the whole view
 * state (search, filters, map), so the team sees exactly what was shown.
 */
import { h } from "preact";
import { useApp } from "../context.js";
import { useT } from "../i18n.js";

/**
 * The issue form URL for `kind` ("issue", "suggestion", "reflex" or
 * "blr-proposal"); `context` fills the per-reflex texts.
 * @param {{ url: string, template: string }} feedback
 * @param {(key: string, ...args: any[]) => string} t
 * @param {string} kind
 * @param {object} [context]
 */
export function feedbackUrl(feedback, t, kind, context = {}) {
    const params = new URLSearchParams({ template: feedback.template });
    const text = t("feedbackForm")[kind];
    const fields = { title: text.title, goal: text.goal, page: location.href, problem: text.problem };
    for (const [field, value] of Object.entries(fields)) {
        const filled = typeof value === "function" ? value(context) : value;
        if (filled) params.set(field, filled);
    }
    return `${feedback.url}?${params}`;
}

/**
 * @param {{ kind: string, context?: object, label?: string, class?: string }} props
 */
export function FeedbackLink({ kind, context = {}, label, class: className = "feedback-link" }) {
    const t = useT();
    const { config } = useApp();
    if (!config.feedback?.url) return null;
    const build = () => feedbackUrl(config.feedback, t, kind, context);
    // The URL can change without a render (e.g. a map move), so it is built again on use.
    const refresh = (event) => (event.currentTarget.href = build());
    return h("a", {
        class: className,
        href: build(),
        target: "_blank",
        rel: "noopener noreferrer",
        title: t("feedbackHint"),
        onClick: refresh,
        onAuxClick: refresh,
        onContextMenu: refresh,
    }, label ?? t("feedbackForm")[kind].link);
}
