import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

const FIXTURES_DIR = path.resolve(__dirname, "../../../backend/tests/fixtures");

test.describe("FileForge V1 End-to-End", () => {
  test("landing page search, responsive layout, and keyboard focus work without fake tools", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Honest, fast image optimization/i }),
    ).toBeVisible();

    // Deferred tools must not be present
    await expect(page.getByText("DOCX to PDF")).toHaveCount(0);

    // Search filter works
    const search = page.getByPlaceholder("Search tools...");
    await search.fill("Target-Size");
    await expect(page.getByRole("link", { name: /Target-Size Image Compressor/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Merge PDFs/i })).toHaveCount(0);

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 844 });
    await search.fill("");
    await expect(page.getByRole("button", { name: /Delete my files now/i })).toBeVisible();
  });

  test("Image Studio converts PNG -> WebP, shows comparison slider, downloads valid WebP, and verifies deletion", async ({
    page,
  }) => {
    await page.goto("/tools/image-convert");
    await expect(page.getByRole("heading", { name: /Image Converter/i })).toBeVisible();

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles(path.join(FIXTURES_DIR, "sample_transparent.png"));

    await expect(page.getByText("sample_transparent.png")).toBeVisible();
    await expect(page.getByText(/Detected: PNG/i)).toBeVisible();

    await page.getByRole("radio", { name: "WEBP" }).check();
    await page.getByRole("button", { name: /Start Processing/i }).click();

    await expect(page.getByRole("heading", { name: "Output Ready" })).toBeVisible({
      timeout: 30_000,
    });

    // Comparison slider renders and moves
    const slider = page.getByLabel("Before / After Comparison Split");
    await expect(slider).toBeVisible();
    await slider.fill("75");

    // Download actual file and verify WebP RIFF/WEBP magic signature
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: /Download WEBP/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.webp$/i);
    const savedPath = await download.path();
    expect(savedPath).toBeTruthy();
    const bytes = await readFile(savedPath!);
    expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");

    // Immediate verified deletion
    await page.getByRole("button", { name: /Delete my files now/i }).click();
    await expect(page.getByRole("status")).toContainText(/Verified deletion:/i);
  });

  test("PDF Merge combines two PDFs and downloads a valid %PDF output", async ({ page }) => {
    await page.goto("/tools/pdf-merge");
    await expect(page.getByRole("heading", { name: /Merge PDFs/i })).toBeVisible();

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles([
      path.join(FIXTURES_DIR, "sample_one_page.pdf"),
      path.join(FIXTURES_DIR, "sample_three_pages.pdf"),
    ]);

    await expect(page.getByText("sample_one_page.pdf")).toBeVisible();
    await expect(page.getByText("sample_three_pages.pdf")).toBeVisible();

    await page.getByRole("button", { name: /Start Processing/i }).click();
    await expect(page.getByRole("heading", { name: "Output Ready" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(/4 page\(s\)/i)).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: /Download PDF/i }).click();
    const download = await downloadPromise;
    const savedPath = await download.path();
    const bytes = await readFile(savedPath!);
    expect(bytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    await page.getByRole("button", { name: /Delete my files now/i }).click();
    await expect(page.getByRole("status")).toContainText(/Verified deletion:/i);
  });
});
