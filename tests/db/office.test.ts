/**
 * The office decisions board: admins read and write it, staff and customers never see it.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { setupDatabase, teardown, as, createUser } from "./helpers";

let admin: string, staff: string, customer: string;
const user = (uid: string) => ({ role: "authenticated", uid }) as const;

beforeAll(async () => {
  setupDatabase();
  admin = await createUser("office-admin@example.com", { role: "admin" });
  staff = await createUser("office-staff@example.com", { role: "staff" });
  customer = await createUser("office-customer@example.com");
});
afterAll(teardown);

describe("office decisions", () => {
  it("lets an admin add, decide and delete a decision", async () => {
    await as(user(admin), async (c) => {
      const { rows: [d] } = await c.query("insert into office_decisions (body, role, impact) values ('نعتمد كود خصم 10%؟', 'marketing-lead', 'money') returning id, status, created_by");
      expect(d).toMatchObject({ status: "pending", created_by: admin });
      await c.query("update office_decisions set status = 'approved', decided_at = now() where id = $1", [d.id]);
      const { rows } = await c.query("select status from office_decisions where id = $1", [d.id]);
      expect(rows[0].status).toBe("approved");
      await c.query("delete from office_decisions where id = $1", [d.id]);
      expect((await c.query("select count(*)::int n from office_decisions")).rows[0].n).toBe(0);
    });
  });

  it("rejects a decided row without a decision time, and an unknown role id", async () => {
    await expect(as(user(admin), (c) => c.query("insert into office_decisions (body, status) values ('x', 'approved')"))).rejects.toThrow();
    await expect(as(user(admin), (c) => c.query("insert into office_decisions (body, role) values ('x', 'Drop Table')"))).rejects.toThrow();
  });

  it("hides the board from staff and customers", async () => {
    await as(user(admin), (c) => c.query("insert into office_decisions (body) values ('سر')"), true);
    for (const uid of [staff, customer]) {
      expect((await as(user(uid), (c) => c.query("select count(*)::int n from office_decisions"))).rows[0].n).toBe(0);
      await expect(as(user(uid), (c) => c.query("insert into office_decisions (body) values ('x')"))).rejects.toThrow();
      expect((await as(user(uid), (c) => c.query("update office_decisions set status = 'rejected', decided_at = now()"))).rowCount).toBe(0);
    }
    expect((await as({ role: "anon" }, (c) => c.query("select count(*)::int n from office_decisions"))).rows[0].n).toBe(0);
  });
});
