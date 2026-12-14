/**
 * Application entry point.
 *
 * Purpose
 *   Load global styles and start the browser application.
 *
 * Usage
 *   Loaded by index.html as the Vite entry module.
 *
 * Highlights
 *   - Keeps initialization and composition in app/app.ts.
 *
 * See also: app/app.ts, app/boot-screen.ts.
 */
import "./styles.css";
import "./components/theme.css";
import "./components/form-controls.css";
import "./components/dialog.css";
import { CellularLifeApp } from "./app/app";

void new CellularLifeApp().start();
