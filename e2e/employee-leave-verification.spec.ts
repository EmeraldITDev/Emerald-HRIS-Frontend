import { test, expect } from "@playwright/test";
import { authHeaders, loadManifest, loginApi } from "./helpers/batch1";

test("employee return path, request history, final timeline and notification links", async ({ page, request }) => {
  test.setTimeout(120_000);
  const manifest = loadManifest();
  const api = `http://127.0.0.1:${process.env.E2E_API_PORT || "8010"}/api`;

  const employeeToken = await loginApi(request, manifest.users.employee.email, manifest.password);
  const managerToken = await loginApi(request, manifest.users.manager.email, manifest.password);
  const hrToken = await loginApi(request, manifest.users.hr.email, manifest.password);

  const submit = await request.post(`${api}/leave/submit-self`, {
    headers: authHeaders(employeeToken),
    multipart: {
      leave_type_id: String(manifest.leave_type_id),
      start_date: "2026-12-17",
      end_date: "2026-12-18",
      reason: "Focused employee leave verification",
      handover_contact_name: "E2E Cover",
      handover_contact_phone: "08030000000",
    },
  });
  expect(submit.status(), await submit.text()).toBe(200);
  const leave = (await submit.json()).data;

  const managerApproval = await request.post(`${api}/leave-approvals/${leave.id}/approve-manager`, {
    headers: authHeaders(managerToken),
  });
  expect(managerApproval.status(), await managerApproval.text()).toBe(200);

  const hrApproval = await request.post(`${api}/leave-approvals/${leave.id}/approve-hr`, {
    headers: authHeaders(hrToken),
  });
  expect(hrApproval.status(), await hrApproval.text()).toBe(200);

  const deepLink = `/attendance?tab=leave&view=requests&id=${leave.id}`;
  await page.goto(deepLink);
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(manifest.users.employee.email);
  await page.getByLabel("Password").fill(manifest.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(new RegExp(`/attendance\\?tab=leave&view=requests&id=${leave.id}$`));

  const details = page.getByRole("dialog");
  await expect(details).toContainText(`LR-${String(leave.id).padStart(6, "0")}`);
  await expect(details).toContainText("Approved");
  await expect(details).toContainText("Manager decision: E2E Manager");
  await expect(details).toContainText("HR decision: E2E HR");
  await expect(details).toContainText("Awaiting from: Completed");
  await details.getByRole("button", { name: "Close" }).first().click();

  await expect(page.getByRole("button", { name: /my leave requests/i })).toBeVisible();
  await page.getByRole("button", { name: /my leave requests/i }).click();
  const requestCard = page.locator("#my-leave-requests");
  await expect(requestCard).toContainText("Dec 17, 2026");
  await expect(requestCard).toContainText("Dec 18, 2026");
  await expect(requestCard).toContainText("Approved");

  const notifications = await request.get(`${api}/notifications?per_page=50`, {
    headers: authHeaders(employeeToken),
  });
  expect(notifications.ok(), await notifications.text()).toBeTruthy();
  const body = JSON.stringify(await notifications.json());
  expect(body).toContain("leave_submission_confirmed");
  expect(body).toContain("leave_progressed_to_hr");
  expect(body).toContain("leave_finally_approved");
  expect(body).toContain(deepLink);
});
