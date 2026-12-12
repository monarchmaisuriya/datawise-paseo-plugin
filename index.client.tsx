import { type PluginChatFooterItemProps, type PluginClientContext, type PluginSidebarItemProps, useAgent, useRpc } from "@getpaseo/plugin/client";
import { Icon, SidebarRow } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { DatawiseApp } from "./client/app";
import { chatRequestsLine, FOOTER_INSET, turnInProgress } from "./client/chat-requests";
import { SqlFilePanel, SqliteFilePanel } from "./client/file-panels";
import { SettingsScreen } from "./client/settings-screen";
import { fontSize } from "./client/font-scale";
import { receiveAgentOpen } from "./client/agent-open";
import { receiveAgentChange } from "./client/agent-push";
import { openDatawiseBeside } from "./client/layout";
import { rpc, structureAttachment, subscriptions } from "./shared/contracts";

const REOPEN_AFTER_MS = 5000;

// Slower than inside Datawise, because this runs all the time. A request can otherwise wait unseen.
// One key for the sidebar and every chat footer, so they share one poll.
function useRequestsOutsideDatawise() {
  const listRequests = useRpc(rpc.listAgentRequests);
  return useQuery({ queryKey: ["datawise", "agent-requests", "outside"], queryFn: () => listRequests({}), refetchInterval: 15000, retry: false });
}

function SidebarItem({ currentScreen, openScreen, theme }: PluginSidebarItemProps) {
  const requests = useRequestsOutsideDatawise();
  const waiting = (requests.data?.requests ?? []).filter((request) => request.status === "pending").length;
  return <SidebarRow icon="Database" active={currentScreen?.screenId === "main"} onPress={() => openScreen({ screenId: "main" })} trailing={waiting > 0 ? <Text style={{ color: theme.colors.statusWarning, fontSize: fontSize(theme, "sm", 12), fontWeight: "600", paddingRight: 8 }}>{waiting}</Text> : undefined} />;
}

// At the end of a chat, once its turn has finished: what this chat's waiting Datawise request asks for, how many more
// wait, and how long until it expires (nothing is written if it does), in the same box as the other review cards at
// the end of a chat. Pressing it opens Datawise on that request.
function ChatRequests({ agentId, openScreen, theme }: PluginChatFooterItemProps) {
  const requests = useRequestsOutsideDatawise();
  const status = useAgent(agentId, (agent) => agent.status);
  const [now, setNow] = useState(Date.now());
  const line = chatRequestsLine(requests.data?.requests ?? [], agentId, now);
  // The countdown moves on its own between the 15 s refreshes.
  useEffect(() => {
    if (!line) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [line === null]);
  if (!line || turnInProgress(status)) return null;
  const c = theme.colors;
  return (
    <View style={FOOTER_INSET}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Datawise request waiting for your approval: ${line.lead}${line.rest}. Review it in Datawise; nothing is written until you approve`} onPress={() => openScreen({ screenId: "main", params: { request: line.firstId } })} hitSlop={6} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, backgroundColor: pressed ? c.surface1 : "transparent" })}>
        <Icon name="Database" size={15} color={c.foregroundMuted} />
        <Text style={{ flex: 1, minWidth: 0, color: c.foregroundMuted, fontSize: fontSize(theme, "base", 13) }} numberOfLines={1}>
          <Text style={{ color: c.foreground }}>{line.lead}</Text>
          {line.soon ? <Text style={{ color: c.statusWarning }}>{line.rest}</Text> : line.rest}
        </Text>
        <Icon name="ChevronRight" size={15} color={c.foregroundMuted} />
      </Pressable>
    </View>
  );
}

export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "main", title: "Datawise", Component: DatawiseApp });
  client.addSidebarHeaderItem({ id: "main", title: "Datawise", Component: SidebarItem });
  client.addWorkspacePanel({ id: "browser", title: "Datawise", icon: "Database", Component: DatawiseApp });
  client.addSettingsScreen({ id: "preferences", title: "Preferences", icon: "SlidersHorizontal", Component: SettingsScreen });
  client.addFilePanel({ id: "sql-file", title: "Run in Datawise", icon: "Database", files: { extensions: ["sql"] }, Component: SqlFilePanel });
  client.addFilePanel({ id: "sqlite-file", title: "SQLite in Datawise", icon: "Database", files: { extensions: ["sqlite", "sqlite3", "db"] }, Component: SqliteFilePanel });
  client.addAttachmentSource(structureAttachment);
  // Paseo 0.20.3 and later; an older app has no chat footer, and the sidebar count still shows the requests.
  if (client.addChatFooterItem) client.addChatFooterItem({ id: "agent-requests", Component: ChatRequests });
  client.addCommandCenterItem({
    id: "open-datawise-beside",
    title: "Open Datawise beside chat",
    icon: "Columns2",
    context: "workspace",
    onSelect({ workspaceLayout }) {
      openDatawiseBeside(workspaceLayout);
    },
  });
  client.addCommandCenterItem({
    id: "open-datawise",
    title: "Open Datawise",
    icon: "Database",
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "main" });
    },
  });
  client.addCommandCenterItem({
    id: "datawise-preferences",
    title: "Datawise preferences",
    icon: "SlidersHorizontal",
    context: "global",
    onSelect({ openSettings }) {
      openSettings("preferences");
    },
  });
  // Agents ask through this channel to show a place in their workspace's Datawise tab. The daemon closes it when it
  // restarts and does not reopen it, so it is reopened here until the plugin stops.
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let release = () => {};
  const listen = () => {
    release = client.subscribe(
      subscriptions.agentOpens,
      {},
      (event) => {
        if ("kind" in event) {
          receiveAgentChange(event);
          return;
        }
        if (!receiveAgentOpen(event)) return;
        try {
          client.openPanel("browser", { workspaceId: event.workspaceId });
        } catch (error) {
          console.error("Datawise: could not open its tab for an agent:", error instanceof Error ? error.message : String(error));
        }
      },
      {
        onClosed: () => {
          if (!stopped) retry = setTimeout(listen, REOPEN_AFTER_MS);
        },
      },
    );
  };
  listen();
  return () => {
    stopped = true;
    if (retry !== undefined) clearTimeout(retry);
    release();
  };
}
