import test from "node:test";
import assert from "node:assert/strict";
import { update, validate } from "../../scripts/translate-site.mjs";
import { catalogs } from "../../site/ui/messages.js";

test("all catalogs have matching keys, placeholders and intentional blanks", () => {
    for (const catalog of Object.values(catalogs)) validate(catalogs.en, catalog);
});
test("only send changed or missing text and keep reviewed wording", () => {
    const source = { a: "New", b: "Saved", c: "Missing" };
    const previous = { ...source, a: "Old" };
    const current = { a: "Oud", b: "Bewaard", obsolete: "Weg" };
    const result = update(source, previous, current, pending => {
        assert.deepEqual(pending, { a: "New", c: "Missing" });
        return { a: "Nieuw", c: "Ontbreekt" };
    });
    assert.deepEqual(result, { a: "Nieuw", b: "Bewaard", c: "Ontbreekt" });
    assert.deepEqual(update(source, source, result, assert.fail), result);
});
test("invalid outputs are rejected before writing", () => {
    for (const invalid of [{}, { a: "" }, { a: "{n}" }, { a: "{n} {x}" }, { a: 2 }]) {
        assert.throws(() => update({ a: "{n} {n}" }, {}, {}, () => invalid));
    }
});
