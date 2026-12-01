// Starting a chat the way a messenger does: pick the agent, type the first message,
// Enter. Props: { space }. The message waits in shared "chats.outbox" and the
// session-sidebar mod types it once the agent is up; given as an argument instead,
// some agents (elmee) would answer it and exit.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, spaces, agents, knownAgents, run, closeOverlay, checking, theme, shared, setShared } from "herdr";

const KNOWN = "new-menu.agents"; // the agents each machine has, as the shipped new-tab menu keeps them
const LAST = "chats.agent"; // the agent picked last
const OUTBOX = "chats.outbox";
const TERMINAL = { key: "shell", name: "Terminal", icon: "icons/shell.svg", tint: true };

export default class ChatNew extends View {
  init(_props, cx) {
    this.choices = [...(shared(KNOWN)?.[""] ?? []).filter((a) => a.installed), TERMINAL];
    this.at = Math.max(0, this.choices.findIndex((a) => a.key === shared(LAST)));
    this.text = InputState.new({ placeholder: "Message" });
    this.text.on("submit", () => this.start());
    if (checking()) return;
    this.text.focus();
    cx.timer.after(300, () => this.text.focus());
    cx.spawn(async (cx) => {
      const picked = this.choices[this.at]?.key;
      const known = await knownAgents().catch(() => null);
      if (!known) return;
      setShared(KNOWN, { ...shared(KNOWN), "": known });
      this.choices = [...known.filter((a) => a.installed), TERMINAL];
      this.at = Math.max(0, this.choices.findIndex((a) => a.key === picked));
      cx.notify();
    });
  }

  start() {
    const { space, overlay } = props();
    const agent = this.choices[this.at], text = this.text.value().trim();
    closeOverlay(overlay);
    if (agent === TERMINAL) return run("tab.new", { space });
    setShared(LAST, agent.key);
    // The agents this space has now: the new one is the one that isn't among them.
    const known = agents().filter((a) => a.space === space).map((a) => a.address);
    if (text) setShared(OUTBOX, [...(shared(OUTBOX) ?? []), { space, key: agent.key, text, known, at: Date.now() }]);
    run("tab.new", { space, name: agent.name, argv: agent.run });
  }

  render() {
    const t = theme();
    const project = spaces().find((s) => s.id === props()?.space)?.name ?? "";
    const chip = (a, i) => h_flex().id(`agent-${a.key}`).h(28).px(9).gap(6).flex_none().items_center().rounded(7).text_size(12.5).cursor_pointer()
      .border(1).border_color(i === this.at ? t.accent : t.border).bg(i === this.at ? t.selected : t.popover)
      .text_color(i === this.at ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.at = i; this.text.focus(); cx.notify(); })
      .child(a.tint ? svg(a.icon).size(14).text_color(t.muted) : image(a.icon).size(14)).child(a.name);
    return v_flex().id("chat-new").w_full().min_h(0).p(18).gap(12).bg(t.popover).text_color(t.foreground)
      // Tab walks the agents; the field keeps the keyboard.
      .on_key_down((e, cx) => {
        if (e.key === "escape") return closeOverlay(props().overlay);
        if (e.key !== "tab") return;
        this.at = (this.at + (e.modifiers.shift ? this.choices.length - 1 : 1)) % this.choices.length;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center().child(div().flex_1().text_size(15).font_semibold().child(`New chat in ${project}`))
        .child(div().text_size(11).text_color(t.dim).child("Tab: agent · Enter: start")))
      .child(h_flex().gap(6).flex_wrap().children(this.choices.map(chip)))
      .child(Input.new(this.text).h(38).px(10).rounded(9).border_1().border_color(t.accent).bg(t.background).text_size(13).text_color(t.foreground));
  }
}
