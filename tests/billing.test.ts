// The plan check (app/billing.server.ts), with the Partner API mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingEnabled, hasActivePlan, planPageUrl } from "../app/billing.server";

const reply = (body: unknown, ok = true) =>
  vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 429, json: async () => body });

describe("billing", () => {
  beforeEach(() => {
    process.env.SHOPIFY_PARTNER_ORG_ID = "123";
    process.env.SHOPIFY_PARTNER_API_ACCESS_TOKEN = "token";
    process.env.SHOPIFY_APP_GID = "gid://shopify/App/1";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SHOPIFY_PARTNER_ORG_ID;
    delete process.env.SHOPIFY_PARTNER_API_ACCESS_TOKEN;
    delete process.env.SHOPIFY_APP_GID;
    delete process.env.SHOPIFY_APP_HANDLE;
  });

  it("is off until all three Partner settings are present", () => {
    expect(billingEnabled()).toBe(true);
    delete process.env.SHOPIFY_APP_GID;
    expect(billingEnabled()).toBe(false);
  });

  it("links to Shopify's plan page for the store and app", () => {
    expect(planPageUrl("cool-shop.myshopify.com")).toBe(
      "https://admin.shopify.com/store/cool-shop/charges/boostify/pricing_plans",
    );
    process.env.SHOPIFY_APP_HANDLE = "boostify-2";
    expect(planPageUrl("cool-shop.myshopify.com")).toContain("/charges/boostify-2/");
  });

  it("asks the Partner API for this store's subscription", async () => {
    const fetchMock = reply({ data: { activeSubscription: { billingPeriod: "MONTHLY" } } });
    vi.stubGlobal("fetch", fetchMock);
    expect(await hasActivePlan("gid://shopify/Shop/a")).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://partners.shopify.com/123/api/2026-07/graphql.json");
    expect(init.headers["X-Shopify-Access-Token"]).toBe("token");
    expect(JSON.parse(init.body).variables).toEqual({
      appId: "gid://shopify/App/1",
      shopId: "gid://shopify/Shop/a",
    });
  });

  it("remembers a confirmed plan for a few minutes", async () => {
    const fetchMock = reply({ data: { activeSubscription: { billingPeriod: "MONTHLY" } } });
    vi.stubGlobal("fetch", fetchMock);
    await hasActivePlan("gid://shopify/Shop/b");
    await hasActivePlan("gid://shopify/Shop/b");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports no plan, and checks again next time", async () => {
    const fetchMock = reply({ data: { activeSubscription: null } });
    vi.stubGlobal("fetch", fetchMock);
    expect(await hasActivePlan("gid://shopify/Shop/c")).toBe(false);
    expect(await hasActivePlan("gid://shopify/Shop/c")).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws instead of reporting 'no plan' when the Partner API fails", async () => {
    vi.stubGlobal("fetch", reply({ errors: [{ message: "Throttled" }] }, false));
    await expect(hasActivePlan("gid://shopify/Shop/d")).rejects.toThrow(/Partner API request failed/);
    vi.stubGlobal("fetch", reply({ errors: [{ message: "Access denied" }] }));
    await expect(hasActivePlan("gid://shopify/Shop/d")).rejects.toThrow(/Access denied/);
  });
});
