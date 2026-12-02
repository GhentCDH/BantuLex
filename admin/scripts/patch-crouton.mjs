import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
// Narrow corrections to the pinned Crouton 0.2.0 distribution.
// Bundle filenames are content-hashed, so each patch locates its file by the code it rewrites.
// Every patch is idempotent and warns (instead of failing install) when its target has changed upstream.
const dist = (pkg) => join('node_modules/@ghentcdh', pkg, 'dist');
// A dev-only package (crouton-cli, crouton-prisma) is absent after `pnpm prune --prod` in the image build: skip it.
const jsFiles = (pkg) =>
  existsSync(dist(pkg)) ? readdirSync(dist(pkg)).filter((f) => /\.c?js$/.test(f)).map((f) => join(dist(pkg), f)) : [];
const skipped = (name, pkg) => console.log(`crouton patch: ${name} (skipped: @ghentcdh/${pkg} is not installed)`);
function patch(name, pkg, from, to, applied = to) {
  const files = jsFiles(pkg).map((file) => [file, readFileSync(file, 'utf8')]);
  if (!files.length) return skipped(name, pkg);
  if (files.some(([, source]) => source.includes(applied))) return console.log(`crouton patch: ${name} (already applied)`);
  const targets = files.filter(([, source]) => source.includes(from));
  if (!targets.length) return console.warn(`crouton patch: ${name} — target not found; check whether upstream fixed it`);
  for (const [file, source] of targets) writeFileSync(file, source.replace(from, to));
  console.log(`crouton patch: ${name} (${targets.length} file${targets.length > 1 ? 's' : ''})`);
}
/** Like patch(), for targets that contain minified names: `from` is a regular expression, `to` its replacer. */
function patchRegExp(name, pkg, from, to, applied) {
  const files = jsFiles(pkg).map((file) => [file, readFileSync(file, 'utf8')]);
  if (!files.length) return skipped(name, pkg);
  if (files.some(([, source]) => source.includes(applied))) return console.log(`crouton patch: ${name} (already applied)`);
  const targets = files.filter(([, source]) => from.test(source));
  if (!targets.length) return console.warn(`crouton patch: ${name} — target not found; check whether upstream fixed it`);
  for (const [file, source] of targets) writeFileSync(file, source.replace(from, to));
  console.log(`crouton patch: ${name} (${targets.length} file${targets.length > 1 ? 's' : ''})`);
}
// Preserve empty TEXT values if the generated schema accepts them: Crouton turns "" into null for every nullable
// field, which would erase the difference between an empty text and SQL NULL. Null remains null.
patch(
  'empty TEXT',
  'crouton-api',
  'if (out[key] === "" && this.nullableKeys.includes(key)) {',
  'if (out[key] === "" && this.nullableKeys.includes(key) && !this.schema.shape[key]?.safeParse("").success) {',
);
// Computed columns listed in layout.table.items are placed by an order built from the regular columns only, so they
// all ended up after the regular ones (e.g. fieldwork's project and collection year after "data entered by").
patch(
  'computed column order',
  'crouton-api',
  'order: nodeFieldIdOrder(resolveLayoutContext(layout, columns.filter((c) => !c.computed), kind), kind)',
  'order: nodeFieldIdOrder(resolveLayoutContext(layout, columns, kind), kind)',
);
// A resource-backed autocomplete shows "Create new" whenever the related resource can be created, ignoring
// fieldInput.options.enableCreate: false (relations are picked here, never created from another form).
// The options object is the one whose `.resource` the preceding rememberValue reads.
patchRegExp(
  'autocomplete enableCreate',
  'crouton-vue',
  /(rememberValue: \(\w+, \w+\) => \{\n[^\n]*\((\w+)\.resource, [^\n]*\n\t*\},\n\t*enableCreate: )(!!\((\w+)\.operations\.create && \4\.schema\?\.ui\),)/,
  (_, head, options, rest) => `${head}${options}.enableCreate !== false && ${rest}`,
  '.enableCreate !== false && !!(',
);
// The autocomplete control drops fieldInput.options.clearable, so an optional relation could not be cleared in a form.
patch('autocomplete clearable option', 'crouton-vue', '\t"enableCreate",\n\t"dataField",\n\t"skipAuth"\n]', '\t"enableCreate",\n\t"dataField",\n\t"skipAuth",\n\t"clearable"\n]');
// The render function's first argument is the component context, whose `uischema` prop carries the options; the
// regular expression keeps this independent of the bundle's minified variable names.
patchRegExp(
  'autocomplete clearable prop',
  'crouton-vue',
  /(return \((\w+), \w+\) => (\w+)\.value \? [^\n]*\n(?:[^\n]*\n){0,6}?\t*"enable-create": \3\.value\.enableCreate,)/,
  (_, head, ctx) => `${head}\n\t\t\tclearable: !!${ctx}.uischema?.options?.clearable,`,
  '.uischema?.options?.clearable,',
);
// Its clear button only empties the text; the form value stays until a change event, so emit one.
patch(
  'autocomplete clear',
  'crouton-vue',
  'a("update:modelValue", ""), a("clear"), g(() => s.value?.focus());',
  'a("update:modelValue", ""), a("change", void 0), a("clear"), g(() => s.value?.focus());',
);
// A failed delete shows only "Error deleting data", while a failed create or save shows the server's message. Use the
// message extractor of the save handlers just above it (e.g. for the 409 that names the records still referring to it).
patchRegExp(
  'delete error message',
  'crouton-vue',
  /(\.error\(([$\w]+)\(\w+\) \?\? "Error saving data"\)[\s\S]{0,800}?\.catch\(\((\w+)\) => \(console\.error\(\3\), [$\w]+\.error\()("Error deleting data"\))/,
  (_, head, extract, error, rest) => `${head}${extract}(${error}) ?? ${rest}`,
  ' ?? "Error deleting data")',
);
// Search, filters and page size go back to page 1, but a new sort (header click or the column menu's sort) kept the
// current page, so the rows seemed to jump. The list state's updateRequest now resets the page whenever the sort
// changes and no page is given.
patchRegExp(
  'sort resets page',
  'crouton-vue',
  /(updateRequest = \((\w+)\) => \{\n\t*let \w+ = \{\n\t*\.\.\.this\.requestData\.value,\n(\t*))(\.\.\.\2\n)/,
  (_, head, request, indent, rest) => `${head}..."sort" in ${request} && !("page" in ${request}) && { page: 1 },\n${indent}${rest}`,
  ' && !("page" in ',
);
// Prisma orders only by the chosen column, so rows with equal values (e.g. 709 sources with "year uncertain" false)
// came back in any order and could move between pages. Add the id as a tiebreaker.
patch(
  'sort id tiebreaker',
  'crouton-api',
  'if (allowed && root !== this.config.idField && !allowed.includes(root)) return void 0;\n    return buildSort(sort, sortDir);',
  'if (allowed && root !== this.config.idField && !allowed.includes(root)) return void 0;\n    const idField = this.config.idField ?? "id";\n    return root === idField ? buildSort(sort, sortDir) : [buildSort(sort, sortDir), { [idField]: "asc" }];',
);
// Computed (calculated) columns cannot be sorted by Prisma, but their table header offered sorting, and the server
// silently ignored it. A computed column may declare the column-level `sortId` (a Prisma path such as `region.name`
// or `location.place.name`): its header sends that path and the server sorts on it. Without a sortId the header is
// not sortable. Three patches: carry sortId to the calculated column, put it (or sortable: false) on its table
// element, and let safeSort accept a sort path that a column declares as its sortId.
patch(
  'computed column sortId',
  'crouton-api',
  '  type: c.computed?.type ?? "string",\n  ...c.fieldInput && {\n    fieldInput: c.fieldInput\n  }\n})), "toCalculatedColumns");',
  '  type: c.computed?.type ?? "string",\n  ...c.sortId && { sortId: c.sortId },\n  ...c.fieldInput && {\n    fieldInput: c.fieldInput\n  }\n})), "toCalculatedColumns");',
);
patch(
  'computed column table sort',
  'crouton-api',
  '  scope: `#/properties/${c.id}`,\n  options: {\n    label: c.label ?? c.id\n  }\n} : {',
  '  scope: `#/properties/${c.id}`,\n  options: {\n    label: c.label ?? c.id,\n    ...c.sortId ? { sortId: c.sortId } : { sortable: false }\n  }\n} : {',
);
patch(
  'declared sortId',
  'crouton-api',
  'safeSort(sort, sortDir) {\n    if (!sort) return void 0;\n',
  'safeSort(sort, sortDir) {\n    if (!sort) return void 0;\n    if ((this.config.columns ?? []).some((c) => c.sortId === sort && c.id !== sort)) return [buildSort(sort, sortDir), { [this.config.idField ?? "id"]: "asc" }];\n',
);
// The resource validator accepts dotted relation paths (`place.name`, `location.region.name`) in
// operations.findAll.filter but rejects them in .search, although the search query supports them (each path becomes a
// nested `contains`). Accept them in both. The same check is bundled in the API, the core, the CLI (`crouton
// validate`) and the Prisma generator.
for (const pkg of ['crouton-api', 'crouton-core', 'crouton-cli', 'crouton-prisma']) {
  patch(`dotted search paths (${pkg})`, pkg, 'if (key === "filter" && id.includes(".")) continue;', 'if (id.includes(".")) continue;');
}
// Enter in a filter value applies the filters, as the Apply button does, in the Filters panel and in the filter section
// of the column header menu. Enter on a button (the field and operator dropdowns are buttons) or inside an open
// dropdown keeps its own behaviour. The handler goes on the panel element; the apply function is the onClick of the
// panel's "actions.apply" button.
const applyOnEnter = (apply) =>
  `onKeydown: (event) => { event.key === "Enter" && !event.isComposing && !event.target.closest?.("button, select, textarea, [role=combobox], [role=listbox], [popover=manual]") && (event.preventDefault(), ${apply}()); },`;
patchRegExp(
  'filter panel: apply on Enter',
  'crouton-vue',
  /("data-testid": "filter-panel",)([\s\S]{0,4000}?\{ onClick: (\w+) \}, \{\n\t*default: \w+\(\(\) => \[\w+\(\w+\(\w+\(\w+\)\("actions\.apply")/,
  (_, panel, rest, apply) => `${panel} ${applyOnEnter(apply)}${rest}`,
  '"data-testid": "filter-panel", onKeydown:',
);
patchRegExp(
  'column menu filter: apply on Enter',
  'crouton-vue',
  /("data-testid": "column-menu-panel",)([\s\S]{0,8000}?\{\n\t*size: "xs",\n\t*onClick: (\w+)\n\t*\}, \{\n\t*default: \w+\(\(\) => \[\w+\(\w+\(\w+\(\w+\)\("actions\.apply")/,
  (_, panel, rest, apply) => `${panel} ${applyOnEnter(apply)}${rest}`,
  '"data-testid": "column-menu-panel", onKeydown:',
);
