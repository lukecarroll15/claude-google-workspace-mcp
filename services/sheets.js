const { google } = require("googleapis");

function getSheets(auth) {
  return google.sheets({
    version: "v4",
    auth,
  });
}

async function createSpreadsheet(auth, { title, sheetTitles }) {
  const sheets = getSheets(auth);

  const requestBody = {
    properties: {
      title,
    },
  };

  if (Array.isArray(sheetTitles) && sheetTitles.length > 0) {
    requestBody.sheets = sheetTitles.map((sheetTitle) => ({
      properties: {
        title: sheetTitle,
      },
    }));
  }

  const response = await sheets.spreadsheets.create({
    requestBody,
  });

  return {
    spreadsheetId: response.data.spreadsheetId,
    title: response.data.properties?.title || title,
    spreadsheetUrl: response.data.spreadsheetUrl || null,
    sheets: (response.data.sheets || []).map((sheet) => ({
      sheetId: sheet.properties?.sheetId,
      title: sheet.properties?.title,
    })),
  };
}

async function getSpreadsheet(auth, { spreadsheetId }) {
  const sheets = getSheets(auth);

  const response = await sheets.spreadsheets.get({
    spreadsheetId,
  });

  return {
    spreadsheetId: response.data.spreadsheetId,
    title: response.data.properties?.title || null,
    spreadsheetUrl: response.data.spreadsheetUrl || null,
    sheets: (response.data.sheets || []).map((sheet) => ({
      sheetId: sheet.properties?.sheetId,
      title: sheet.properties?.title,
      rowCount: sheet.properties?.gridProperties?.rowCount || null,
      columnCount: sheet.properties?.gridProperties?.columnCount || null,
    })),
  };
}

async function readRange(auth, { spreadsheetId, range }) {
  const sheets = getSheets(auth);

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range,
  });

  // The API omits values entirely for an empty range rather than returning [].
  const values = response.data.values || [];

  return {
    spreadsheetId,
    range: response.data.range || range,
    rowCount: values.length,
    values,
  };
}

async function writeRange(
  auth,
  { spreadsheetId, range, values, valueInputOption }
) {
  const sheets = getSheets(auth);

  const response = await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    // USER_ENTERED makes "=SUM(A1:A5)" a formula and "5" a number, matching
    // what typing into the cell would do. RAW stores everything as text.
    valueInputOption: valueInputOption || "USER_ENTERED",
    requestBody: {
      values,
    },
  });

  return {
    spreadsheetId,
    updatedRange: response.data.updatedRange || range,
    updatedRows: response.data.updatedRows || 0,
    updatedColumns: response.data.updatedColumns || 0,
    updatedCells: response.data.updatedCells || 0,
  };
}

async function appendRows(
  auth,
  { spreadsheetId, range, values, valueInputOption }
) {
  const sheets = getSheets(auth);

  const response = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range,
    valueInputOption: valueInputOption || "USER_ENTERED",
    // INSERT_ROWS adds new rows rather than overwriting whatever sits below
    // the existing data.
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values,
    },
  });

  const updates = response.data.updates || {};

  return {
    spreadsheetId,
    updatedRange: updates.updatedRange || null,
    updatedRows: updates.updatedRows || 0,
    updatedCells: updates.updatedCells || 0,
  };
}

async function clearRange(auth, { spreadsheetId, range }) {
  const sheets = getSheets(auth);

  const response = await sheets.spreadsheets.values.clear({
    spreadsheetId,
    range,
  });

  return {
    spreadsheetId,
    clearedRange: response.data.clearedRange || range,
  };
}

async function addSheet(auth, { spreadsheetId, title }) {
  const sheets = getSheets(auth);

  const response = await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addSheet: {
            properties: {
              title,
            },
          },
        },
      ],
    },
  });

  const added = response.data.replies?.[0]?.addSheet?.properties || {};

  return {
    spreadsheetId,
    sheetId: added.sheetId ?? null,
    title: added.title || title,
  };
}

module.exports = {
  createSpreadsheet,
  getSpreadsheet,
  readRange,
  writeRange,
  appendRows,
  clearRange,
  addSheet,
};
