import path from "node:path";

/** Dossier des données : base SQLite, photos, réglages. */
export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? "./data");
