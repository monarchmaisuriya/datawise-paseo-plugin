import { expect, it, vi } from "vitest";
import type { PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { openDatawiseBeside } from "./layout";

it("reveals the existing browser tab and moves it beside the chat", () => {
  const open = vi.fn(() => ({ tabId: "existing", paneId: "main" }));
  const move = vi.fn();
  const focus = vi.fn();
  openDatawiseBeside({ open, move, focus } as unknown as PluginWorkspaceLayout);
  expect(open).toHaveBeenCalledWith({ panelId: "browser" }, { intent: "background" });
  expect(move).toHaveBeenCalledWith("existing", { type: "beside" });
  expect(focus).toHaveBeenCalledWith("existing");
});

it("propagates an unavailable workspace instead of opening another host", () => {
  const move = vi.fn();
  const open = () => { throw new Error("workspace unavailable"); };
  expect(() => openDatawiseBeside({ open, move } as unknown as PluginWorkspaceLayout)).toThrow("workspace unavailable");
  expect(move).not.toHaveBeenCalled();
});
