// MyHOT keeps the password admin: its sign-in limit must hold against forged addresses and lock-out attempts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FastifyRequest } from "fastify";
import { loginClient, tooManyAttempts } from "../apps/api/src/routes/admin-auth.ts";

const request = (peer: string, forwarded: string) =>
  ({ socket: { remoteAddress: peer }, headers: { "x-real-ip": forwarded }, ip: peer }) as unknown as FastifyRequest;

test("a forwarded address counts only when it comes from a local proxy", () => {
  assert.equal(loginClient(request("172.18.0.1", "8.8.4.4")), "8.8.4.4", "Caddy on the compose network");
  assert.equal(loginClient(request("::ffff:127.0.0.1", "8.8.4.4")), "8.8.4.4", "a proxy on this machine");
  assert.equal(loginClient(request("8.8.8.8", "1.1.1.1")), "8.8.8.8", "a client on the internet cannot pick its address");
});

test("one client cannot use up the overall cap, and the cap survives the size reset", () => {
  for (let i = 0; i < 10; i++) assert.equal(tooManyAttempts("9.9.9.9"), false);
  for (let i = 0; i < 100; i++) assert.equal(tooManyAttempts("9.9.9.9"), true, "over its own limit");
  for (let i = 0; i < 40; i++) assert.equal(tooManyAttempts(`10.0.0.${i}`), false, "others still get the rest of the cap");
  assert.equal(tooManyAttempts("10.0.1.1"), true, "the overall cap of 50");
  let blocked = true;
  for (let i = 0; i < 5100; i++) blocked &&= tooManyAttempts(`10.1.${i >> 8}.${i & 255}`);
  assert.equal(blocked, true, "thousands of forged addresses do not reset the overall cap");
});
