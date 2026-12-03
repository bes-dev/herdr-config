// A context menu whose items come in props: { items: [{ label, icon, divider?, steps }] }.
// A step is ["run", command, args], ["open", overlay], ["toggle", sharedKey, id]
// (in or out of a shared set), ["set", sharedKey, id, value] (in a shared map) or
// ["put", sharedKey, value] (the shared value itself), ["exec", program, args] (a
// program is run) or ["copy", text] (to the clipboard).
// ↑/↓ move, Enter runs, Esc closes.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, run, exec, openOverlay, closeOverlay, theme, shared, setShared } from "herdr";

const STEP = {
  run,
  exec: (program, args) => exec(program, args).catch(() => {}),
  open: openOverlay,
  put: setShared,
  toggle(key, id) {
    const set = new Set(shared(key) ?? []);
    if (!set.delete(id)) set.add(id);
    setShared(key, [...set]);
  },
  set(key, id, value) {
    setShared(key, { ...shared(key), [id]: value });
  },
};

export default class ChatMenu extends View {
  init(_props, cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(item, cx) {
    closeOverlay(props().overlay);
    // Copying needs the view's context; every other step is a call to Herdr, which takes plain data only.
    for (const [kind, ...args] of item.steps) {
      if (kind === "copy") cx.write_to_clipboard(args[0]);
      else STEP[kind](...args);
    }
  }

  render() {
    const t = theme();
    const items = props()?.items ?? [];
    return v_flex().id("chat-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % items.length;
        else if (e.key === "up") this.at = (this.at + items.length - 1) % items.length;
        else if (e.key === "enter") this.choose(items[this.at], cx);
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.notify();
      })
      .children(items.map((item, i) => v_flex()
        .when(Boolean(item.divider), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`item-${i}`).h(31).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.choose(item, cx))
          .child(svg(`mods/workspace-chrome/${item.icon}.svg`).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().child(item.label)))));
  }
}
