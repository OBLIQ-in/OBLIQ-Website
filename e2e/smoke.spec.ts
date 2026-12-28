import { expect, test } from "@playwright/test";

test("homepage loads with the hero and every section", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Keep in sync with the sections rendered by src/app/page.tsx
  for (const id of ["hero", "clients", "contribute", "features", "testimonial", "testimonials", "pricing", "blog"]) {
    await expect(page.locator(`section#${id}`)).toBeAttached();
  }
  await expect(page.getByRole("contentinfo")).toBeVisible();
});

test("desktop nav links navigate to their pages", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });

  await nav.getByRole("link", { name: "Pricing" }).click();
  await expect(page).toHaveURL("/pricing");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await nav.getByRole("link", { name: "Blog" }).click();
  await expect(page).toHaveURL("/blog");
  await expect(nav.getByRole("link", { name: "Blog" })).toHaveAttribute("aria-current", "page");
});

test("logo cloud renders social proof headline and wordmarks", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section#clients");
  await expect(section).toBeAttached();
  await expect(section.getByText("Trusted by 1+ CA firms, startups, freelancers and studios")).toBeVisible();
  for (const mark of ["Theo", "Amsterdam", "Savannah", "Milano", "Luminous"]) {
    await expect(section.getByText(mark).first()).toBeVisible();
  }
});

test("pricing toggle switches between annual and monthly prices", async ({ page }) => {
  await page.goto("/#pricing");
  const toggle = page.getByRole("radiogroup", { name: "Billing period" });
  const annually = toggle.getByRole("radio", { name: "Annually" });
  const monthly = toggle.getByRole("radio", { name: "Monthly" });

  await expect(annually).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("$198", { exact: true })).toBeVisible();
  await expect(page.getByText("$18", { exact: true })).toBeHidden();

  await monthly.click();
  await expect(monthly).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("$18", { exact: true })).toBeVisible();
  await expect(page.getByText("$198", { exact: true })).toBeHidden();
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("menu opens and closes", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Open menu" });
    const menu = page.locator("#mobile-menu");

    await toggle.click();
    await expect(page.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
    await expect(menu.getByRole("link", { name: "Pricing" })).toBeVisible();

    await page.getByRole("button", { name: "Close menu" }).click();
    await expect(page.getByRole("button", { name: "Open menu" })).toHaveAttribute("aria-expanded", "false");
  });
});

test("navbar content fits inside the pill at tablet and desktop widths", async ({ page }) => {
  await page.goto("/");
  for (const width of [768, 820, 1023, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const { scrollWidth, clientWidth } = await page
      .locator(".navbar-pill")
      .evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    expect(scrollWidth, `navbar overflows at ${width}px`).toBeLessThanOrEqual(clientWidth);
  }
});

test("join form shows validation errors", async ({ page }) => {
  await page.goto("/contact-us");
  await page.getByRole("button", { name: "Submit" }).click();

  const name = page.getByLabel("Name");
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Please enter your name.")).toBeVisible();
  await expect(page.getByText("Please add a link to your resume.")).toBeVisible();

  // Scoped to <main>: the footer newsletter has its own "Email address" field
  await page.getByRole("main").getByLabel("Email").fill("not-an-email");
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Please enter a valid email address", { exact: false })).toBeVisible();

  const linkedin = page.getByLabel("LinkedIn Profile");
  await linkedin.fill("my linkedin");
  await linkedin.blur();
  await expect(linkedin).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#join-linkedin-error")).toHaveText("Please enter a full link starting with https://");
});

test("join API rejects applications the form would reject", async ({ request }) => {
  const valid = {
    name: "Jane Smith",
    email: "jane@example.com",
    linkedin: "https://www.linkedin.com/in/jane",
    position: "Community & Support Lead",
    resume: "https://example.com/resume.pdf",
  };

  const bad = await request.post("/api/join", {
    data: { ...valid, email: "x", linkedin: "y", github: "z", resume: "javascript:alert(1)", position: "CEO" },
  });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).fields).toEqual(["email", "linkedin", "github", "position", "resume"]);

  const notObject = await request.post("/api/join", { data: "null", headers: { "Content-Type": "application/json" } });
  expect(notObject.status()).toBe(400);

  const honeypot = await request.post("/api/join", { data: { ...valid, company: "spam" } });
  expect(honeypot.status()).toBe(200);
  expect(await honeypot.json()).toEqual({ ok: true });

  // A valid application gets past the checks (the test server has no form service configured)
  const ok = await request.post("/api/join", { data: valid });
  expect(ok.status()).toBe(503);
});

test("join form shows sending, retry, and success states", async ({ page }) => {
  await page.goto("/contact-us");
  await page.getByLabel("Name").fill("Jane Smith");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("jane@example.com");
  await page.getByLabel("LinkedIn Profile").fill("https://www.linkedin.com/in/jane");
  await page.getByLabel("Position Applying For").selectOption("Community & Support Lead");
  await page.getByLabel("Resume Link").fill("https://example.com/resume.pdf");

  let submissions = 0;
  await page.route("**/api/join", async (route) => {
    submissions += 1;
    expect(route.request().postDataJSON().company).toBe("");
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({
      status: submissions === 1 ? 502 : 200,
      contentType: "application/json",
      body: JSON.stringify(submissions === 1 ? { error: "send-failed" } : { ok: true }),
    });
  });

  const form = page.locator("form").filter({ has: page.getByLabel("LinkedIn Profile") });
  const submit = form.locator('button[type="submit"]');
  await submit.click();
  await expect(form.getByText("Sending…")).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(form.getByRole("alert")).toContainText("Please try again");
  await expect(submit).toBeEnabled();

  await submit.click();
  await expect(form.getByRole("status")).toContainText("Thanks, Jane Smith!");
  expect(submissions).toBe(2);
});

test("old /contact URL redirects to /contact-us", async ({ page }) => {
  await page.goto("/contact");
  await expect(page).toHaveURL("/contact-us");
});

test("product buttons go to the app or email, never the job form", async ({ page }) => {
  await page.goto("/");
  const app = "https://app.obliq.in";
  await expect(page.locator('[data-analytics-cta="navbar"]')).toHaveAttribute("href", app);
  await expect(page.locator('[data-analytics-cta="hero"]')).toHaveAttribute("href", app);

  const pricing = page.locator("section#pricing");
  await expect(pricing.getByRole("link", { name: "Try Obliq free" })).toHaveAttribute("href", app);
  await expect(pricing.getByRole("link", { name: "Get started" })).toHaveAttribute("href", app);
  await expect(pricing.getByRole("link", { name: "Contact sales" })).toHaveAttribute(
    "href",
    "mailto:support@obliq.in?subject=Obliq%20Enterprise",
  );

  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Contact", exact: true })).toHaveAttribute(
    "href",
    "mailto:support@obliq.in",
  );
  await expect(page.getByRole("navigation").first().getByRole("link", { name: "Join Our Team" })).toHaveAttribute("href", "/contact-us");
  await expect(page.locator('a[href="/contact"]')).toHaveCount(0);
});

test("blog index links to a post that renders", async ({ page }) => {
  await page.goto("/blog");
  const firstPost = page.locator('main a[href^="/blog/"]').first();
  const href = await firstPost.getAttribute("href");
  await firstPost.click();
  await expect(page).toHaveURL(href!);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
