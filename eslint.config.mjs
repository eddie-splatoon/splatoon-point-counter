// eslint.config.mjs

import {defineConfig, globalIgnores} from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import eslintPrettier from "eslint-config-prettier"; // 1. Prettier連携
import reactHooksPlugin from "eslint-plugin-react-hooks"; // 3. React Hooks
import importPlugin from "eslint-plugin-import"; // 4. Import整理

// 層のルール（docs/architecture.md）。依存は内側の層にだけ向く。from の層を target の層から import するとエラー
const LEGACY = ["./lib", "./components"]; // src/ へ移している途中の置き場所（Issue #170）。内側の層からは使わない
const LAYER_ZONES = [
    {target: "./src/domain", from: ["./src/application", "./src/infrastructure", "./src/composition", "./src/presentation", "./app", ...LEGACY]},
    {target: "./src/application", from: ["./src/infrastructure", "./src/composition", "./src/presentation", "./app", ...LEGACY]},
    {target: "./src/infrastructure", from: ["./src/composition", "./src/presentation", "./app", ...LEGACY]},
    {target: "./src/composition", from: ["./src/presentation", "./app"]},
    {target: "./src/presentation", from: ["./src/infrastructure", "./src/composition", "./app"]},
    // 画面は、application のうち API の応答の型（dto.ts）だけを使える
    {target: "./src/presentation", from: "./src/application/**/!(dto).ts"},
    // ルートは、組み立て済みのユースケース（container.ts）を呼ぶ
    {target: "./app/api", from: ["./src/infrastructure", ...LEGACY]},
    {target: "./app/api", from: "./src/presentation/!(http)/**"},
];
const LAYER_MESSAGE = "依存は内側の層にだけ向ける（docs/architecture.md）";

const eslintConfig = defineConfig([
    // Next.jsとTypeScriptの基本設定
    ...nextVitals,
    ...nextTs,

    // 3. React Hooks のルールを適用
    {
        files: ["**/*.ts", "**/*.tsx"],
        plugins: {
            "react-hooks": reactHooksPlugin,
        },
        rules: {
            "react-hooks/rules-of-hooks": "error",
            "react-hooks/exhaustive-deps": "warn",
        },
    },

    // 4. Import の整理ルールを適用
    {
        files: ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx"],
        plugins: {
            import: importPlugin,
        },
        rules: {
            "import/order": [
                "error",
                {
                    groups: [
                        "builtin",
                        "external",
                        "internal",
                        "parent",
                        "sibling",
                        "index",
                        "object",
                        "type",
                    ],
                    "newlines-between": "always",
                    alphabetize: {
                        order: "asc",
                        caseInsensitive: true,
                    },
                },
            ],
            // インポート文を含む全ての波括弧 {} の内側にスペースを強制
            "object-curly-spacing": [
                "error",
                "always" // { motion, AnimatePresence } のようにスペースを強制
            ],
            // ... その他の import ルール ...
        },
    },

    // 5. 層のルール。テストは、実物を組み立てて確かめるので対象外
    {
        files: ["src/**/*.{ts,tsx}", "app/api/**/*.ts"],
        ignores: ["**/*.test.{ts,tsx}"],
        rules: {
            "import/no-restricted-paths": [
                "error",
                {zones: LAYER_ZONES.map((zone) => ({...zone, message: LAYER_MESSAGE}))},
            ],
        },
    },
    {
        files: ["src/{domain,application}/**/*.{ts,tsx}"],
        ignores: ["**/*.test.{ts,tsx}"],
        rules: {
            // node: を付けない書き方（"fs" など）も止める
            "import/no-nodejs-modules": "error",
            "no-restricted-imports": [
                "error",
                {patterns: [{group: ["next", "next/*", "react", "react-dom", "axios"], message: "domain と application は、実行環境やフレームワークに依存させない（docs/architecture.md）"}]},
            ],
        },
    },

    // tools/salmon-result/salmon_result.py が Node の型除去で直接読むので、import を解決できない
    {
        files: ["src/domain/salmon/{weapons,bosses}.ts"],
        rules: {
            "no-restricted-syntax": [
                "error",
                {selector: ":matches(ImportDeclaration, ImportExpression, ExportAllDeclaration, ExportNamedDeclaration[source])", message: "Python のスクリプトが Node で直接読むファイルには import を書かない（docs/architecture.md）"},
            ],
        },
    },

    // 1. Prettierとの競合回避（全てのルールの**最後に**配置）
    eslintPrettier,

    // Override default ignores of eslint-config-next.
    globalIgnores([
        // Default ignores of eslint-config-next:
        ".next/**",
        "out/**",
        "build/**",
        "next-env.d.ts",
        // Python virtualenv of tools/caption-stt (contains third-party JS files)
        "**/.venv/**",
    ]),
]);

export default eslintConfig;