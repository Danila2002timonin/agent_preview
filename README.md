# Agent Preview

Static GitHub Pages preview for agent results.

## Local preview

Run a static server from this folder:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

## Adding tenders

Each tender folder must have this structure:

```text
tenders/<tender_id>/
  conclusion.json
  criteria_results.json
  table_results.json
```

Because GitHub Pages is static, the browser cannot list folders automatically.
After adding tender folders, update `tenders/index.json` and embedded `data.js`.

You can generate it with:

```bash
python generate_manifest.py
```

`data.js` lets `index.html` work even when opened directly through `file://`.
