import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalogs, names } from "../site/ui/messages.js";

const slots = text => (text.match(/\{\w+\}/g) ?? []).sort().join();

export function validate(source, output) {
    if (Object.keys(source).length !== Object.keys(output).length) throw Error("Unexpected translation keys");
    for (const [key, text] of Object.entries(source)) {
        const value = output[key];
        if (typeof value !== "string" || !!text !== !!value.trim() || slots(text) !== slots(value)) {
            throw Error("Invalid translation for " + key);
        }
    }
}

export function update(source, previous, current, translate) {
    const keys = Object.keys(source);
    const changed = keys.filter(key => previous[key] !== source[key] || !Object.hasOwn(current, key));
    const pending = Object.fromEntries(changed.map(key => [key, source[key]]));
    const translated = changed.length ? translate(pending) : {};
    validate(pending, translated);
    const result = Object.fromEntries(keys.map(key => [key, translated[key] ?? current[key]]));
    validate(source, result);
    return result;
}

function translate(language, messages) {
    const input = JSON.stringify({ language, messages });
    if (process.env.SITE_TRANSLATOR) {
        return JSON.parse(execFileSync(process.env.SITE_TRANSLATOR, [], { input, encoding: "utf8" }));
    }
    const cwd = mkdtempSync(join(tmpdir(), "bantulex-"));
    try {
        const keys = Object.keys(messages);
        const schema = {
            type: "object", additionalProperties: false, required: keys,
            properties: Object.fromEntries(keys.map(key => [key, { type: "string" }])),
        };
        writeFileSync(join(cwd, "schema.json"), JSON.stringify(schema));
        const prompt = `Translate these English BantuLex historical linguistics interface messages into ${names[language]}.
Preserve placeholders, empty strings, whitespace, the example sheep, BLR, IPA and proper names.
Reflex means a linguistic descendant. Keep the keys exactly. Do not use tools.\n${input}`;
        execFileSync("codex", ["exec", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only",
            "--output-schema", "schema.json", "--output-last-message", "result.json", "-"],
            { cwd, input: prompt, stdio: ["pipe", "ignore", "inherit"] });
        return JSON.parse(readFileSync(join(cwd, "result.json"), "utf8"));
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}

if (import.meta.main) {
    const snapshot = new URL("./site-translation-source.json", import.meta.url);
    const previous = JSON.parse(readFileSync(snapshot, "utf8"));
    const { en, ...targets } = catalogs;
    const changes = [];
    for (const [code, current] of Object.entries(targets)) {
        const result = update(en, previous, current, messages => translate(code, messages));
        if (JSON.stringify(result) !== JSON.stringify(current)) {
            changes.push([new URL(`../site/ui/locales/${code}.js`, import.meta.url), "export default " + JSON.stringify(result, null, 4) + ";\n"]);
        }
    }
    for (const [file, text] of changes) writeFileSync(file, text);
    if (JSON.stringify(previous) !== JSON.stringify(en)) writeFileSync(snapshot, JSON.stringify(en, null, 4) + "\n");
    console.log(`Validated all catalogs. Updated ${changes.length}.`);
}
