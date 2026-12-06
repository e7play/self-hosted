#!/bin/bash
export RUSTUP_HOME=/home/zhaishis/Projects/CODE/e7/.cargo-home/rustup CARGO_HOME=/home/zhaishis/Projects/CODE/e7/.cargo-home PATH=/home/zhaishis/Projects/CODE/e7/.cargo-home/bin:$PATH CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16
cd /home/zhaishis/Projects/CODE/e7/stoat
cargo build --offline --release -j 6 -p revolt-delta 2>&1 | grep -E '^error|^\s+--> crates/services/e7|Finished' | head -10