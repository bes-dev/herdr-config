// The bar over the work area: the chat on screen (named by the session-sidebar mod),
// whose it is (its agent's tile and name, as the sidebar and the groups have them), its
// project and branch; new chat, Files and Changes. Double-click the title to rename.
// With a group on screen it names the group and how its members are doing instead, and
// has the way back to one chat.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window, shared, setShared, layout, settings } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const TIGHT = 760; // px under which the bar keeps to what matters: icons for the panels, the title before the rest

export default class ChatHeader extends View {
  render() {
    const tight = (this.size?.width ?? Infinity) / settings().zoom < TIGHT;
    const t = theme();
    const stop = (_e, cx) => cx.stop_propagation();
    const space = spaces().find((s) => s.active);
    const tab = space?.tabs.find((c) => c.active);
    const mine = panes().filter((p) => p.tab === tab?.id);
    const lead = mine.find((p) => p.focused) ?? mine[0];
    const chat = shared("chats.current");
    const program = chat?.group ? null : lead?.program;
    const agent = !chat?.group && chat?.name ? chat : null, color = t[agent?.color];
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Room for the macOS window buttons when the sidebar is narrower than they are.
    const lights = w?.platform === "macos" && !w.fullscreen && root?.traffic_lights
      ? Math.max(14, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 14;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = shared("workspace.panels") ?? ["files", "changes"]; // the person's pick in the welcome
    const panelButton = (id, label, icon) => {
      if (!enabled.includes(id)) return null;
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        }).child(svg(icon).size(14)).when(!tight, (el) => el.child(label)).when(tight, (el) => el.tooltip(label));
    };
    return h_flex().id("chat-header").on_size_change((size, cx) => { this.size = size; cx.notify(); }).size_full().min_w(0).pr(10).pl(lights)
      .gap(8).items_center().bg(t.chrome).border_b(1).border_color(t.border).text_size(13)
      .when(Boolean(agent), (el) => el.child(h_flex().size(18).flex_none().items_center().justify_center().rounded(5)
        .bg(/^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : t.raised).text_size(11).font_bold().text_color(color).child([...agent.name][0].toUpperCase())))
      .when(Boolean(program?.icon), (el) => el.child(program.tint ? svg(program.icon).size(15).flex_none().text_color(t.muted) : image(program.icon).size(15).flex_none()))
      .child(div().id("chat-title").min_w(tight ? 90 : 0).truncate().font_semibold().text_color(t.foreground)
        .on_mouse_down("left", (e) => { if (e.click_count === 2 && !chat?.group) run("tab.rename", { id: tab?.id }); })
        .child(chat?.title ?? ""))
      .when(Boolean(agent) && !tight, (el) => el.child(div().flex_none().max_w(140).truncate().text_size(12).font_semibold().text_color(color).child(agent.name)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted)
        .child([chat?.project !== agent?.name && chat?.project, !chat?.group && lead?.branch, chat?.machine && `on ${chat.machine}`].filter(Boolean).join(" · ")))
      // An agent's chat is read as a conversation or worked in as its terminal.
      .when(Boolean(chat?.agent) && !chat.group, (el) => el.child(h_flex().flex_none().p(2).gap(2).rounded(7).bg(t.hover).text_size(12).on_mouse_down("left", stop)
        .children([["Chat", true], ["Terminal", false]].map(([label, talk]) => div().id(`talk-${label}`).px(8).h(22).flex().items_center().rounded(5).cursor_pointer()
          .text_color(Boolean(shared("chats.talk")) === talk ? t.foreground : t.muted).when(Boolean(shared("chats.talk")) === talk, (tab) => tab.bg(t.background))
          .on_click(() => setShared("chats.talk", talk)).child(label)))))
      .when(Boolean(chat?.group), (el) => el.child(div().id("group-leave").size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).tooltip("Back to one chat")
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", stop)
        .on_click(() => setShared("chats.group", null))
        .child(svg("mods/workspace-chrome/x.svg").size(13))))
      .child(div().id("chat-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).tooltip("New chat")
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", stop)
        .on_click(() => space && openOverlay({ mod: "chat-new", kind: "dialog", width: 520, props: { space: space.id } }))
        .child(svg("mods/workspace-chrome/plus.svg").size(14)))
      .children([panelButton("files", "Files", "mods/files/file.svg"), panelButton("changes", "Changes", "mods/changes/changes.svg")].filter(Boolean));
  }
}
