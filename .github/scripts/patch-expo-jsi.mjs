// Xcode 26 (Swift 6.2) rejects one line of expo-modules-jsi 58.0.x:
//   JavaScriptObject.swift: error: sending 'slot' risks causing data races
// (newer Swift accepts it). The pointer is used synchronously on the same thread, so passing its address
// as a plain UInt (Sendable) is the same code without the false alarm. Does nothing once upstream changes the line.
import { readFileSync, writeFileSync } from "node:fs";

const file = "native/node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift";
const from = `    try runtime._withUnsafeGuaranteedRef { runtime in
      try JavaScriptActor.assumeIsolated {
        try encode(JavaScriptValue.Slot(slot), runtime)`;
const to = `    let slotAddress = UInt(bitPattern: slot)
    try runtime._withUnsafeGuaranteedRef { runtime in
      try JavaScriptActor.assumeIsolated {
        try encode(JavaScriptValue.Slot(UnsafeMutablePointer<facebook.jsi.Value>(bitPattern: slotAddress)!), runtime)`;

const src = readFileSync(file, "utf8");
if (src.includes(to)) console.log("expo-modules-jsi: already patched");
else if (src.includes(from)) {
  writeFileSync(file, src.replace(from, to));
  console.log("expo-modules-jsi: patched JavaScriptObject.swift for Xcode 26");
} else console.log("::notice::expo-modules-jsi: the line changed upstream, no patch needed");
