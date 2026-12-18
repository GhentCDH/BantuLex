import test from "node:test";
import assert from "node:assert/strict";
import { chooseLanguage, LANGUAGES, translator } from "../../site/ui/messages.js";
test("preserve existing labels and interpolation", () => {
  assert.equal(translator("nl").label("meaning"), "Betekenis");
  assert.equal(translator("en")("results", 1), "1 reflex");
  assert.equal(translator("nl")("results", 2), "2 reflexen");
  assert.equal(translator("en")("meaningHint").blr.fr, "Whole words in the French BLR gloss.");
  assert.equal(translator("en")("feedbackForm").reflex.title({id: 7}), "Suggestion for reflex 7");
});

test("saved language wins, then supported browser preferences, then English", () => {
    assert.equal(chooseLanguage("nl", ["fr"]), "nl");
    assert.equal(chooseLanguage("xx", ["de", "pt-BR"]), "pt");
    assert.equal(chooseLanguage(null, ["sw-KE"]), "sw");
    assert.equal(chooseLanguage(undefined, ["de"]), "en");
    assert.equal(chooseLanguage(null, []), "en");
    assert.equal(translator("unknown")("search"), "Search");
});

for (const lang of LANGUAGES) {
    test(lang + " formats counts, map legends and feedback without changing data", () => {
        const t = translator(lang);
        for (const n of [0, 1, 2, 1000]) {
            for (const key of ["results", "blrResults", "moreWords", "moreValues"]) {
                assert.ok(t(key, n).includes(n.toLocaleString(lang)));
            }
            for (const column of ["zone", "branch", "blr_label", "unknown"]) {
                const hint = t("legendOtherHint", column, n, 7);
                assert.ok(hint.includes(n.toLocaleString(lang)));
                assert.ok(hint.includes("7"));
                assert.doesNotMatch(hint, /undefined|NaN|[{}]/);
            }
        }
        const form = t("feedbackForm").reflex;
        const row = { id: 21, term: "sí{term}$&", variety: "Mfinu", guthrie: "B83", blr: 12 };
        assert.ok(form.title(row).includes(row.term));
        assert.ok(form.problem(row).includes("sí{term}$& · Mfinu, B83 · BLR 12"));
        assert.equal(t("blrTitle", "001"), "BLR 001");
    });
}
