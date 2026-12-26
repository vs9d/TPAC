import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 60000,
    fileParallelism: false,
    globalSetup: ["test/global-setup.ts"],
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://markar:markar@localhost:5432/markar_test",
      OTP_DEV_ECHO: "true",
      RUN_JOBS: "false",
      UPLOAD_DIR: "/tmp/markar-test-uploads",
    },
  },
});
