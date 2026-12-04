import type { PluginWorkspaceLayout } from "@getpaseo/plugin/client";

export function openDatawiseBeside(layout: PluginWorkspaceLayout): void {
  const tab = layout.open({ panelId: "browser" }, { intent: "background" });
  layout.move(tab.tabId, { type: "beside" });
  layout.focus(tab.tabId);
}
