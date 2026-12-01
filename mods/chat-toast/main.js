// How notifications look. One about an agent (Herdr posts "<Agent> finished" and
// "<Agent> needs you" with an agent.focus action) is shown like a message: the chat,
// its project and the last thing said, which the session-sidebar mod keeps in shared
// "chats.info". Click goes there; Peek opens it over what is on screen. Any other
// notification shows its title and body.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, shared, agents, run, closeOverlay, theme } from "herdr";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };

export default class ChatToast extends View {
  render() {
    const t = theme();
    const p = props() ?? {};
    const terminal = p.action?.name === "agent.focus" ? p.action.args?.terminal : null;
    const agent = agents().find((a) => a.address === terminal);
    const chat = (shared("chats.info") ?? {})[terminal];
    const blocked = agent?.status === "blocked" || p.level === "error";
    const close = () => closeOverlay(p.overlay);
    // Do not disturb (the sidebar's bell): a notification about an agent isn't shown.
    if (terminal && shared("chats.hush")) {
      close();
      return div();
    }
    const button = (id, icon, label, action) => h_flex().id(id).size(20).flex_none().items_center().justify_center().rounded(5).text_color(t.dim)
      .cursor_pointer().hover((s) => s.bg(t.selected).text_color(t.foreground)).tooltip(label)
      .on_click((_e, cx) => { cx.stop_propagation(); action(); close(); })
      .child(svg(`mods/workspace-chrome/${icon}.svg`).size(12));
    const program = agent?.program;
    const mark = program?.icon
      ? (program.tint ? svg(program.icon).size(18).text_color(t.muted) : image(program.icon).size(18))
      : div().size(8).rounded_full().bg(t[DOT[p.level] ?? "accent"]);
    return h_flex().id("toast").size_full().pl(14).pr(8).gap(11).items_center().bg(t.popover).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => { if (p.action?.name) run(p.action.name, p.action.args ?? {}); close(); })
      .child(h_flex().relative().size(34).flex_none().items_center().justify_center().rounded(9).when(Boolean(agent), (el) => el.bg(t.raised))
        .child(mark)
        .when(Boolean(agent), (el) => el.child(div().absolute().right(-2).bottom(-2).size(10).rounded_full().border(2).border_color(t.popover).bg(blocked ? t.blocked : t.done))))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).items_center().text_size(13)
          .child(div().min_w(0).truncate().font_semibold().text_color(t.foreground).child(chat?.title ?? p.title ?? ""))
          .when(Boolean(chat), (el) => el.child(div().flex_none().max_w(110).truncate().text_size(11.5).text_color(t.dim).child(chat.project))))
        .child(h_flex().gap(5).text_size(12)
          .when(Boolean(agent) && blocked, (el) => el.child(div().flex_none().font_medium().text_color(t.blocked).child("Needs reply")))
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(chat?.preview || (agent ? (blocked ? "" : "Finished") : (p.body ?? "").split("\n", 1)[0])))))
      .child(v_flex().flex_none().gap(2)
        .child(button("toast-close", "x", "Dismiss", () => {}))
        .when(Boolean(agent), (el) => el.child(button("toast-peek", "layers", "Peek: open it over what is on screen", () => run("terminal.peek", { terminal })))));
  }
}
