const test = require("node:test");
const assert = require("node:assert");

const {
  shareCalendar,
  listCalendarAcl,
  shareFile,
  shareFileWithLink,
  listFilePermissions,
  CALENDAR_ROLES,
  DRIVE_ROLES,
} = require("../services/sharing");

test("shareFileWithLink creates an anyone-with-link reader permission, not discoverable", async () => {
  const calls = [];
  const drive = {
    permissions: {
      create: async (params) => {
        calls.push(["create", params]);
        return { data: { id: "anyoneWithLink", role: "reader" } };
      },
    },
    files: {
      get: async (params) => {
        calls.push(["get", params]);
        return { data: { webViewLink: "https://docs.google.com/document/d/F/edit" } };
      },
    },
  };

  const out = await shareFileWithLink(null, { fileId: "F" }, { drive });

  assert.deepStrictEqual(calls[0][1].requestBody, {
    type: "anyone",
    role: "reader",
    allowFileDiscovery: false,
  });
  assert.strictEqual(calls[0][1].fileId, "F");
  assert.strictEqual(out.permissionId, "anyoneWithLink");
  assert.strictEqual(out.link, "https://docs.google.com/document/d/F/edit");
});

test("shareFileWithLink refuses writer access by link", async () => {
  await assert.rejects(
    () => shareFileWithLink(null, { fileId: "F", role: "writer" }, { drive: {} }),
    /Invalid link role "writer"/
  );
});

test("shareFileWithLink requires a fileId", async () => {
  await assert.rejects(
    () => shareFileWithLink(null, {}, { drive: {} }),
    /fileId is required/
  );
});

// Stub clients: capture the request we would have sent to Google.
function calendarStub(result = {}) {
  const calls = [];
  return {
    calls,
    acl: {
      insert: async (params) => {
        calls.push(["insert", params]);
        return { data: { id: "user:someone", ...result } };
      },
      list: async (params) => {
        calls.push(["list", params]);
        return {
          data: {
            items: [
              { id: "user:a@b.com", scope: { type: "user", value: "a@b.com" }, role: "reader" },
              { id: "default", scope: { type: "default" }, role: "freeBusyReader" },
            ],
          },
        };
      },
    },
  };
}

function driveStub() {
  const calls = [];
  return {
    calls,
    permissions: {
      create: async (params) => {
        calls.push(["create", params]);
        return { data: { id: "perm1", role: params.requestBody.role } };
      },
      list: async (params) => {
        calls.push(["list", params]);
        return {
          data: {
            permissions: [
              { id: "p1", emailAddress: "a@b.com", role: "writer", type: "user" },
            ],
          },
        };
      },
    },
  };
}

test("shareCalendar sends an ACL rule scoped to the given user", async () => {
  const calendar = calendarStub();
  const out = await shareCalendar(
    null,
    { calendarId: "me@example.com", email: "personal@gmail.com", role: "reader" },
    { calendar }
  );

  const [method, params] = calendar.calls[0];
  assert.strictEqual(method, "insert");
  assert.strictEqual(params.calendarId, "me@example.com");
  assert.deepStrictEqual(params.requestBody, {
    scope: { type: "user", value: "personal@gmail.com" },
    role: "reader",
  });
  assert.strictEqual(out.email, "personal@gmail.com");
  assert.strictEqual(out.role, "reader");
});

test("shareCalendar defaults to the primary calendar and reader role", async () => {
  const calendar = calendarStub();
  await shareCalendar(null, { email: "x@y.com" }, { calendar });

  const [, params] = calendar.calls[0];
  assert.strictEqual(params.calendarId, "primary");
  assert.strictEqual(params.requestBody.role, "reader");
});

test("shareCalendar rejects a role Google does not accept", async () => {
  const calendar = calendarStub();
  await assert.rejects(
    () => shareCalendar(null, { email: "x@y.com", role: "editor" }, { calendar }),
    /Invalid calendar role "editor".*freeBusyReader/s
  );
  assert.strictEqual(calendar.calls.length, 0, "must not call Google with a bad role");
});

test("shareCalendar requires an email", async () => {
  const calendar = calendarStub();
  await assert.rejects(
    () => shareCalendar(null, { role: "reader" }, { calendar }),
    /email is required/
  );
});

test("shareCalendar passes sendNotifications through", async () => {
  const calendar = calendarStub();
  await shareCalendar(
    null,
    { email: "x@y.com", sendNotifications: false },
    { calendar }
  );
  const [, params] = calendar.calls[0];
  assert.strictEqual(params.sendNotifications, false);
});

test("listCalendarAcl drops the public default rule", async () => {
  const calendar = calendarStub();
  const rules = await listCalendarAcl(null, { calendarId: "primary" }, { calendar });
  assert.strictEqual(rules.length, 1);
  assert.strictEqual(rules[0].email, "a@b.com");
  assert.strictEqual(rules[0].role, "reader");
});

test("shareFile creates a user permission and suppresses email by default", async () => {
  const drive = driveStub();
  const out = await shareFile(
    null,
    { fileId: "FILE1", email: "personal@gmail.com", role: "writer" },
    { drive }
  );

  const [method, params] = drive.calls[0];
  assert.strictEqual(method, "create");
  assert.strictEqual(params.fileId, "FILE1");
  assert.strictEqual(params.sendNotificationEmail, false);
  assert.strictEqual(params.supportsAllDrives, true);
  assert.deepStrictEqual(params.requestBody, {
    type: "user",
    role: "writer",
    emailAddress: "personal@gmail.com",
  });
  assert.strictEqual(out.role, "writer");
});

test("shareFile rejects an invalid drive role", async () => {
  const drive = driveStub();
  await assert.rejects(
    () => shareFile(null, { fileId: "F", email: "x@y.com", role: "admin" }, { drive }),
    /Invalid drive role "admin"/
  );
  assert.strictEqual(drive.calls.length, 0);
});

test("shareFile requires a fileId", async () => {
  const drive = driveStub();
  await assert.rejects(
    () => shareFile(null, { email: "x@y.com" }, { drive }),
    /fileId is required/
  );
});

test("listFilePermissions returns simplified rows", async () => {
  const drive = driveStub();
  const perms = await listFilePermissions(null, { fileId: "F" }, { drive });
  assert.deepStrictEqual(perms, [
    { id: "p1", email: "a@b.com", role: "writer", type: "user" },
  ]);
});

test("exported role lists match the Google API vocabularies", () => {
  assert.deepStrictEqual(CALENDAR_ROLES, [
    "none",
    "freeBusyReader",
    "reader",
    "writer",
    "owner",
  ]);
  assert.ok(DRIVE_ROLES.includes("commenter"));
  assert.ok(!DRIVE_ROLES.includes("editor"));
});
