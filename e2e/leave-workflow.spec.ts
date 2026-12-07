import { test, expect } from "@playwright/test";
import { authHeaders, loadManifest, loginApi, loginUi } from "./helpers/batch1";

test.describe.configure({ mode: "serial" });

test("employee → manager → HR leave workflow with exact deep links", async ({ page, request }) => {
  test.setTimeout(180_000);
  const manifest = loadManifest();
  const api = `http://127.0.0.1:${process.env.E2E_API_PORT || "8010"}/api`;

  await loginUi(page, manifest.users.employee.email, manifest.password);
  await page.goto("/attendance?tab=leave");
  await expect(page.getByRole("button", { name: /apply for leave/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /my leave requests/i })).toBeVisible();

  const employeeToken = await loginApi(request, manifest.users.employee.email, manifest.password);
  const submit = await request.post(`${api}/leave/submit-self`, {
    headers: authHeaders(employeeToken),
    multipart: {
      leave_type_id: String(manifest.leave_type_id),
      start_date: "2026-12-15",
      end_date: "2026-12-16",
      reason: "E2E leave workflow",
      handover_contact_name: "E2E Cover",
      handover_contact_phone: "08030000000",
    },
  });
  expect(submit.status(), await submit.text()).toBe(200);
  const leave = (await submit.json()).data;
  expect(leave.workflow_status).toBe("pending");

  await page.goto(`/attendance?tab=leave&id=${leave.id}`);
  await expect(page.getByRole("dialog")).toContainText("Awaiting line manager approval");
  await expect(page.getByRole("dialog")).toContainText("E2E Manager");

  const otherToken = await loginApi(request, manifest.users.other_manager.email, manifest.password);
  const denied = await request.post(`${api}/leave-approvals/${leave.id}/approve-manager`, {
    headers: authHeaders(otherToken),
  });
  expect(denied.status()).toBe(403);

  await loginUi(page, manifest.users.manager.email, manifest.password);
  await page.goto(`/approvals/leave?stage=manager&id=${leave.id}`);
  await expect(page.getByRole("dialog")).toContainText(`LR-${String(leave.id).padStart(6, "0")}`);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("button", { name: /^Approve$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Approve$/ }).click();
  await expect(page.getByText(/leave approved/i).first()).toBeVisible();

  const managerToken = await loginApi(request, manifest.users.manager.email, manifest.password);
  const afterManager = await request.get(`${api}/leave/${leave.id}`, { headers: authHeaders(managerToken) });
  expect((await afterManager.json()).data.workflow_status).toBe("line_manager_approved");

  await loginUi(page, manifest.users.hr.email, manifest.password);
  await page.goto(`/approvals/leave?stage=hr&id=${leave.id}`);
  await expect(page.getByRole("dialog")).toContainText("Awaiting HR approval");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("button", { name: /^Approve$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Approve$/ }).click();
  await expect(page.getByText(/leave approved/i).first()).toBeVisible();

  const hrToken = await loginApi(request, manifest.users.hr.email, manifest.password);
  const afterHr = await request.get(`${api}/leave/${leave.id}`, { headers: authHeaders(hrToken) });
  expect((await afterHr.json()).data.workflow_status).toBe("hr_approved");

  await loginUi(page, manifest.users.employee.email, manifest.password);
  await page.goto(`/attendance?tab=leave&id=${leave.id}`);
  await expect(page.getByRole("dialog")).toContainText("Approved");

  const employeeNotifications = await request.get(`${api}/notifications?per_page=50`, {
    headers: authHeaders(employeeToken),
  });
  const raw = JSON.stringify(await employeeNotifications.json());
  expect(raw).toContain("leave_submission_confirmed");
  expect(raw).toContain("leave_progressed_to_hr");
  expect(raw).toContain("leave_finally_approved");
  expect(raw).toContain(`/attendance?tab=leave&view=requests&id=${leave.id}`);
});
