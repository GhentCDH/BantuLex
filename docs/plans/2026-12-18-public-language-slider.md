# Public language slider implementation plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Resolve [#131](https://github.com/GhentCDH/BantuLex/issues/131) by adding French, Portuguese, Spanish and Swahili to the public BantuLex interface and making all six languages selectable in the header.

**Architecture:** Keep the existing Preact language context and serve checked-in translations with the static site. Generate translations from English interface configuration during maintenance. Use a single-choice control with a sliding highlight because languages are discrete choices.

**Tech Stack:** Preact, browser ES modules, CSS, Intl, Node built-in test runner and just.

---

### 1. Separate text from formatting

1. Create `tests/site/i18n.test.mjs`. Start with these tests and run `node --test tests/site/i18n.test.mjs`. Expect a missing module.
   ```js
   import test from "node:test";
   import assert from "node:assert/strict";
   import { translator } from "../../site/ui/messages.js";
   test("preserve existing labels and interpolation", () => {
     assert.equal(translator("nl").label("meaning"), "Betekenis");
     assert.equal(translator("en")("results", 1), "1 reflex");
     assert.equal(translator("nl")("results", 2), "2 reflexen");
     assert.equal(translator("en")("meaningHint").blr.fr, "Whole words in the French BLR gloss.");
     assert.equal(translator("en")("feedbackForm").reflex.title({id: 7}), "Suggestion for reflex 7");
   });
   ```
2. Extract English and Dutch from `site/ui/i18n.js` into `site/ui/locales/en.js` and `site/ui/locales/nl.js`. Export plain objects with messages, field labels, legend variants and feedback text. Add keys for the language group, startup phases and database error. Preserve intentional empty fields, line breaks and searchable examples.
3. In `site/ui/messages.js`, implement the pure translator. Keep the existing callable, .lang and .label API. Store complete sentence templates such as `{count} reflexes`, use Intl.NumberFormat and Intl.PluralRules with one/other and other as default. Keep column selection, optional reflex details and feedback formatting in JS. Substitute named slots once with a replacement callback. Resolve missing leaves against English before formatting. Keep `useT()` as the context adapter.
4. Repeat the test command. Expect green for both existing languages. Commit the extraction as one change.

### 2. Generate and verify the four new catalogs

1. Create `tests/site/translate.test.mjs` with a fake translator. Verify missing and changed English leaves are submitted, unchanged reviewed translations survive, and malformed answers with a missing key or changed placeholder fail without overwriting files. Run `node --test tests/site/translate.test.mjs` and expect the missing generator failure.
2. Add `scripts/translate-site.mjs` and `just translate-site` running `node scripts/translate-site.mjs`. Use a configurable translation executable supplied via `SITE_TRANSLATOR`, invoked directly with JSON on stdin and JSON on stdout. Provide a default adapter using the installed Codex CLI in read-only mode with a structured JSON output schema. Pass only public English UI strings, key paths, target language and terminology guidance. Never include a database, user query or rendered feedback. Keep translation out of build and deploy.
3. Use a source snapshot in `scripts/site-translation-source.json` to identify changed leaves. Translate FR/PT/ES/SW on first run. Preserve existing Dutch and supply new Dutch keys. Require matching key sets, string types, placeholder multisets and intentional blanks. Stage all answers before writing, serialize as JSON literals in ES modules and update the snapshot last. Fail clearly if the translator fails. Document the command, adapter and review procedure in `README.md`.
4. Run `just translate-site` to create `site/ui/locales/{fr,pt,es,sw}.js`. Review terminology for reflex, reconstruction, gloss and noun class, keeping BLR, IPA and Guthrie intact. Check Swahili count agreement and avoid translating the English search example into an invalid query. Flag uncertain terms for speaker review.
5. Register all six modules in `site/ui/messages.js`. Extend the tests to compare raw catalog leaves before fallback and exercise 0, 1, 2 and 1000, all legend columns, feedback placeholders and missing-key fallback. Run `node --test tests/site/*.test.mjs` and repeat `just translate-site`. Expect passing tests, no second translation calls and no further diff. Commit generator and catalogs together.

### 3. Apply the language before database startup

1. Add tests in `tests/site/i18n.test.mjs` for saved NL over browser FR, unsupported saved values, blocked storage, regional tags and unsupported preferences. Expect the new locale cases to fail initially.
2. Define one ordered registry in `site/ui/messages.js` and derive LANGUAGES from it.
   ```js
   export const names = { en: "English", nl: "Nederlands", fr: "Français",
     pt: "Português", es: "Español", sw: "Kiswahili" };
   export function chooseLanguage(saved, preferences) {
     if (Object.hasOwn(names, saved)) return saved;
     return preferences.map(tag => tag.toLowerCase().split("-")[0])
       .find(code => Object.hasOwn(names, code)) ?? "en";
   }
   ```
3. In `site/ui/i18n.js`, safely read bantulex-lang and use navigator.languages with navigator.language as backup. In `site/main.js` resolve once, set document.documentElement.lang, translate all progress messages and pass the initial language into `site/ui/app.js`. Pass a translated failure heading into `site/ui/components/status.js`, keeping technical details intact. Use a neutral placeholder in `site/index.html` to avoid an English flash.
4. Run `node --test tests/site/*.test.mjs`. Expect pt-BR → pt, sw-KE → sw, unsupported-only → en. Commit startup changes.

### 4. Replace the header switch and verify interaction

1. Run `just build-site` then `just pihka-up` with a local development database. At http://localhost:9161 verify the existing buttons lack the sliding indicator and drag interaction.
2. In Header in `site/ui/app.js` replace the language buttons with a localized radio group. Display **EN · NL · FR · PT · ES · SW** next to the theme button. Use native radios sharing a name, checked from lang, with full native names and codes as accessible labels. Route changes through changeLang. Keep the existing storage key, update HTML lang and leave the route, filters, gloss language and database session untouched.
3. In `site/style.css` use a dedicated six-column grid and a single absolutely positioned highlight with width one sixth and transform translateX(selectedIndex × 100%). Support tapping any code and pointer dragging with capture, clamped index, commit on release and cancellation restoring the prior choice. Preserve native keyboard navigation and visible focus. Disable transitions for reduced motion. Wrap the selector onto a second header row when needed. Leave shared .segmented results controls unchanged.
4. Check `site/ui/components/point-map.js`, `word-map.js` and `base-map.js` under that directory. Popups mount separately. Refresh their language or close stale popups on change without resetting the camera.
5. Rebuild with `just build-site` and reload. Test all six choices with mouse, touch and keyboard at 320px and desktop widths in both themes. Confirm a single active choice, readable codes, no overflow, persistence after reload and correct HTML lang. Test a filtered French gloss search, pagination, maps, BLR, reflex and source pages. Check feedback URL text without submitting. Verify switching does not refetch the database, reset search state or translate lexical records. Simulate a database load failure to verify translated startup text.
6. Run `node --test tests/site/*.test.mjs` and `git diff --check`. Expect all tests passing and no whitespace errors. Commit header and popup changes. Keep `site/config.json`, vendor/pihka, admin and published data out of the change.
