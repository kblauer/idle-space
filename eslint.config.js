import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/drizzle/**", "test-results/**", "playwright-report/**"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ["packages/client/**/*.{ts,tsx}"], ...reactHooks.configs.flat.recommended },
  // TypeScript already reports undefined names.
  { files: ["**/*.{ts,tsx}"], rules: { "no-undef": "off" } },
);
