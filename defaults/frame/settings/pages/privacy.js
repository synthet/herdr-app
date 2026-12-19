// Derived from Herdr. Modified by the Synth Mux project in 2026.
// SPDX-License-Identifier: Apache-2.0
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { telemetry } from "herdr";

import { MONO } from "../ui.js";

export const privacyPage = {
  // A report as it goes out, one line per line of JSON.
  report(t, id, title, about, report) {
    const lines = JSON.stringify(report, null, 2).split("\n");
    return v_flex()
      .w_full()
      .px(16)
      .py(12)
      .gap(4)
      .child(div().text_size(13.5).font_medium().text_color(t.foreground).child(title))
      .when(Boolean(about), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.muted).child(about)))
      .child(
        v_flex()
          .id(id)
          .mt(4)
          .w_full()
          .min_w(0)
          .p(10)
          .rounded(8)
          .border_1()
          .border_color(t.subtleBorder)
          .bg(t.rail)
          .children(lines.map((l) => div().font_family(MONO).text_size(12).line_height("17px").text_color(t.muted).child(l || " "))),
      );
  },

  privacy(t) {
    return v_flex().w_full().gap(20)
      .child(this.herdrServices(t))
      .child(this.usageData(t));
  },

  // The one switch for everything the app itself sends to herdr.dev.
  herdrServices(t) {
    const on = this.person.herdr_services !== false;
    const about = on
      ? "Synth Mux connects to herdr.dev only to install or update herdr-core when you ask."
      : "Synth Mux sends nothing to herdr.dev, so it can't install or update herdr-core.";
    return this.group(t, "Herdr services", [
      this.row(
          t,
          "Connect to Herdr services",
          about,
          this.toggle(t, "st-herdr-services", on, (_e, cx) =>
            this.change((p) => {
              if (on) p.herdr_services = false;
              else delete p.herdr_services;
            }, cx, "herdr_services"),
          ),
          "herdr_services",
      ),
    ], "Mods, links you open and your SSH machines keep their own network access.");
  },

  usageData(t) {
    const s = telemetry();
    const services = this.person.herdr_services !== false;
    const on = services && (s ? s.setting : this.person.telemetry !== false);
    const at = (secs) => new Date(secs * 1000).toLocaleString();
    const why = !services
      ? "Off: Herdr services are off."
      : s?.off_because ? `Off for now: ${s.off_because} is set where Synth Mux started.` : null;
    // Synth Mux has no usage-data server: without one, counts stay here.
    const local = Boolean(s) && !s.sends;
    const rows = [
      this.row(
          t,
          local ? "Keep usage counts on this computer" : "Share anonymous usage data",
          why ?? (local ? "Which agents and features you use, and how many spaces and tabs. They are never sent. Turn this off to delete them." : "Once a day: which agents and features you use, how many spaces and tabs, your system and Synth Mux's version. Never what's in your terminals, never names of files, folders or projects."),
          this.toggle(t, "st-telemetry", on, services ? (_e, cx) =>
            this.change((p) => {
              if (on) p.telemetry = false;
              else delete p.telemetry;
            }, cx, "telemetry") : null,
          ),
          "telemetry",
      ),
      this.row(
          t,
          local ? "What we count" : "What we send",
          local ? "Exactly what is kept, word for word." : "Exactly what leaves your computer, word for word.",
          this.button(t, "st-telemetry-show", this.showData ? "Hide" : "Show", (_e, cx) => {
            this.showData = !this.showData;
            cx.notify();
          }),
      ),
    ];
    if (!this.showData) return this.group(t, "Usage data", rows);
    if (!s?.enabled) return this.group(t, "Usage data", rows, "Nothing is collected or sent while it's off.");
    rows.push(...s.queued.map((r, i) => this.report(t, `st-tq-${i}`, local ? `Finished day: ${r.day}` : `Waiting to send: ${r.day}`, local ? "Kept here for a week, then deleted." : "Sent as is, soon.", r)));
    if (s.draft) rows.push(this.report(t, "st-td", "Today so far", local ? "It changes until the day ends (UTC)." : "A draft: it changes until the day ends (UTC), then goes out once.", s.draft));
    if (s.last_sent) rows.push(this.report(t, "st-tl", `Last sent: ${s.last_sent.report.day}`, `Sent ${at(s.last_sent.at)}.`, s.last_sent.report));
    return this.group(t, "Usage data", rows);
  },
};
