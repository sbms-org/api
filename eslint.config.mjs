import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tsParser from "@typescript-eslint/parser";

export default defineConfig([globalIgnores(["dist", "node_modules"]), {
    languageOptions: {
        globals: {
            ...globals.node,
            ...globals.mocha,
        },

        parser: tsParser,
        ecmaVersion: 6,
        sourceType: "module",
    },

    rules: {
        "generator-star-spacing": [2, {
            before: true,
            after: true,
        }],

        "no-shadow": 0,
        "require-yield": 0,
        "no-param-reassign": 0,
        "comma-dangle": 0,
        "no-underscore-dangle": 0,
        "no-control-regex": 0,

        "func-names": 0,
        "no-unused-expressions": 0,
        "prefer-arrow-callback": 1,

        "no-use-before-define": [2, {
            functions: false,
        }],

        "space-before-function-paren": 0,
        "max-len": 0,
        semi: 0,
        strict: [2, "global"],
        "arrow-parens": 0,
        "no-plusplus": 0,
        "no-console": 0,
        "no-undef": 0,
        "new-cap": 0,
        "no-unused-vars": 0,
        "quote-props": 0,
        "dot-notation": 0,
    },
}]);