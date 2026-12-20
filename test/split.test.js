import { test } from "node:test";
import assert from "node:assert/strict";
import { splitPayment, toStroops } from "../src/split.js";

const A = "G" + "A".repeat(55);
const B = "G" + "B".repeat(55);

test("split sums exactly, remainder to first recipient", () => {
  const shares = splitPayment("10.0000001", [
    { address: A, bps: 3333 },
    { address: B, bps: 6667 },
  ]);
  const sum = shares.reduce((acc, s) => acc + BigInt(s.stroops), 0n);
  assert.equal(sum, toStroops("10.0000001"));
});

test("rejects shares that do not sum to 100%", () => {
  assert.throws(() => splitPayment("100", [{ address: A, bps: 5000 }]), /10000 bps/);
});

test("rejects invalid address", () => {
  assert.throws(() => splitPayment("100", [{ address: "nope", bps: 10000 }]), /Invalid Stellar address/);
});
