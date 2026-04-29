import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: ["node_modules/**"]
  },
  js.configs.recommended,
  {
    files: ["js/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.es2024,
        Alerts: "readonly",
        App: "readonly",
        Calibration: "readonly",
        Camera: "readonly",
        DrawingUtils: "readonly",
        FilesetResolver: "readonly",
        Orientation: "readonly",
        PoseDetector: "readonly",
        PoseLandmarker: "readonly",
        PostureAnalyzer: "readonly",
        UI: "readonly"
      }
    },
    rules: {
      "no-console": "off",
      "no-unused-vars": [
        "error",
        {
          args: "none",
          caughtErrors: "none",
          varsIgnorePattern: "^DrawingUtils$"
        }
      ]
    }
  }
];
