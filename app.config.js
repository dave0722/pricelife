// Extends app.json. PRICELIFE_BASE_URL lets the web build live under a sub-path (e.g. GitHub Pages "/pricelife").
module.exports = ({ config }) => {
  const base = process.env.PRICELIFE_BASE_URL;
  if (base) config.experiments = { ...(config.experiments || {}), baseUrl: base.replace(/\/$/, '') };
  return config;
};
