/**
 * Drops `@font-face` rules whose source is an inline `data:` URL.
 *
 * `@fangxinyan/aster-ui/core.css` embeds Inter as a ~64 KB base64 woff2. Inlined into the
 * render-blocking CSS it delays first paint, and the app already loads Inter through next/font
 * (app/layout.tsx), so the font was downloaded twice. Runs after Tailwind has inlined the imports.
 */
const plugin = () => ({
  postcssPlugin: 'strip-inline-fonts',
  OnceExit(root) {
    root.walkAtRules('font-face', (rule) => {
      let inline = false;
      rule.walkDecls('src', (decl) => {
        if (/url\(\s*['"]?data:/i.test(decl.value)) inline = true;
      });
      if (inline) rule.remove();
    });
  },
});
plugin.postcss = true;

module.exports = plugin;
