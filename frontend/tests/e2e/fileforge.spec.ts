import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

const FIXTURES_DIR = path.resolve(__dirname, "../../../backend/tests/fixtures");

test.describe("FileForge 3D WebGL & V1 SaaS End-to-End", () => {
  test("3D hero, scroll storytelling sections, navigation, search, tablet & mobile layouts work with zero console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");

    // Top minimal floating navigation
    const header = page.getByRole("banner");
    await expect(header.getByRole("link", { name: "FILEFORGE" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Image Studio" })).toBeVisible();
    await expect(header.getByRole("link", { name: "PDF Studio" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Security" })).toBeVisible();

    // Lower-left hero headline and right CTAs
    await expect(page.getByRole("heading", { name: /Your Files\.\s*Reimagined\./i })).toBeVisible();
    await expect(
      page.getByText(/CONVERT\s+\/\s+COMPRESS\s+\/\s+OPTIMIZE\s+\/\s+PROTECT/i),
    ).toBeVisible();
    await expect(
      page.getByText("One powerful workspace for everything your files need."),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Explore FileForge/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Start Processing/i })).toBeVisible();

    // Verify real WebGL canvas mounts cleanly (or fallback on non-GL environments) and Pause 3D works
    const canvasCount = await page.locator("canvas").count();
    if (canvasCount > 0) {
      await expect(page.locator("canvas").first()).toBeVisible();
      const pauseBtn = page.getByRole("button", { name: /Pause 3D/i });
      if (await pauseBtn.isVisible()) {
        await pauseBtn.click();
        await expect(page.getByRole("button", { name: /Play 3D/i })).toBeVisible();
        await page.getByRole("button", { name: /Play 3D/i }).click();
      }
    }

    // All 5 scroll storytelling chapters present and legible
    await expect(
      page.getByRole("heading", { name: /Every Image\.\s*Perfectly Optimized\./i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Documents,\s*Under Control\./i }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: /Your Files Stay Yours\./i })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Ready to Transform Your Files\?/i }),
    ).toBeVisible();

    // Deferred post-v1 tools remain absent
    await expect(page.getByText("DOCX to PDF")).toHaveCount(0);

    // Real capability search inside #studios works
    const studios = page.locator("#studios");
    const search = studios.getByPlaceholder("Search tools...");
    await search.fill("Target-Size");
    await expect(
      studios.getByRole("link", { name: /Target-Size Image Compressor/i }),
    ).toBeVisible();
    await expect(studios.getByRole("link", { name: /Merge PDFs/i })).toHaveCount(0);
    await search.fill("");
    await expect(studios.getByRole("link", { name: /Merge PDFs/i })).toBeVisible();

    // Tablet viewport layout check (no horizontal overflow)
    await page.setViewportSize({ width: 768, height: 1024 });
    const tabletOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(tabletOverflow).toBe(false);

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: /Delete my files now/i })).toBeVisible();
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileOverflow).toBe(false);

    expect(errors).toEqual([]);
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

    const slider = page.getByLabel("Before / After Comparison Split");
    await expect(slider).toBeVisible();
    await slider.fill("75");

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: /Download WEBP/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.webp$/i);
    const savedPath = await download.path();
    expect(savedPath).toBeTruthy();
    const bytes = await readFile(savedPath!);
    expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");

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
