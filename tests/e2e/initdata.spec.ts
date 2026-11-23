import { expect, test } from "@playwright/test";

test("forged initData is refused", async ({ request }) => {
  test.skip(!process.env.SERVER_URL, "Set SERVER_URL to check initData against a running Worker.");
  const response = await request.get(`${process.env.SERVER_URL}/api/me`, {
    headers: { "X-Telegram-Init-Data": "auth_date=1&user=%7B%22id%22%3A1%7D&hash=00" },
  });
  expect(response.status()).toBe(401);
});
