const test = require("node:test");
const assert = require("node:assert");

const { createEvent, updateEvent, deleteEvent } = require("../services/calendar");

function fakeCalendar(calls) {
  const record = (method) => async (params) => {
    calls.push([method, params]);
    return { data: { id: "evt1", status: "confirmed" } };
  };
  return {
    events: {
      insert: record("insert"),
      patch: record("patch"),
      delete: record("delete"),
    },
  };
}

const base = {
  summary: "Test",
  start: "2026-12-02T10:00:00",
  end: "2026-12-02T11:00:00",
  timeZone: "Europe/Dublin",
  attendees: ["guest@example.com"],
};

for (const [label, run, method] of [
  ["createEvent", (opts, deps) => createEvent({}, { ...base, ...opts }, deps), "insert"],
  ["updateEvent", (opts, deps) => updateEvent({}, { eventId: "evt1", summary: "New", ...opts }, deps), "patch"],
  ["deleteEvent", (opts, deps) => deleteEvent({}, { eventId: "evt1", ...opts }, deps), "delete"],
]) {
  test(`${label} emails nobody by default`, async () => {
    const calls = [];
    await run({}, { calendar: fakeCalendar(calls) });
    assert.strictEqual(calls[0][0], method);
    assert.strictEqual(calls[0][1].sendUpdates, "none");
  });

  test(`${label} emails all guests when notifyGuests is true`, async () => {
    const calls = [];
    await run({ notifyGuests: true }, { calendar: fakeCalendar(calls) });
    assert.strictEqual(calls[0][1].sendUpdates, "all");
  });
}
