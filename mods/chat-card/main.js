// A small card about one agent, shown while the pointer rests on it in a group's
// member list: its name, its chat, how it is doing, its harness, where it works and
// what it said last. Props: { name, color, title, status, program: { icon, tint }, facts: [[label, value]] }.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, theme } from "herdr";

export default class ChatCard extends View {
  render() {
    const t = theme(), c = props() ?? {}, program = c.program ?? {}, color = t[c.color];
    return v_flex().id("chat-card").w_full().p(12).gap(10).bg(t.popover).text_size(12.5).text_color(t.foreground)
      .child(h_flex().gap(8).items_center()
        .when(Boolean(color), (el) => el.child(h_flex().size(22).flex_none().items_center().justify_center().rounded(6)
          .bg(/^#[0-9a-f]{6}$/i.test(color) ? `${color}33` : t.raised).text_size(12).font_bold().text_color(color).child(([...(c.name ?? "")][0] ?? "?").toUpperCase())))
        .when(Boolean(program.icon), (el) => el.child(program.tint ? svg(program.icon).size(18).flex_none().text_color(t.muted) : image(program.icon).size(18).flex_none()))
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_size(13.5).font_semibold().when(Boolean(color), (el) => el.text_color(color)).child(c.name ?? ""))
          .child(div().truncate().text_size(11.5).text_color(t.muted).child(c.title ?? "")))
        .child(div().flex_none().text_size(11.5).text_color(t[c.status] ?? t.dim).child(c.status ?? "asleep")))
      .child(v_flex().gap(4).children((c.facts ?? []).map(([label, value]) => h_flex().gap(8).items_start()
        .child(div().w(54).flex_none().text_color(t.dim).child(label))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(value)))));
  }
}
