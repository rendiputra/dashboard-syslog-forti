import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import tseslint from "typescript-eslint";

/**
 * Local UI guard rules for Phase 1+ code.
 * Inline styles are allowed only for object literals whose every key is a CSS
 * custom property (e.g. style={{ "--chart-height": height }}).
 */
const localUiPlugin = {
  rules: {
    "no-inline-style": {
      meta: {
        type: "problem",
        docs: { description: "Disallow raw inline style objects except CSS custom-property passing." },
        schema: [],
        messages: {
          forbidden:
            "Inline style={{}} is banned. Use Tailwind utilities/tokens; only CSS custom-property objects like style={{ \"--var\": value }} are allowed.",
        },
      },
      create(context) {
        function isCssVariableObject(expression) {
          let candidate = expression;
          if (candidate?.type === "TSAsExpression") candidate = candidate.expression;
          if (!candidate || candidate.type !== "ObjectExpression" || candidate.properties.length === 0) {
            return false;
          }
          return candidate.properties.every((property) => {
            if (property.type !== "Property" || property.computed) return false;
            if (property.key.type === "Identifier") return property.key.name.startsWith("--");
            if (property.key.type === "Literal") {
              return typeof property.key.value === "string" && property.key.value.startsWith("--");
            }
            return false;
          });
        }

        return {
          JSXAttribute(node) {
            if (node.name.type !== "JSXIdentifier" || node.name.name !== "style") return;
            const value = node.value;
            const allowed =
              value?.type === "JSXExpressionContainer" && isCssVariableObject(value.expression);
            if (!allowed) context.report({ node, messageId: "forbidden" });
          },
        };
      },
    },
    "no-clickable-nonsemantic": {
      meta: {
        type: "problem",
        docs: { description: "Disallow onClick handlers on non-semantic div/span elements." },
        schema: [],
        messages: {
          forbidden:
            "Do not attach onClick to <div>/<span>. Use a semantic <button>/<a> or add proper interactive semantics.",
        },
      },
      create(context) {
        return {
          JSXOpeningElement(node) {
            if (node.name.type !== "JSXIdentifier") return;
            if (node.name.name !== "div" && node.name.name !== "span") return;
            const hasOnClick = node.attributes.some(
              (attribute) =>
                attribute.type === "JSXAttribute" &&
                attribute.name.type === "JSXIdentifier" &&
                attribute.name.name === "onClick",
            );
            if (hasOnClick) context.report({ node, messageId: "forbidden" });
          },
        };
      },
    },
  },
};

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { local: localUiPlugin },
    rules: {
      "local/no-inline-style": "error",
      "local/no-clickable-nonsemantic": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  /*
   * Scoped Phase 1 exceptions for untouched Phase 2–6 legacy files only.
   * These are non-a11y rules; no jsx-a11y rule is disabled anywhere.
   */
  {
    files: ["src/components/charts/WorldChoropleth.tsx"],
    rules: {
      // Phase 0 P2-2 inline height style; remove in Phase 5/6.
      "local/no-inline-style": "off",
    },
  },
  {
    files: ["src/pages/traffic/EndpointTracePage.tsx"],
    rules: {
      // Phase 0 P2-1 literal NUL byte regex; remove in Phase 5.
      "no-control-regex": "off",
    },
  },
  {
    files: ["src/hooks/useGlobalFilters.ts"],
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: {
      // Frozen sliding-window contract intentionally calls Date.now() in render; revisit in Phase 3.
      "react-hooks/purity": "off",
    },
  },
  {
    files: ["src/pages/sdwan/SdwanPage.tsx", "src/pages/system/SystemHealthPage.tsx"],
    rules: {
      // Phase 0 legacy hook dependency warnings; refactor in Phase 5.
      "react-hooks/exhaustive-deps": "off",
    },
  },
);
