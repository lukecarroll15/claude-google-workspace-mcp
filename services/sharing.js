const { google } = require("googleapis");

// Google's own vocabularies. Sending anything else returns an opaque 400, so we
// check up front and say what the valid options are.
const CALENDAR_ROLES = [
  "none",
  "freeBusyReader",
  "reader",
  "writer",
  "owner",
];

const DRIVE_ROLES = [
  "reader",
  "commenter",
  "writer",
  "fileOrganizer",
  "organizer",
  "owner",
];

function getCalendar(auth) {
  return google.calendar({
    version: "v3",
    auth,
  });
}

function getDrive(auth) {
  return google.drive({
    version: "v3",
    auth,
  });
}

/**
 * Grant an account access to a calendar.
 *
 * Note on roles: "freeBusyReader" only exposes busy/free blocks with no event
 * titles or attendees. "reader" is what you want to actually see the calendar.
 *
 * acl.insert upserts -- calling it for a scope that already has a rule replaces
 * that rule, so this is safe to re-run.
 */
async function shareCalendar(
  auth,
  {
    calendarId = "primary",
    email,
    role = "reader",
    sendNotifications = true,
  } = {},
  deps = {}
) {
  if (!email) {
    throw new Error("email is required to share a calendar.");
  }

  if (!CALENDAR_ROLES.includes(role)) {
    throw new Error(
      `Invalid calendar role "${role}". Valid roles: ${CALENDAR_ROLES.join(", ")}.`
    );
  }

  const calendar = deps.calendar || getCalendar(auth);

  const response = await calendar.acl.insert({
    calendarId,
    sendNotifications,
    requestBody: {
      scope: {
        type: "user",
        value: email,
      },
      role,
    },
  });

  return {
    calendarId,
    email,
    role,
    ruleId: response.data.id,
  };
}

async function listCalendarAcl(
  auth,
  { calendarId = "primary" } = {},
  deps = {}
) {
  const calendar = deps.calendar || getCalendar(auth);

  const response = await calendar.acl.list({
    calendarId,
  });

  return (response.data.items || [])
    .filter((rule) => rule.scope?.type !== "default")
    .map((rule) => ({
      id: rule.id,
      email: rule.scope?.value || "",
      scopeType: rule.scope?.type || "",
      role: rule.role,
    }));
}

/**
 * Grant an account access to a Drive file or folder.
 *
 * Sharing a folder cascades to everything inside it, which is the cheap way to
 * hand another account access to a whole tree.
 *
 * sendNotificationEmail defaults to false: when you are wiring up your own
 * accounts you do not want an inbox full of "X shared a file with you".
 */
async function shareFile(
  auth,
  {
    fileId,
    email,
    role = "reader",
    sendNotificationEmail = false,
  } = {},
  deps = {}
) {
  if (!fileId) {
    throw new Error("fileId is required to share a file.");
  }

  if (!email) {
    throw new Error("email is required to share a file.");
  }

  if (!DRIVE_ROLES.includes(role)) {
    throw new Error(
      `Invalid drive role "${role}". Valid roles: ${DRIVE_ROLES.join(", ")}.`
    );
  }

  const drive = deps.drive || getDrive(auth);

  const response = await drive.permissions.create({
    fileId,
    sendNotificationEmail,
    supportsAllDrives: true,
    requestBody: {
      type: "user",
      role,
      emailAddress: email,
    },
  });

  return {
    fileId,
    email,
    role: response.data.role || role,
    permissionId: response.data.id,
  };
}

/**
 * Turn on "Anyone with the link" access for a Drive file.
 *
 * Use this when a doc is sent to someone as a link: an email-scoped grant
 * fails whenever the recipient opens the link signed into a different Google
 * account.
 *
 * allowFileDiscovery is false so the file is reachable by link only, never by
 * search. Only reader and commenter are allowed: link-level edit access is too
 * easy to leak by forwarding.
 */
const LINK_ROLES = ["reader", "commenter"];

async function shareFileWithLink(
  auth,
  { fileId, role = "reader" } = {},
  deps = {}
) {
  if (!fileId) {
    throw new Error("fileId is required to share a file by link.");
  }

  if (!LINK_ROLES.includes(role)) {
    throw new Error(
      `Invalid link role "${role}". Valid roles: ${LINK_ROLES.join(", ")}.`
    );
  }

  const drive = deps.drive || getDrive(auth);

  const response = await drive.permissions.create({
    fileId,
    supportsAllDrives: true,
    requestBody: {
      type: "anyone",
      role,
      allowFileDiscovery: false,
    },
  });

  const file = await drive.files.get({
    fileId,
    supportsAllDrives: true,
    fields: "webViewLink",
  });

  return {
    fileId,
    access: "anyone with the link",
    role: response.data.role || role,
    permissionId: response.data.id,
    link: file.data.webViewLink || "",
  };
}

async function listFilePermissions(auth, { fileId } = {}, deps = {}) {
  if (!fileId) {
    throw new Error("fileId is required to list permissions.");
  }

  const drive = deps.drive || getDrive(auth);

  const response = await drive.permissions.list({
    fileId,
    supportsAllDrives: true,
    fields: "permissions(id,emailAddress,role,type)",
  });

  return (response.data.permissions || []).map((permission) => ({
    id: permission.id,
    email: permission.emailAddress || "",
    role: permission.role,
    type: permission.type,
  }));
}

module.exports = {
  shareCalendar,
  listCalendarAcl,
  shareFile,
  shareFileWithLink,
  listFilePermissions,
  CALENDAR_ROLES,
  DRIVE_ROLES,
  LINK_ROLES,
};
