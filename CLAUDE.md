# Webflow Code Components library

React components deployed into Webflow (React → Webflow). Not a website: there is no dev server; components are tested by deploying and using them in the Webflow Designer.

- Components: `src/components/<Name>/` with `<Name>.tsx`, `<Name>.css`, `<Name>.webflow.tsx`.
- Webflow CLI 2.18: `npm run bundle` (= `webflow devlink bundle`) to verify, `npm run deploy` (= `webflow devlink import`) to upload. The older `library bundle/share` commands are deprecated. Prop API: `props.Text({ name, defaultValue })`, `props.Variant({ name, options, defaultValue })`, etc.
- Use plain CSS imports, not CSS modules: Webflow's bundler exposes CSS modules as named exports only, and Shadow DOM already scopes styles.
- Needs Node ≥22.13 (`.nvmrc`). The default `node` on this machine is 20.9, so use `~/.nvm/versions/node/v22.19.0/bin`.
- The agent shell has `NODE_ENV=production` set, so install with `NODE_ENV=development npm install --include=dev`, otherwise devDependencies are skipped.
- The owner is new to VS Code, git and the terminal: explain steps plainly and give exact commands.
