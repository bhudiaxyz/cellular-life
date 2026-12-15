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
 * See also: app/app.ts, features/splash.ts.
 */
// In cascade order: layout first, then the theme tokens, then the components that read them.
import "./styles/app.css";
import "./styles/theme.css";
import "./styles/form-controls.css";
import "./styles/topbar.css";
import "./styles/setup-panel.css";
import "./styles/dialog.css";
import { CellularLifeApp } from "./app/app";

void new CellularLifeApp().start();
