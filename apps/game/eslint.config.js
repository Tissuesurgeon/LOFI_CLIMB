export default [
  {
    files: ["src/game/**/*.{ts,tsx}", "src/screens/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/device/browser", "**/device/browser.js", "**/platform/telegram", "**/platform/telegram.js"],
              message: "Game and screen code uses the Device interface.",
            },
          ],
        },
      ],
    },
  },
];
