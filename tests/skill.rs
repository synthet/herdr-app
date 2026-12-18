// Derived from Herdr. Modified by the Synth Mux project in 2026.
// SPDX-License-Identifier: Apache-2.0
use std::process::Command;

#[test]
fn skill_prints_the_window_manual() {
    let output = Command::new(env!("CARGO_BIN_EXE_synth-mux")).arg("--skill").output().unwrap();
    assert!(output.status.success());
    let skill = String::from_utf8(output.stdout).unwrap();
    assert_eq!(skill, include_str!("../src/SKILL.md"));
    assert!(skill.lines().count() < 500, "skill must stay under 500 lines");
    assert!(skill.starts_with("# synth-mux:"));
    assert!(skill.contains("hc --skill"));
}
