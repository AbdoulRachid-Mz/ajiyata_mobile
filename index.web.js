import { openDatabaseAsync } from "expo-sqlite";
import { installWebAlert } from "./src/lib/web-alert";

installWebAlert();

// src/db opens the database synchronously when it is first imported, which on
// web is only possible once the SQLite worker has finished loading.
openDatabaseAsync(":memory:")
  .catch((error) => console.error("SQLite worker failed to load:", error))
  .then(() => require("expo-router/entry"));
