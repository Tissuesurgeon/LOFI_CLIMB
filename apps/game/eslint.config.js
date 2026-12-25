import parser from "@typescript-eslint/parser";

export default [
  { files: ["src/**/*.{ts,tsx}"], languageOptions: { parser } },
  {
    files: ["src/game/**/*.{ts,tsx}", "src/screens/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/device/browser", "**/device/browser.js"],
              message: "Game and screen code uses the Device interface.",
            },
          ],
        },
      ],
    },
  },
];
