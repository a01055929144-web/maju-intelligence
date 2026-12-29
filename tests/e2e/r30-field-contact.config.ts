import { defineConfig } from "@playwright/test";

// Static component layout check needs no logged-in server or live database.
export default defineConfig({ testDir: ".", testMatch: "r30-field-contact.spec.tsx", outputDir: "../../test-results/r30-field-contact" });
