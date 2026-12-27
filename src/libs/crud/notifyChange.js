// Calls the table's optional onChange hook after a successful write.
// The hook never changes the HTTP response: a sync throw or a rejected
// promise is logged and dropped.
export function notifyChange(dbTable, action, id) {
  if (typeof dbTable.onChange !== 'function') {
    return;
  }

  const logError = err =>
    console.error(`onChange failed for ${dbTable.name} (${action}):`, err);

  try {
    const result = dbTable.onChange({ table: dbTable.name, action, id });

    if (result && typeof result.catch === 'function') {
      result.catch(logError);
    }
  } catch (err) {
    logError(err);
  }
}

export default notifyChange;
