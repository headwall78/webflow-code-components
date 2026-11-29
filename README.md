# Code Components

React components deployed into Webflow as a code component library.

## Every time you open this project

```bash
nvm use        # switch to Node 22 (required by the Webflow CLI)
```

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (first time, or after pulling changes) |
| `npm run typecheck` | Check the TypeScript for mistakes |
| `npm run bundle` | Build the library locally to catch errors before deploying |
| `npm run deploy` | Upload the library to your Webflow workspace (asks you to log in the first time) |

## Adding a component

Each component lives in its own folder under `src/components/`:

```
src/components/Tag/
├── Tag.tsx          # the React component
├── Tag.css          # its styles (scoped automatically — Webflow renders it in Shadow DOM)
└── Tag.webflow.tsx  # tells Webflow its name and which props appear in the Designer
```

After deploying, find the library in the Webflow Designer's **Libraries** panel.
