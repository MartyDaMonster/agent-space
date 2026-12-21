import { createElement } from "react";
import { adminTabs } from "../lib/admin-panel.js";

export function AdminScreen({ showPanel = false, tab, children }) {
  return createElement(
    "div",
    { className: "admin-page" },
    createElement("header", { className: "admin-head" },
      createElement("h1", null, showPanel ? "Admin" : "Workspace settings")
    ),
    createElement("nav", { className: "admin-tabs", "aria-label": "Manage workspace" },
      adminTabs(showPanel).map(({ id, href, label }) => createElement("a", {
        key: id, href, "aria-current": id === tab ? "page" : undefined
      }, label))
    ),
    children
  );
}
