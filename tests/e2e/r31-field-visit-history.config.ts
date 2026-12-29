import { defineConfig } from "@playwright/test";

export default defineConfig({ testDir: ".", testMatch: "r31-field-visit-history.spec.tsx", outputDir: "../../test-results/r31-field-visit-history" });
