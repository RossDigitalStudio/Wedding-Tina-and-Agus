import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GROUP_ORDER, guestGroupType, normalizeGroupOrder, sortGuests } from "../lib/guest-order.ts";

const groups = new Map([
  ["perez", { id: "perez", name: "Pérez", group_type: "family" }],
  ["alvarez", { id: "alvarez", name: "Álvarez", group_type: "family" }],
  ["amigos", { id: "amigos", name: "Amigos del trabajo", group_type: "friends" }],
  ["pareja", { id: "pareja", name: "Ana y Luis", group_type: "couple" }],
  ["otro", { id: "otro", name: "Otros", group_type: "custom" }],
]);
const guests = [
  { id: "friend", first_name: "Zoe", last_name: "Álvarez", group_id: "amigos" },
  { id: "family2", first_name: "Ana", last_name: "Zúñiga", group_id: "perez" },
  { id: "none", first_name: "Beto", last_name: "Benítez", group_id: null },
  { id: "family1", first_name: "Luis", last_name: "Pérez", group_id: "alvarez" },
  { id: "couple", first_name: "Ana", last_name: "García", group_id: "pareja" },
  { id: "other", first_name: "Carlos", last_name: "Díaz", group_id: "otro" },
  { id: "family3", first_name: "Bruno", last_name: "Andrade", group_id: "perez" },
];
const ids = (rows) => rows.map((guest) => guest.id);

test("families precede friends and each family stays together", () => {
  assert.deepEqual(ids(sortGuests(guests, groups, "group_type", DEFAULT_GROUP_ORDER)), [
    "family1",
    "family3",
    "family2",
    "friend",
    "couple",
    "other",
    "none",
  ]);
});
test("custom priorities put friends before families without modifying the source list", () => {
  const original = ids(guests);
  assert.deepEqual(ids(sortGuests(guests, groups, "group_type", ["friends", "none", "family", "couple", "other"])), [
    "friend",
    "none",
    "family1",
    "family3",
    "family2",
    "couple",
    "other",
  ]);
  assert.deepEqual(ids(guests), original);
});
test("name, surname and group orders use Spanish alphabetical comparison", () => {
  assert.deepEqual(ids(sortGuests(guests, groups, "last_name", [])), [
    "friend",
    "family3",
    "none",
    "other",
    "couple",
    "family1",
    "family2",
  ]);
  assert.deepEqual(ids(sortGuests(guests, groups, "first_name", [])), [
    "couple",
    "family2",
    "none",
    "family3",
    "other",
    "family1",
    "friend",
  ]);
  assert.deepEqual(ids(sortGuests(guests, groups, "group", [])), [
    "family1",
    "friend",
    "couple",
    "other",
    "family3",
    "family2",
    "none",
  ]);
});
test("missing groups and unfamiliar types have defined sections", () => {
  assert.equal(guestGroupType({ group_id: "deleted" }, groups), "none");
  assert.equal(guestGroupType({ group_id: "otro" }, groups), "other");
  assert.deepEqual(sortGuests([], groups, "group_type", []), []);
});
test("stored priorities recover from duplicate, removed or malformed categories", () => {
  assert.deepEqual(normalizeGroupOrder(["friends", "friends", "obsolete", "__proto__"]), [
    "friends",
    "family",
    "couple",
    "other",
    "none",
  ]);
  assert.deepEqual(normalizeGroupOrder(null), DEFAULT_GROUP_ORDER);
});
